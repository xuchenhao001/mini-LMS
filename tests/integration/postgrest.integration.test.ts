import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import type { Consultation } from "@/lib/consultations/types";
import { getZonedParts, localStartToInstant } from "@/lib/scheduling/zoned";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Opt-in integration checks against a REAL local Supabase stack (Gotrue +
 * PostgREST + Postgres with migrations and seed applied). They verify the
 * supabase-js query builder shapes against the live RBAC, RLS, RPCs, triggers
 * and exclusion constraints. Run with `pnpm test:integration` after
 * `pnpm db:start`; the tests intentionally write local demo data, so run
 * `pnpm db:reset` afterwards for a clean slate.
 */

const URL = process.env.SUPABASE_INTEGRATION_URL ?? "";
const KEY = process.env.SUPABASE_INTEGRATION_KEY ?? "";
const IS_LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(URL);
const SHOULD_RUN = process.env.RUN_SUPABASE_INTEGRATION === "1";

if (SHOULD_RUN && !IS_LOCAL) {
  throw new Error(
    "Refusing to run integration tests: SUPABASE_INTEGRATION_URL must be the local stack (http://127.0.0.1:54321 or http://localhost:54321).",
  );
}

const enabled = SHOULD_RUN && IS_LOCAL && Boolean(KEY);
const PASSWORD = "contour-demo-123";
const TIME_ZONE = "Australia/Melbourne";

type Authed = { client: SupabaseClient<Database>; userId: string; email: string };

async function signIn(email: string): Promise<Authed> {
  const client = createClient<Database>(URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error || !data.user) {
    throw new Error(`Sign in failed for ${email}: ${error?.message ?? "no user"}`);
  }
  return { client, userId: data.user.id, email };
}

const pad = (value: number) => String(value).padStart(2, "0");

function farFutureSlot(): { iso: string; localStart: string; endIso: string } {
  const now = new Date();
  const today = getZonedParts(now.toISOString(), TIME_ZONE);
  if (!today) throw new Error("Could not resolve test timezone");
  const dayOffset = 120 + Math.floor(Math.random() * 40);
  const hour = 9 + Math.floor(Math.random() * 8);
  const minute = Math.floor(Math.random() * 60);
  const date = new Date(Date.UTC(today.year, today.month - 1, today.day + dayOffset));
  if (date.getUTCDay() === 0) date.setUTCDate(date.getUTCDate() + 1);
  const localStart = `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(hour)}:${pad(minute)}`;
  const resolved = localStartToInstant(localStart, TIME_ZONE);
  if (!resolved.ok) throw new Error(`Invalid test slot ${localStart}`);
  return {
    iso: resolved.iso,
    localStart,
    endIso: new Date(Date.parse(resolved.iso) + 60 * 60_000).toISOString(),
  };
}

async function insertBooking(
  student: Authed,
  tutorId: string,
  reason: string,
): Promise<Consultation> {
  const slot = farFutureSlot();
  const { data, error } = await student.client
    .from("consultations")
    .insert({
      student_id: student.userId,
      assigned_tutor_id: tutorId,
      first_name: "Demo",
      last_name: "Student",
      reason,
      scheduled_at: slot.iso,
      time_zone: TIME_ZONE,
      duration_minutes: 60,
    })
    .select("*")
    .single();
  if (error || !data) {
    throw new Error(`insertBooking failed: ${error?.message ?? "no row"}`);
  }
  return data;
}

