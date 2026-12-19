"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { peopleActionRequest } from "@/lib/operations/client";
import type { PeopleData, PersonRow } from "@/lib/operations/types";

export function PeopleManager({ data }: { data: PeopleData }) {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [roleChoice, setRoleChoice] = useState<Record<string, string>>({});
  const [nameDrafts, setNameDrafts] = useState<Record<string, string>>({});

  const adminCount = data.people.filter((person) =>
    person.roles.includes("admin"),
  ).length;

  const roleLabel = (code: string) =>
    data.roles.find((role) => role.code === code)?.label ?? code;

  async function runAction(
    key: string,
    person: PersonRow,
    action:
      | { action: "grant_role"; role: string }
      | { action: "revoke_role"; role: string }
      | { action: "set_tutor_active"; active: boolean }
      | { action: "set_display_name"; displayName: string },
  ) {
    if (pending) return;
    setPending(key);
    const result = await peopleActionRequest({ ...action, userId: person.id });
    setPending(null);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success("People updated.");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {data.people.map((person) => {
        const nameKey = `${person.id}-name`;
        const nameValue = nameDrafts[person.id] ?? person.display_name;
        const chosenRole = roleChoice[person.id] ?? "";
        const availableRoles = data.roles.filter(
          (role) => !person.roles.includes(role.code),
        );
        const isLastAdmin =
          person.roles.includes("admin") && adminCount <= 1;
        return (
          <article
            key={person.id}
            className="rounded-[1.75rem] border border-brand-line/85 bg-white p-5 shadow-[0_20px_50px_-42px_rgba(12,49,102,0.3)]"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
                  {person.display_name || "Unnamed user"}
                </h2>
                <p className="mt-0.5 truncate text-sm text-brand-muted">
                  {person.email ?? "No email"}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {person.roles.map((role) => (
                    <span
                      key={role}
                      className="inline-flex items-center gap-1 rounded-full bg-brand-sky-soft py-0.5 pr-1 pl-2.5 text-xs font-bold text-brand-navy"
                    >
                      {roleLabel(role)}
                      <button
                        type="button"
                        aria-label={`Revoke ${roleLabel(role)} from ${person.display_name}`}
                        title={
                          role === "admin" && isLastAdmin
                            ? "The last admin cannot be removed"
                            : `Revoke ${roleLabel(role)}`
                        }
                        disabled={
                          pending !== null ||
                          (role === "admin" && isLastAdmin)
                        }
                        onClick={() =>
                          void runAction(`${person.id}-${role}`, person, {
                            action: "revoke_role",
                            role,
                          })
                        }
                        className="touch-target inline-flex size-6 items-center justify-center rounded-full text-brand-muted transition-colors hover:bg-white hover:text-destructive focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                  {person.roles.includes("tutor") ? (
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${
                        person.tutor_active
                          ? "bg-brand-sky-soft text-brand-navy ring-1 ring-brand-blue/15"
                          : "bg-brand-sand text-status-cancelled"
                      }`}
                    >
                      {person.tutor_active ? "Tutor active" : "Tutor inactive"}
                    </span>
                  ) : null}
                </div>
              </div>
              {person.roles.includes("tutor") ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="border-brand-navy/15 bg-white"
                  disabled={pending !== null}
                  onClick={() =>
                    void runAction(`${person.id}-active`, person, {
                      action: "set_tutor_active",
                      active: !person.tutor_active,
                    })
                  }
                >
                  {pending === `${person.id}-active`
                    ? "Saving…"
                    : person.tutor_active
                      ? "Deactivate tutor"
                      : "Activate tutor"}
                </Button>
              ) : null}
            </div>

            <div className="mt-4 grid gap-3 border-t border-brand-line/70 pt-4 md:grid-cols-2">
              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[10rem] flex-1">
                  <label
                    htmlFor={`${person.id}-role`}
                    className="mb-1 block text-xs font-semibold text-brand-muted"
                  >
                    Add role
                  </label>
                  <select
                    id={`${person.id}-role`}
                    value={chosenRole}
                    onChange={(event) =>
                      setRoleChoice((current) => ({
                        ...current,
                        [person.id]: event.target.value,
                      }))
                    }
                    disabled={pending !== null || availableRoles.length === 0}
                    className="h-10 w-full rounded-xl border border-brand-navy/15 bg-white px-3 text-sm font-semibold text-brand-navy"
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
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={pending !== null || !chosenRole}
                  onClick={() =>
                    void runAction(`${person.id}-grant`, person, {
                      action: "grant_role",
                      role: chosenRole,
                    })
                  }
                >
                  Grant
                </Button>
              </div>

              <div className="flex flex-wrap items-end gap-2">
                <div className="min-w-[10rem] flex-1">
                  <label
                    htmlFor={`${person.id}-name`}
                    className="mb-1 block text-xs font-semibold text-brand-muted"
                  >
                    Display name
                  </label>
                  <Input
                    id={`${person.id}-name`}
                    value={nameValue}
                    maxLength={120}
                    onChange={(event) =>
                      setNameDrafts((current) => ({
                        ...current,
                        [person.id]: event.target.value,
                      }))
                    }
                    disabled={pending !== null}
                    className="h-10"
                  />
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="border-brand-navy/15 bg-white"
                  disabled={
                    pending !== null ||
                    nameValue.trim().length === 0 ||
                    nameValue.trim() === person.display_name
                  }
                  onClick={() =>
                    void runAction(nameKey, person, {
                      action: "set_display_name",
                      displayName: nameValue.trim(),
                    })
                  }
                >
                  Save name
                </Button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
