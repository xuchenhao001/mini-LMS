"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, UserCog } from "lucide-react";
import { toast } from "sonner";

import { ConfirmActionDialog } from "@/components/workspace/confirm-action-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { peopleActionRequest } from "@/lib/operations/client";
import type { PeopleRole, PersonRow } from "@/lib/operations/types";

type ConfirmState =
  | { type: "revoke"; role: string }
  | { type: "grant"; role: string }
  | { type: "deactivate" }
  | { type: "activate" };

type PersonAction =
  | { action: "grant_role"; role: string }
  | { action: "revoke_role"; role: string }
  | { action: "set_tutor_active"; active: boolean }
  | { action: "set_display_name"; displayName: string };

export function PersonDetailSheet({
  person,
  roles,
  closeHref,
}: {
  person: PersonRow | null;
  roles: PeopleRole[];
  closeHref: string;
}) {
  const router = useRouter();
  const closeSheet = () => {
    if (!pending) router.replace(closeHref, { scroll: false });
  };
  const [roleChoice, setRoleChoice] = useState("");
  const [nameDraft, setNameDraft] = useState(person?.display_name ?? "");
  const [pending, setPending] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);

  if (!person) {
    return null;
  }

  const roleLabel = (code: string) =>
    roles.find((role) => role.code === code)?.label ?? code;
  const roleDescription = (code: string) =>
    roles.find((role) => role.code === code)?.description ?? "";
  const isTutor = person.roles.includes("tutor");
  const availableRoles = roles.filter((role) => !person.roles.includes(role.code));
  const futureSessions = person.future_sessions_count;
  const sessionWord = futureSessions === 1 ? "session" : "sessions";
  const trimmedName = nameDraft.trim();
  const nameChanged = trimmedName.length > 0 && trimmedName !== person.display_name;

  async function runAction(
    key: string,
    action: PersonAction,
    successMessage: string,
  ) {
    if (pending) return;
    setPending(key);
    const result = await peopleActionRequest({ ...action, userId: person!.id });
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      if (result.code === "conflict" || result.code === "not_found") {
        setConfirm(null);
        router.refresh();
      }
      return;
    }
    setConfirm(null);
    setRoleChoice("");
    toast.success(successMessage);
    router.refresh();
  }

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nameChanged || pending) return;
    await runAction(
      `${person!.id}:set_display_name`,
      { action: "set_display_name", displayName: trimmedName },
      "Display name updated.",
    );
  }

  const confirmContent = (() => {
    if (!confirm) return null;
    if (confirm.type === "revoke") {
      const label = roleLabel(confirm.role);
      return {
        title: `Remove ${label} from ${person.display_name || "this person"}?`,
        description: `${person.display_name || "This person"} will immediately lose the access bundled with the ${label} role. The change is recorded in the audit log.`,
        confirmLabel: `Remove ${label}`,
        destructive: true,
        details: roleDescription(confirm.role) || null,
        onConfirm: () =>
          runAction(
            `${person.id}:revoke:${confirm.role}`,
            { action: "revoke_role", role: confirm.role },
            `${label} role removed.`,
          ),
      };
    }
    if (confirm.type === "grant") {
      const label = roleLabel(confirm.role);
      return {
        title: `Grant ${label} to ${person.display_name || "this person"}?`,
        description: `The ${label} role adds access immediately on their next request. Roles are additive and can be removed later.`,
        confirmLabel: `Grant ${label}`,
        destructive: false,
        details: roleDescription(confirm.role) || null,
        onConfirm: () =>
          runAction(
            `${person.id}:grant:${confirm.role}`,
            { action: "grant_role", role: confirm.role },
            `${label} role granted.`,
          ),
      };
    }
    if (confirm.type === "deactivate") {
      return {
        title: `Deactivate ${person.display_name || "this tutor"}?`,
        description:
          futureSessions > 0
            ? `New assignments will be blocked and ${futureSessions} future scheduled ${sessionWord} will be flagged for cover. Open cover requests are kept.`
            : "New assignments will be blocked. No future scheduled sessions currently need cover.",
        confirmLabel: "Deactivate tutor",
        destructive: true,
        details: "You can reactivate the tutor later; reactivation does not automatically withdraw cover requests.",
        onConfirm: () =>
          runAction(
            `${person.id}:active`,
            { action: "set_tutor_active", active: false },
            "Tutor deactivated.",
          ),
      };
    }
    return {
      title: `Activate ${person.display_name || "this tutor"}?`,
      description:
        "The tutor becomes bookable and assignable again for future consultations.",
      confirmLabel: "Activate tutor",
      destructive: false,
      details: null,
      onConfirm: () =>
        runAction(
          `${person.id}:active`,
          { action: "set_tutor_active", active: true },
          "Tutor activated.",
        ),
    };
  })();

  return (
    <>
      <Sheet open onOpenChange={(open) => !open && closeSheet()}>
        <SheetContent
          showCloseButton
          className="w-full gap-0 border-brand-line bg-white p-0 sm:max-w-xl"
        >
          <div className="border-b border-brand-line/70 px-6 py-5 pr-14">
            <SheetTitle className="text-xl leading-tight font-extrabold tracking-[-0.025em] text-brand-navy">
              {person.display_name || "Unnamed user"}
            </SheetTitle>
            <SheetDescription className="mt-1 text-sm break-all text-brand-muted">
              {person.email ?? "No email"}
            </SheetDescription>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {person.roles.length > 0 ? (
                person.roles.map((role) => (
                  <span
                    key={role}
                    className="inline-flex items-center rounded-full bg-brand-sky-soft px-2.5 py-1 text-xs leading-none font-bold text-brand-navy"
                  >
                    {roleLabel(role)}
                  </span>
                ))
              ) : (
                <span className="text-xs font-semibold text-brand-muted">
                  No roles assigned
                </span>
              )}
              {isTutor ? (
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs leading-none font-bold ${
                    person.tutor_active
                      ? "bg-brand-lime/60 text-brand-navy"
                      : "bg-brand-sand text-status-cancelled"
                  }`}
                >
                  {person.tutor_active ? "Tutor active" : "Tutor inactive"}
                </span>
              ) : null}
            </div>
          </div>

          <div className="min-h-0 flex-1 space-y-7 overflow-y-auto px-6 py-5">
            <section aria-labelledby="person-roles-heading" className="space-y-3">
              <div>
                <h2
                  id="person-roles-heading"
                  className="text-base font-extrabold tracking-[-0.015em] text-brand-navy"
                >
                  Roles &amp; access
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-brand-muted">
                  Roles are additive permission bundles. Changes take effect on
                  the person&apos;s next request.
                </p>
              </div>

              {person.roles.length > 0 ? (
                <ul className="space-y-2">
                  {person.roles.map((role) => {
                    const lastAdminBlocked =
                      role === "admin" && person.is_last_admin;
                    const key = `${person.id}:revoke:${role}`;
                    return (
                      <li
                        key={role}
                        className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-brand-line/80 bg-brand-cream/35 px-4 py-3"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold text-brand-navy">
                            {roleLabel(role)}
                          </p>
                          <p className="mt-0.5 text-xs leading-relaxed text-brand-muted">
                            {lastAdminBlocked
                              ? "The last admin cannot be removed. Grant Admin to someone else first."
                              : roleDescription(role)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={pending !== null || lastAdminBlocked}
                          title={
                            lastAdminBlocked
                              ? "The last admin cannot be removed"
                              : undefined
                          }
                          onClick={() => setConfirm({ type: "revoke", role })}
                          className="border-brand-navy/15 bg-white"
                        >
                          {pending === key ? "Removing…" : "Remove"}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="rounded-2xl border border-dashed border-brand-navy/20 px-4 py-4 text-sm text-brand-muted">
                  This person has no roles yet.
                </p>
              )}

              <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-brand-line/80 bg-white p-3.5">
                <label
                  htmlFor={`${person.id}-grant-role`}
                  className="min-w-[10rem] flex-1 text-xs font-semibold text-brand-muted"
                >
                  Add role
                  <select
                    id={`${person.id}-grant-role`}
                    value={roleChoice}
                    onChange={(event) => setRoleChoice(event.target.value)}
                    disabled={pending !== null || availableRoles.length === 0}
                    className="mt-1 h-11 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
                  >
                    <option value="">
                      {availableRoles.length === 0
                        ? "All roles assigned"
                        : "Choose a role"}
                    </option>
                    {availableRoles.map((role) => (
                      <option key={role.code} value={role.code}>
                        {role.label}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  type="button"
                  size="sm"
                  disabled={pending !== null || !roleChoice}
                  onClick={() => roleChoice && setConfirm({ type: "grant", role: roleChoice })}
                >
                  Grant role
                </Button>
              </div>
            </section>

            <section
              aria-labelledby="person-tutor-heading"
              className="space-y-3 border-t border-brand-line/70 pt-6"
            >
              <div className="flex items-center gap-2">
                <UserCog className="size-4 text-brand-blue-ink" aria-hidden="true" />
                <h2
                  id="person-tutor-heading"
                  className="text-base font-extrabold tracking-[-0.015em] text-brand-navy"
                >
                  Tutor status
                </h2>
              </div>
              {isTutor ? (
                <>
                  <p className="text-sm leading-relaxed text-brand-muted">
                    {person.tutor_active
                      ? `Active tutors can be assigned and offered for booking. They currently have ${futureSessions} future scheduled ${sessionWord}.`
                      : `Inactive tutors are hidden from new bookings and assignments. They currently have ${futureSessions} future scheduled ${sessionWord}.`}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pending !== null}
                    onClick={() =>
                      setConfirm({
                        type: person.tutor_active ? "deactivate" : "activate",
                      })
                    }
                    className="border-brand-navy/15 bg-white"
                  >
                    {pending === `${person.id}:active`
                      ? "Saving…"
                      : person.tutor_active
                        ? "Deactivate tutor"
                        : "Activate tutor"}
                  </Button>
                </>
              ) : (
                <p className="text-sm leading-relaxed text-brand-muted">
                  Grant the Tutor role to manage tutor activation and cover
                  impact.
                </p>
              )}
            </section>

            <section
              aria-labelledby="person-name-heading"
              className="space-y-3 border-t border-brand-line/70 pt-6"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-brand-blue-ink" aria-hidden="true" />
                <h2
                  id="person-name-heading"
                  className="text-base font-extrabold tracking-[-0.015em] text-brand-navy"
                >
                  Display name
                </h2>
              </div>
              <form onSubmit={saveName} className="space-y-2">
                <label
                  htmlFor={`${person.id}-display-name`}
                  className="block text-xs font-semibold text-brand-muted"
                >
                  Shown on schedules, consultations and notifications
                </label>
                <div className="flex flex-wrap gap-2">
                  <Input
                    id={`${person.id}-display-name`}
                    value={nameDraft}
                    maxLength={120}
                    disabled={pending !== null}
                    onChange={(event) => setNameDraft(event.target.value)}
                    className="h-11 min-w-[12rem] flex-1 rounded-xl border-brand-navy/15 bg-white px-3.5 text-sm text-brand-navy"
                  />
                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={pending !== null || !nameChanged}
                    className="h-11 border-brand-navy/15 bg-white"
                  >
                    {pending === `${person.id}:set_display_name`
                      ? "Saving…"
                      : "Save name"}
                  </Button>
                </div>
              </form>
            </section>
          </div>
        </SheetContent>
      </Sheet>

      {confirmContent ? (
        <ConfirmActionDialog
          open={Boolean(confirm)}
          onOpenChange={(open) => {
            if (!open && !pending) setConfirm(null);
          }}
          title={confirmContent.title}
          description={confirmContent.description}
          confirmLabel={confirmContent.confirmLabel}
          destructive={confirmContent.destructive}
          pending={pending !== null}
          onConfirm={() => void confirmContent.onConfirm()}
        >
          {confirmContent.details ? <p>{confirmContent.details}</p> : null}
        </ConfirmActionDialog>
      ) : null}
    </>
  );
}