function uniqueReason(label: string): string {
  return `Integration ${label} ${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

describe.skipIf(!enabled)("local Supabase PostgREST integration", () => {
  let mia: Authed;
  let leo: Authed;
  let tutorA: Authed;
  let tutorB: Authed;
  let coordinator: Authed;
  let admin: Authed;
  let tutorAId: string;
  let tutorBId: string;

  beforeAll(async () => {
    mia = await signIn("mia.chen@example.com");
    leo = await signIn("leo.williams@example.com");
    tutorA = await signIn("priya.nair@contour.example");
    tutorB = await signIn("sam.taylor@contour.example");
    coordinator = await signIn("coordinator@contour.example");
    admin = await signIn("admin@contour.example");
    const { data: tutors, error } = await admin.client.rpc("list_tutors");
    if (error || !tutors) throw new Error(`list_tutors failed: ${error?.message ?? "no data"}`);
    const byId = new Map(
      (tutors as Array<{ user_id: string; display_name: string }>).map((row) => [
        row.display_name,
        row.user_id,
      ]),
    );
    tutorAId = byId.get("Priya Nair") ?? tutorA.userId;
    tutorBId = byId.get("Sam Taylor") ?? tutorB.userId;
  });

  it("returns the seeded RBAC bundles from get_my_access", async () => {
    const studentAccess = (await mia.client.rpc("get_my_access")).data as {
      roles: string[];
      permissions: string[];
    };
    const tutorAccess = (await tutorA.client.rpc("get_my_access")).data as {
      roles: string[];
      permissions: string[];
    };
    const coordinatorAccess = (await coordinator.client.rpc("get_my_access")).data as {
      roles: string[];
      permissions: string[];
    };
    const adminAccess = (await admin.client.rpc("get_my_access")).data as {
      roles: string[];
      permissions: string[];
    };

    expect(studentAccess.roles).toEqual(["student"]);
    expect(studentAccess.permissions).toContain("consultation.book.own");
    expect(tutorAccess.roles).toEqual(["tutor"]);
    expect(tutorAccess.permissions).toContain("consultation.read.assigned");
    expect(coordinatorAccess.roles).toEqual(["coordinator"]);
    expect(coordinatorAccess.permissions).toContain("assignment.manage");
    expect(coordinatorAccess.permissions).not.toContain("role.manage");
    expect(adminAccess.roles).toEqual(expect.arrayContaining(["admin", "student"]));
    expect(adminAccess.permissions).toContain("role.manage");
  });

  it("RLS scopes reads: students own, tutors assigned, coordinator none, admin all", async () => {
    const { data: miaRows, error: miaError } = await mia.client
      .from("consultations")
      .select("*")
      .order("scheduled_at", { ascending: true });
    expect(miaError).toBeNull();
    expect(miaRows?.length ?? 0).toBeGreaterThanOrEqual(3);
    expect((miaRows ?? []).every((row) => row.student_id === mia.userId)).toBe(true);

    const { data: tutorRows, error: tutorError } = await tutorA.client
      .from("consultations")
      .select("*");
    expect(tutorError).toBeNull();
    expect((tutorRows ?? []).length).toBeGreaterThanOrEqual(3);
    expect(
      (tutorRows ?? []).every((row) => row.assigned_tutor_id === tutorA.userId),
    ).toBe(true);

    const { data: coordinatorRows, error: coordinatorError } = await coordinator.client
      .from("consultations")
      .select("id");
    expect(coordinatorError).toBeNull();
    expect(coordinatorRows).toEqual([]);

    const { data: leoRows, error: leoError } = await leo.client
      .from("consultations")
      .select("id");
    expect(leoError).toBeNull();
    const { data: adminRows, error: adminError } = await admin.client
      .from("consultations")
      .select("id");
    expect(adminError).toBeNull();
    const adminIds = new Set((adminRows ?? []).map((row) => row.id));
    expect((adminRows ?? []).length).toBeGreaterThanOrEqual(
      (miaRows ?? []).length + (leoRows ?? []).length,
    );
    expect((leoRows ?? []).every((row) => adminIds.has(row.id))).toBe(true);
    expect((tutorRows ?? []).length).toBeGreaterThan(0);
  });

  it("supports booking, tutor availability, reschedule and student cancellation", async () => {
    const { data: bookable, error: bookableError } = await mia.client.rpc(
      "list_bookable_tutors",
    );
    expect(bookableError).toBeNull();
    const tutorRows = bookable as Array<{ id: string; rules: unknown[]; busy: unknown[] }>;
    expect(tutorRows.length).toBeGreaterThanOrEqual(2);
    expect(tutorRows.every((row) => row.rules.length > 0)).toBe(true);

    const booking = await insertBooking(mia, tutorAId, uniqueReason("reschedule and cancel"));
    expect(booking.assigned_tutor_id).toBe(tutorAId);
    expect(Date.parse(booking.ends_at) - Date.parse(booking.scheduled_at)).toBe(60 * 60_000);

    const nextSlot = farFutureSlot();
    const { data: rescheduled, error: rescheduleError } = await mia.client.rpc(
      "reschedule_consultation",
      {
        p_consultation_id: booking.id,
        p_scheduled_at: nextSlot.iso,
        p_time_zone: TIME_ZONE,
      },
    );
    expect(rescheduleError).toBeNull();
    expect(Date.parse((rescheduled as Consultation).scheduled_at)).toBe(
      Date.parse(nextSlot.iso),
    );

    const { data: cancelled, error: cancelError } = await mia.client.rpc(
      "cancel_consultation",
      { p_consultation_id: booking.id },
    );
    expect(cancelError).toBeNull();
    expect((cancelled as Consultation).status).toBe("cancelled");

    const { error: directUpdateError } = await mia.client
      .from("consultations")
      .update({ status: "completed" })
      .eq("id", booking.id);
    expect(directUpdateError?.code).toBe("42501");
  });

  it("lets an assigned tutor record outcomes, notes and cover requests", async () => {
    const booking = await insertBooking(mia, tutorAId, uniqueReason("tutor outcome"));

    const { error: noteError } = await tutorA.client.rpc("add_consultation_note", {
      p_consultation_id: booking.id,
      p_body: "Integration private note.",
    });
    expect(noteError).toBeNull();

    const { data: notes, error: notesError } = await tutorA.client
      .from("consultation_notes")
      .select("*")
      .eq("consultation_id", booking.id);
    expect(notesError).toBeNull();
    expect(notes).toHaveLength(1);

    const { data: outcome, error: outcomeError } = await tutorA.client.rpc(
      "record_consultation_outcome",
      { p_consultation_id: booking.id, p_status: "no_show" },
    );
    expect(outcomeError).toBeNull();
    expect((outcome as Consultation).status).toBe("no_show");

    const coverBooking = await insertBooking(mia, tutorAId, uniqueReason("cover request"));
    const { data: handoffId, error: coverError } = await tutorA.client.rpc(
      "request_consultation_cover",
      { p_consultation_id: coverBooking.id, p_note: "Integration cover" },
    );
    expect(coverError).toBeNull();
    expect(typeof handoffId).toBe("string");

    const { data: queue, error: queueError } = await coordinator.client.rpc(
      "get_cover_queue",
    );
    expect(queueError).toBeNull();
    expect(
      (queue as Array<{ consultation_id: string }>).some(
        (row) => row.consultation_id === coverBooking.id,
      ),
    ).toBe(true);

    const { data: candidates, error: candidatesError } = await coordinator.client.rpc(
      "get_reassignment_candidates",
      { p_consultation_id: coverBooking.id },
    );
    expect(candidatesError).toBeNull();
    expect(
      (candidates as Array<{ tutor_id: string; eligible: boolean }>).some(
        (row) => row.tutor_id === tutorBId && row.eligible,
      ),
    ).toBe(true);

    const { data: reassigned, error: reassignError } = await coordinator.client.rpc(
      "reassign_consultation",
      {
        p_consultation_id: coverBooking.id,
        p_to_tutor_id: tutorBId,
        p_reason: "Integration reassignment",
      },
    );
    expect(reassignError).toBeNull();
    expect((reassigned as Consultation).assigned_tutor_id).toBe(tutorBId);
  });

  it("supports tutor schedule, availability, leave approval and notifications", async () => {
    const { data: schedule, error: scheduleError } = await tutorA.client.rpc(
      "get_tutor_schedule",
      {
        p_from: new Date(Date.now() - 24 * 60 * 60_000).toISOString(),
        p_to: new Date(Date.now() + 60 * 24 * 60 * 60_000).toISOString(),
      },
    );
    expect(scheduleError).toBeNull();
    expect(Array.isArray((schedule as { consultations: unknown[] }).consultations)).toBe(true);
    expect(Array.isArray((schedule as { availability: unknown[] }).availability)).toBe(true);

    const { data: myAvailability, error: availabilityError } = await tutorA.client.rpc(
      "get_my_availability",
    );
    expect(availabilityError).toBeNull();
    const rules = (myAvailability as { rules: Array<{ weekday: number; start_local: string; end_local: string }> }).rules;
    expect(rules.length).toBe(7);
    const { error: saveAvailabilityError } = await tutorA.client.rpc(
      "replace_my_availability",
      { p_rules: rules },
    );
    expect(saveAvailabilityError).toBeNull();

    const booking = await insertBooking(mia, tutorAId, uniqueReason("leave approval"));
    const startsAt = new Date(Date.parse(booking.scheduled_at) - 30 * 60_000).toISOString();
    const endsAt = new Date(Date.parse(booking.scheduled_at) + 90 * 60_000).toISOString();
    const { data: leaveId, error: leaveError } = await tutorA.client.rpc(
      "request_tutor_leave",
      { p_starts_at: startsAt, p_ends_at: endsAt, p_kind: "planned", p_note: "Integration leave" },
    );
    expect(leaveError).toBeNull();

    const { error: approveError } = await coordinator.client.rpc("review_tutor_leave", {
      p_leave_id: leaveId as string,
      p_decision: "approved",
    });
    expect(approveError).toBeNull();

    const { data: queue, error: queueError } = await coordinator.client.rpc(
      "get_cover_queue",
    );
    expect(queueError).toBeNull();
    expect(
      (queue as Array<{ consultation_id: string }>).some(
        (row) => row.consultation_id === booking.id,
      ),
    ).toBe(true);

    const { data: notifications, error: notificationError } = await mia.client
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(5);
    expect(notificationError).toBeNull();
    expect(Array.isArray(notifications)).toBe(true);

    const futureLeaveSlot = farFutureSlot();
    const { data: secondLeaveId, error: secondLeaveError } = await tutorA.client.rpc(
      "request_tutor_leave",
      {
        p_starts_at: futureLeaveSlot.iso,
        p_ends_at: new Date(Date.parse(futureLeaveSlot.iso) + 2 * 60 * 60_000).toISOString(),
        p_kind: "other",
      },
    );
    expect(secondLeaveError).toBeNull();
    const { error: cancelLeaveError } = await tutorA.client.rpc("cancel_tutor_leave", {
      p_leave_id: secondLeaveId as string,
    });
    expect(cancelLeaveError).toBeNull();
    const { data: timeOff, error: timeOffError } = await tutorA.client.rpc(
      "list_my_time_off",
    );
    expect(timeOffError).toBeNull();
    expect(
      (timeOff as Array<{ id: string; status: string }>).some(
        (row) => row.id === secondLeaveId && row.status === "cancelled",
      ),
    ).toBe(true);
  });

  it("keeps admin operations RPCs, audit and status counts available", async () => {
    const { data: team, error: teamError } = await admin.client.rpc("get_team_schedule", {
      p_from: new Date(Date.now() - 24 * 60 * 60_000).toISOString(),
      p_to: new Date(Date.now() + 60 * 24 * 60 * 60_000).toISOString(),
      p_tutor_id: tutorAId,
    });
    expect(teamError).toBeNull();
    const teamData = team as { consultations: Array<{ reason: string | null }>; tutors: unknown[] };
    expect(teamData.tutors.length).toBeGreaterThanOrEqual(2);
    expect(teamData.consultations.some((row) => row.reason !== null)).toBe(true);

    const { data: people, error: peopleError } = await admin.client.rpc("admin_list_people");
    expect(peopleError).toBeNull();
    expect(
      ((people as { people: Array<{ email: string | null }> }).people).some(
        (person) => person.email === "mia.chen@example.com",
      ),
    ).toBe(true);

    const { data: audit, error: auditError } = await admin.client.rpc("list_audit_events", {
      p_limit: 50,
      p_offset: 0,
    });
    expect(auditError).toBeNull();
    expect((audit as { total: number }).total).toBeGreaterThan(0);

    const { data: counts, error: countsError } = await admin.client.rpc(
      "consultation_status_counts",
    );
    expect(countsError).toBeNull();
    const countRow = (Array.isArray(counts) ? counts[0] : counts) as {
      no_show: number;
    };
    expect(Number(countRow.no_show)).toBeGreaterThanOrEqual(1);

    const { data: settings, error: settingsError } = await admin.client.rpc(
      "get_scheduling_settings",
    );
    expect(settingsError).toBeNull();
    const row = (Array.isArray(settings) ? settings[0] : settings) as {
      time_zone: string;
      open_time: string;
      close_time: string;
      open_weekdays: number[];
      min_notice_minutes: number;
      max_horizon_days: number;
      default_duration_minutes: number;
      min_duration_minutes: number;
      max_duration_minutes: number;
      slot_step_minutes: number;
    };
    const { data: updated, error: updateError } = await admin.client.rpc(
      "update_scheduling_settings",
      {
        p_time_zone: row.time_zone,
        p_open_time: row.open_time.slice(0, 5),
        p_close_time: row.close_time.slice(0, 5),
        p_open_weekdays: row.open_weekdays,
        p_min_notice_minutes: row.min_notice_minutes,
        p_max_horizon_days: row.max_horizon_days,
        p_default_duration_minutes: row.default_duration_minutes,
        p_min_duration_minutes: row.min_duration_minutes,
        p_max_duration_minutes: row.max_duration_minutes,
        p_slot_step_minutes: row.slot_step_minutes,
      },
    );
    expect(updateError).toBeNull();
    expect((updated as { time_zone: string }).time_zone).toBe(row.time_zone);

    const { data: studentAccess } = await mia.client.rpc("get_my_access");
    expect(
      (studentAccess as { permissions: string[] }).permissions,
    ).not.toContain("role.manage");
    const { error: forbiddenPeople } = await leo.client.rpc("admin_list_people");
    expect(forbiddenPeople?.code).toBe("42501");
  });
});
