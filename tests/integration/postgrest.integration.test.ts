import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeAll, describe, expect, it } from "vitest";

import type { Consultation } from "@/lib/consultations/types";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Opt-in integration checks against a REAL local Supabase stack (Gotrue +
 * PostgREST + Postgres with migrations and seed applied). They verify that the
 * app's supabase-js queries survive the real query builder, RLS, column
 * grants, triggers and RPC grants — not the in-memory test double.
 *
 * Run with `pnpm test:integration` (starts from `supabase status` local output).
 * Intentionally restricted to localhost so it can never mutate a hosted
 * project. It writes local demo data (a cancelled booking and rate-limit
 * hits); run `pnpm db:reset` afterwards for a clean slate.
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

type Authed = { client: SupabaseClient<Database>; userId: string };

async function signIn(email: string): Promise<Authed> {
  const client = createClient<Database>(URL, KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({
    email,
    password: PASSWORD,
  });
  if (error || !data.user) {
    throw new Error(`Sign in failed for ${email}: ${error?.message ?? "no user"}`);
  }
  return { client, userId: data.user.id };
}

function futureIso(offsetMs: number): string {
  return new Date(Date.now() + offsetMs).toISOString();
}

function expectedDashboardOrder(rows: Consultation[]): string[] {
  return [...rows]
    .sort((a, b) => {
      const aScheduled = a.status === "scheduled";
      const bScheduled = b.status === "scheduled";
      if (aScheduled !== bScheduled) return aScheduled ? -1 : 1;
      const aTime = Date.parse(a.scheduled_at);
      const bTime = Date.parse(b.scheduled_at);
      if (aTime !== bTime) return aScheduled ? aTime - bTime : bTime - aTime;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })
    .map((row) => row.id);
}

function countStatuses(rows: Consultation[]) {
  return {
    total: rows.length,
    scheduled: rows.filter((row) => row.status === "scheduled").length,
    completed: rows.filter((row) => row.status === "completed").length,
    cancelled: rows.filter((row) => row.status === "cancelled").length,
  };
}

async function visibleConsultations(authed: Authed): Promise<Consultation[]> {
  const { data, error } = await authed.client
    .from("consultations")
    .select("*")
    .order("id", { ascending: true });
  if (error) throw new Error(`visibleConsultations failed: ${error.message}`);
  return (data ?? []) as Consultation[];
}

function countRow(row: {
  total: number;
  scheduled: number;
  completed: number;
  cancelled: number;
}) {
  return {
    total: Number(row.total),
    scheduled: Number(row.scheduled),
    completed: Number(row.completed),
    cancelled: Number(row.cancelled),
  };
}

describe.skipIf(!enabled)("local Supabase PostgREST integration", () => {
  let mia: Authed;
  let leo: Authed;
  let admin: Authed;

  beforeAll(async () => {
    mia = await signIn("mia.chen@example.com");
    leo = await signIn("leo.williams@example.com");
    admin = await signIn("admin@contour.example");
  });

  it("RLS scopes reads: students see only their own rows, admins see every row", async () => {
    const miaRows = await visibleConsultations(mia);
    const leoRows = await visibleConsultations(leo);
    const adminRows = await visibleConsultations(admin);

    expect(miaRows.length).toBeGreaterThanOrEqual(3);
    expect(leoRows.length).toBeGreaterThanOrEqual(3);
    expect(miaRows.every((row) => row.student_id === mia.userId)).toBe(true);
    expect(leoRows.every((row) => row.student_id === leo.userId)).toBe(true);
    expect(miaRows.some((row) => row.student_id === leo.userId)).toBe(false);
    expect(leoRows.some((row) => row.student_id === mia.userId)).toBe(false);

    const adminIds = new Set(adminRows.map((row) => row.id));
    for (const row of [...miaRows, ...leoRows]) {
      expect(adminIds.has(row.id)).toBe(true);
    }
    expect(adminRows.length).toBeGreaterThanOrEqual(miaRows.length + leoRows.length);
  });

  it("consultation_status_counts() matches the RLS-visible rows and student_consultation_status_counts() matches the caller's own rows", async () => {
    for (const authed of [mia, leo, admin]) {
      const rows = await visibleConsultations(authed);

      const all = await authed.client.rpc("consultation_status_counts").single();
      expect(all.error).toBeNull();
      expect(countRow(all.data!)).toEqual(countStatuses(rows));

      const own = await authed.client
        .rpc("student_consultation_status_counts")
        .single();
      expect(own.error).toBeNull();
      expect(countRow(own.data!)).toEqual(
        countStatuses(rows.filter((row) => row.student_id === authed.userId)),
      );
    }

    // The admin's RLS-visible totals span both students while the own-rows
    // aggregate (used by their student dashboard) counts only their bookings.
    const adminAll = await admin.client.rpc("consultation_status_counts").single();
    const adminOwn = await admin.client
      .rpc("student_consultation_status_counts")
      .single();
    expect(Number(adminAll.data!.total)).toBeGreaterThan(Number(adminOwn.data!.total));
  });

  it("list_student_consultations() applies dashboard ordering, pagination and the caller filter (even for admins)", async () => {
    const miaRows = await visibleConsultations(mia);
    const { data: miaList, error: miaError } = await mia.client.rpc(
      "list_student_consultations",
      { p_limit: 100, p_offset: 0 },
    );

    expect(miaError).toBeNull();
    expect((miaList ?? []).map((row) => row.id)).toEqual(
      expectedDashboardOrder(miaRows),
    );
    expect((miaList ?? []).every((row) => row.student_id === mia.userId)).toBe(true);

    const { data: secondPage, error: pageError } = await mia.client.rpc(
      "list_student_consultations",
      { p_limit: 1, p_offset: 1 },
    );
    expect(pageError).toBeNull();
    expect((secondPage ?? []).map((row) => row.id)).toEqual(
      expectedDashboardOrder(miaRows).slice(1, 2),
    );

    // RLS alone would let an admin read every row; the function must still scope
    // the student dashboard to auth.uid().
    const { data: adminList, error: adminError } = await admin.client.rpc(
      "list_student_consultations",
      { p_limit: 100, p_offset: 0 },
    );
    expect(adminError).toBeNull();
    expect((adminList ?? []).every((row) => row.student_id === admin.userId)).toBe(true);
    expect((adminList ?? []).some((row) => row.student_id === mia.userId)).toBe(false);
  });

  it("enforces column grants, RLS, terminal cancellation and the future-time trigger through real PostgREST", async () => {
    const scheduledAt = futureIso(7 * 24 * 60 * 60 * 1000);
    const rescheduledAt = futureIso(8 * 24 * 60 * 60 * 1000);

    // Legitimate insert: owner derived from the verified JWT subject, status defaulted.
    const inserted = await mia.client
      .from("consultations")
      .insert({
        student_id: mia.userId,
        first_name: "Integration",
        last_name: "Check",
        reason: "PostgREST integration booking.",
        scheduled_at: scheduledAt,
      })
      .select("*")
      .single();
    expect(inserted.error).toBeNull();
    expect(inserted.data?.status).toBe("scheduled");
    const createdId = inserted.data!.id;

    // Forged status column → column-level grant denied.
    const forgedStatus = await mia.client.from("consultations").insert({
      student_id: mia.userId,
      first_name: "Integration",
      last_name: "Check",
      reason: "Forged status.",
      scheduled_at: scheduledAt,
      status: "completed",
    } as never);
    expect(forgedStatus.error?.code).toBe("42501");

    // Booking on behalf of another student → row-level security denied.
    const forgedOwner = await mia.client.from("consultations").insert({
      student_id: leo.userId,
      first_name: "Integration",
      last_name: "Check",
      reason: "Forged owner.",
      scheduled_at: scheduledAt,
    });
    expect(forgedOwner.error?.code).toBe("42501");

    // Past booking → database trigger check violation (23514).
    const pastInsert = await mia.client.from("consultations").insert({
      student_id: mia.userId,
      first_name: "Integration",
      last_name: "Check",
      reason: "Past booking.",
      scheduled_at: futureIso(-60 * 60 * 1000),
    });
    expect(pastInsert.error?.code).toBe("23514");
    expect(pastInsert.error?.message).toContain("future");

    // Non-granted column update → permission denied.
    const forgedName = await mia.client
      .from("consultations")
      .update({ first_name: "Hacked" } as never)
      .eq("id", createdId)
      .select("id");
    expect(forgedName.error?.code).toBe("42501");

    // Reschedule into the past → trigger check violation.
    const pastReschedule = await mia.client
      .from("consultations")
      .update({ scheduled_at: futureIso(-60 * 60 * 1000) })
      .eq("id", createdId)
      .select("id");
    expect(pastReschedule.error?.code).toBe("23514");

    // Another student cannot see or update the row.
    const leoUpdate = await leo.client
      .from("consultations")
      .update({ status: "completed" })
      .eq("id", createdId)
      .select("id");
    expect(leoUpdate.error).toBeNull();
    expect(leoUpdate.data).toEqual([]);

    // Admins are read-only for other students' rows.
    const adminUpdate = await admin.client
      .from("consultations")
      .update({ status: "cancelled" })
      .eq("id", createdId)
      .select("id");
    expect(adminUpdate.error).toBeNull();
    expect(adminUpdate.data).toEqual([]);

    // Full lifecycle as the owner: complete → incomplete → reschedule → cancel.
    const completed = await mia.client
      .from("consultations")
      .update({ status: "completed" })
      .eq("id", createdId)
      .select("*")
      .single();
    expect(completed.error).toBeNull();
    expect(completed.data?.status).toBe("completed");

    const reopened = await mia.client
      .from("consultations")
      .update({ status: "scheduled" })
      .eq("id", createdId)
      .select("*")
      .single();
    expect(reopened.error).toBeNull();
    expect(reopened.data?.status).toBe("scheduled");

    const rescheduled = await mia.client
      .from("consultations")
      .update({ scheduled_at: rescheduledAt })
      .eq("id", createdId)
      .select("*")
      .single();
    expect(rescheduled.error).toBeNull();
    expect(rescheduled.data?.status).toBe("scheduled");
    expect(Date.parse(rescheduled.data!.scheduled_at)).toBe(Date.parse(rescheduledAt));

    const cancelled = await mia.client
      .from("consultations")
      .update({ status: "cancelled" })
      .eq("id", createdId)
      .neq("status", "cancelled")
      .select("*")
      .maybeSingle();
    expect(cancelled.error).toBeNull();
    expect(cancelled.data?.status).toBe("cancelled");

    // Cancelled is terminal: the same conditional update now matches no row.
    const afterCancel = await mia.client
      .from("consultations")
      .update({ status: "scheduled" })
      .eq("id", createdId)
      .neq("status", "cancelled")
      .select("*")
      .maybeSingle();
    expect(afterCancel.error).toBeNull();
    expect(afterCancel.data).toBeNull();

    const finalRow = await mia.client
      .from("consultations")
      .select("status, first_name")
      .eq("id", createdId)
      .single();
    expect(finalRow.data).toEqual({ status: "cancelled", first_name: "Integration" });
  });

  it("consume_rate_limit() is executable only by authenticated users and enforces per-action quotas", async () => {
    const allowed = await mia.client.rpc("consume_rate_limit", {
      p_action: "consultation_update",
    });
    expect(allowed.error).toBeNull();
    expect(allowed.data).toBe(true);

    const unknown = await mia.client.rpc("consume_rate_limit", {
      p_action: "not_a_real_action",
    });
    expect(unknown.error).toBeNull();
    expect(unknown.data).toBe(false);

    const anonymous = createClient<Database>(URL, KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    const anonRpc = await anonymous.rpc("consume_rate_limit", {
      p_action: "consultation_create",
    });
    expect(anonRpc.error?.code).toBe("42501");

    const anonRead = await anonymous.from("consultations").select("id");
    expect(anonRead.error?.code).toBe("42501");

    const anonCounts = await anonymous.rpc("consultation_status_counts");
    expect(anonCounts.error?.code).toBe("42501");

    const anonOwnCounts = await anonymous.rpc("student_consultation_status_counts");
    expect(anonOwnCounts.error?.code).toBe("42501");

    const anonList = await anonymous.rpc("list_student_consultations", {
      p_limit: 20,
      p_offset: 0,
    });
    expect(anonList.error?.code).toBe("42501");
  });
});
