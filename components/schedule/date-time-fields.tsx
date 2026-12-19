"use client";

import { Input } from "@/components/ui/input";
import { fieldControlClass } from "@/components/ui/form-field";

/**
 * Accessible date + time inputs using separate native date and time controls.
 * Values are interpreted in the organisation timezone by the caller, never
 * against the browser's ambiguous local datetime input.
 */
export function DateTimeFields({
  idPrefix,
  label,
  date,
  time,
  onChange,
  disabled = false,
  timeZone,
}: {
  idPrefix: string;
  label: string;
  date: string;
  time: string;
  onChange: (next: { date: string; time: string }) => void;
  disabled?: boolean;
  timeZone: string;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-bold text-brand-navy">{label}</legend>
      <div className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2">
        <div>
          <label
            htmlFor={`${idPrefix}-date`}
            className="mb-1 block text-xs font-semibold text-brand-muted"
          >
            Date
          </label>
          <Input
            id={`${idPrefix}-date`}
            type="date"
            value={date}
            onChange={(event) => onChange({ date: event.target.value, time })}
            disabled={disabled}
            className={fieldControlClass}
          />
        </div>
        <div>
          <label
            htmlFor={`${idPrefix}-time`}
            className="mb-1 block text-xs font-semibold text-brand-muted"
          >
            Time
          </label>
          <Input
            id={`${idPrefix}-time`}
            type="time"
            value={time}
            onChange={(event) => onChange({ date, time: event.target.value })}
            disabled={disabled}
            className={fieldControlClass}
          />
        </div>
      </div>
      <p className="text-xs text-brand-muted">Time zone: {timeZone}</p>
    </fieldset>
  );
}
