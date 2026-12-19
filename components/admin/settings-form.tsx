"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { updateSettingsRequest } from "@/lib/operations/client";
import type { SchedulingPolicy } from "@/lib/scheduling/policy";

const WEEKDAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

export function SettingsForm({ policy }: { policy: SchedulingPolicy }) {
  const router = useRouter();
  const [values, setValues] = useState({
    timeZone: policy.timeZone,
    openTime: policy.openTime,
    closeTime: policy.closeTime,
    openWeekdays: policy.openWeekdays,
    minNoticeMinutes: String(policy.minNoticeMinutes),
    maxHorizonDays: String(policy.maxHorizonDays),
    defaultDurationMinutes: String(policy.defaultDurationMinutes),
    minDurationMinutes: String(policy.minDurationMinutes),
    maxDurationMinutes: String(policy.maxDurationMinutes),
    slotStepMinutes: String(policy.slotStepMinutes),
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function toggleWeekday(day: number) {
    setValues((current) => ({
      ...current,
      openWeekdays: current.openWeekdays.includes(day)
        ? current.openWeekdays.filter((value) => value !== day)
        : [...current.openWeekdays, day].sort((a, b) => a - b),
    }));
  }

  async function handleSave() {
    if (pending) return;
    setError(null);
    setPending(true);
    const result = await updateSettingsRequest({
      timeZone: values.timeZone.trim(),
      openTime: values.openTime,
      closeTime: values.closeTime,
      openWeekdays: values.openWeekdays,
      minNoticeMinutes: Number(values.minNoticeMinutes),
      maxHorizonDays: Number(values.maxHorizonDays),
      defaultDurationMinutes: Number(values.defaultDurationMinutes),
      minDurationMinutes: Number(values.minDurationMinutes),
      maxDurationMinutes: Number(values.maxDurationMinutes),
      slotStepMinutes: Number(values.slotStepMinutes),
    });
    setPending(false);
    if (!result.ok) {
      if (result.code === "unauthenticated") {
        router.push("/login");
        return;
      }
      setError(result.message);
      return;
    }
    toast.success("Scheduling policy saved.");
    router.refresh();
  }

  return (
    <section className="space-y-5 rounded-[1.9rem] border border-brand-line/85 bg-white p-5 shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)] sm:p-6">
      {error ? (
        <div role="alert" className="rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive">
          {error}
        </div>
      ) : null}

      <FormField
        id="settings-timezone"
        label="Organisation time zone"
        hint="IANA timezone identifier, e.g. Australia/Melbourne."
      >
        {(fieldProps) => (
          <Input
            {...fieldProps}
            value={values.timeZone}
            onChange={(event) =>
              setValues((current) => ({ ...current, timeZone: event.target.value }))
            }
            disabled={pending}
          />
        )}
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="settings-open-time" label="Opening time">
          {(fieldProps) => (
            <Input
              {...fieldProps}
              type="time"
              value={values.openTime}
              onChange={(event) =>
                setValues((current) => ({ ...current, openTime: event.target.value }))
              }
              disabled={pending}
            />
          )}
        </FormField>
        <FormField id="settings-close-time" label="Closing time">
          {(fieldProps) => (
            <Input
              {...fieldProps}
              type="time"
              value={values.closeTime}
              onChange={(event) =>
                setValues((current) => ({ ...current, closeTime: event.target.value }))
              }
              disabled={pending}
            />
          )}
        </FormField>
      </div>

      <fieldset>
        <legend className="text-sm font-bold text-brand-navy">Open weekdays</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {WEEKDAYS.map((day) => {
            const checked = values.openWeekdays.includes(day.value);
            return (
              <label
                key={day.value}
                className={`touch-target inline-flex cursor-pointer items-center gap-2 rounded-full px-3 py-1.5 text-xs font-bold ring-1 ring-inset transition-colors ${
                  checked
                    ? "bg-brand-sky-soft text-brand-navy ring-brand-blue/30"
                    : "bg-white text-brand-muted ring-brand-line"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleWeekday(day.value)}
                  disabled={pending}
                  className="sr-only"
                />
                {day.label}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {(
          [
            ["minNoticeMinutes", "Minimum notice (minutes)", 0, 10080],
            ["maxHorizonDays", "Booking horizon (days)", 1, 365],
            ["defaultDurationMinutes", "Default duration (minutes)", 15, 480],
            ["minDurationMinutes", "Minimum duration (minutes)", 15, 480],
            ["maxDurationMinutes", "Maximum duration (minutes)", 15, 480],
            ["slotStepMinutes", "Slot step (minutes)", 5, 60],
          ] as const
        ).map(([key, label, min, max]) => (
          <FormField key={key} id={`settings-${key}`} label={label}>
            {(fieldProps) => (
              <Input
                {...fieldProps}
                type="number"
                min={min}
                max={max}
                value={values[key]}
                onChange={(event) =>
                  setValues((current) => ({
                    ...current,
                    [key]: event.target.value,
                  }))
                }
                disabled={pending}
              />
            )}
          </FormField>
        ))}
      </div>

      <Button type="button" onClick={() => void handleSave()} disabled={pending}>
        {pending ? "Saving…" : "Save scheduling policy"}
      </Button>
    </section>
  );
}
