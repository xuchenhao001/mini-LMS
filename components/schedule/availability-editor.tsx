"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { saveAvailabilityRequest } from "@/lib/operations/client";
import type { AvailabilityRule, MyAvailability } from "@/lib/operations/types";

const WEEKDAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
  { value: 7, label: "Sunday" },
];

export function AvailabilityEditor({
  initial,
  timeZone,
}: {
  initial: MyAvailability;
  timeZone: string;
}) {
  const router = useRouter();
  const [rules, setRules] = useState<AvailabilityRule[]>(initial.rules);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateRule(index: number, patch: Partial<AvailabilityRule>) {
    setRules((current) =>
      current.map((rule, ruleIndex) =>
        ruleIndex === index ? { ...rule, ...patch } : rule,
      ),
    );
    if (error) setError(null);
  }

  function addRule(weekday: number) {
    const nextStart = rules
      .filter((rule) => rule.weekday === weekday)
      .reduce((latest, rule) => (rule.end_local > latest ? rule.end_local : latest), "08:00");
    const startHour = Math.min(20, Math.max(9, Number(nextStart.slice(0, 2))));
    const start = `${String(startHour).padStart(2, "0")}:00`;
    const end = `${String(Math.min(23, startHour + 2)).padStart(2, "0")}:00`;
    setRules((current) => [
      ...current,
      { weekday, start_local: start, end_local: end },
    ]);
    if (error) setError(null);
  }

  function removeRule(index: number) {
    setRules((current) => current.filter((_, ruleIndex) => ruleIndex !== index));
    if (error) setError(null);
  }

  async function handleSave() {
    if (pending) return;
    setError(null);
    for (const rule of rules) {
      if (rule.start_local >= rule.end_local) {
        setError("Each availability window must end after it starts.");
        return;
      }
    }
    setPending(true);
    const result = await saveAvailabilityRequest(rules);
    setPending(false);
    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      setError(result.message);
      return;
    }
    toast.success("Availability saved.");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {!initial.active ? (
        <div className="rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-900 ring-1 ring-amber-200">
          Your tutor profile is inactive. Ask an administrator to reactivate it
          before changing availability.
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive"
        >
          {error}
        </div>
      ) : null}

      <div className="space-y-3">
        {WEEKDAYS.map((day) => {
          const dayRules = rules
            .map((rule, index) => ({ rule, index }))
            .filter(({ rule }) => rule.weekday === day.value);
          return (
            <div
              key={day.value}
              className="rounded-2xl border border-brand-line/80 bg-white p-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-extrabold text-brand-navy">{day.label}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 border-brand-navy/15 bg-white"
                  onClick={() => addRule(day.value)}
                  disabled={pending || !initial.active}
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  Add window
                </Button>
              </div>
              {dayRules.length === 0 ? (
                <p className="mt-2 text-xs font-semibold text-brand-muted">Not available</p>
              ) : (
                <div className="mt-2 space-y-2">
                  {dayRules.map(({ rule, index }) => (
                    <div key={`${day.value}-${index}`} className="flex flex-wrap items-center gap-2">
                      <label className="sr-only" htmlFor={`avail-start-${index}`}>
                        {day.label} start
                      </label>
                      <input
                        id={`avail-start-${index}`}
                        type="time"
                        value={rule.start_local}
                        onChange={(event) =>
                          updateRule(index, { start_local: event.target.value })
                        }
                        disabled={pending || !initial.active}
                        className="h-10 rounded-xl border border-brand-navy/15 bg-white px-2.5 text-sm font-semibold text-brand-navy"
                      />
                      <span className="text-xs font-bold text-brand-muted">to</span>
                      <label className="sr-only" htmlFor={`avail-end-${index}`}>
                        {day.label} end
                      </label>
                      <input
                        id={`avail-end-${index}`}
                        type="time"
                        value={rule.end_local}
                        onChange={(event) =>
                          updateRule(index, { end_local: event.target.value })
                        }
                        disabled={pending || !initial.active}
                        className="h-10 rounded-xl border border-brand-navy/15 bg-white px-2.5 text-sm font-semibold text-brand-navy"
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove ${day.label} window`}
                        onClick={() => removeRule(index)}
                        disabled={pending || !initial.active}
                        className="size-9 text-destructive hover:bg-destructive/10"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={() => void handleSave()} disabled={pending || !initial.active}>
          {pending ? "Saving…" : "Save availability"}
        </Button>
        <p className="text-xs text-brand-muted">
          Times are local to {timeZone}. Changes cannot remove windows covering
          an upcoming assigned consultation until it is rescheduled or covered.
        </p>
      </div>
    </div>
  );
}
