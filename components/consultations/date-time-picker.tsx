"use client";

import { useMemo, useState, type Ref } from "react";
import { CalendarIcon, ChevronDown, Clock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  type AvailabilityWindow,
  getTutorAvailableTimeSlots,
  isTutorCalendarDateSelectable,
} from "@/lib/scheduling/availability";
import {
  type SchedulingPolicy,
  validateBookingSchedule,
} from "@/lib/scheduling/policy";
import {
  calendarDateFromString,
  calendarDateToString,
  getAvailableTimeSlots,
  isCalendarDateSelectable,
  policyHoursSummary,
  todayInPolicy,
} from "@/lib/scheduling/slots";
import {
  formatZonedDateTime,
  getTimeZoneAbbreviation,
  localStartToInstant,
} from "@/lib/scheduling/zoned";
import { cn } from "@/lib/utils";

type DateTimePickerProps = {
  id: string;
  /** Committed wall-clock start ("YYYY-MM-DDTHH:mm") in the policy timezone. */
  value: string;
  onChange: (localStart: string) => void;
  policy: SchedulingPolicy;
  /** When supplied, available dates and times are narrowed to this tutor's windows. */
  availability?: AvailabilityWindow;
  disabled?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
  "aria-labelledby"?: string;
  className?: string;
  placeholder?: string;
  ref?: Ref<HTMLButtonElement>;
};

function displayValue(value: string, policy: SchedulingPolicy): string {
  if (!value) return "";
  const resolution = localStartToInstant(value, policy.timeZone);
  if (!resolution.ok) return value;
  return formatZonedDateTime(resolution.iso, policy.timeZone);
}

function dateFromValue(value: string): Date | undefined {
  if (!value) return undefined;
  return calendarDateFromString(value.slice(0, 10));
}

/**
 * Single shadcn-styled date-time field: a Popover trigger showing the chosen
 * date, time and zone, a Calendar limited by the scheduling policy, and an
 * accessible list of available start times for the selected day. Used by both
 * the booking form and the reschedule dialog.
 */
export function DateTimePicker({
  id,
  value,
  onChange,
  policy,
  availability,
  disabled = false,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  "aria-labelledby": ariaLabelledBy,
  className,
  placeholder = "Choose a date and time",
  ref,
}: DateTimePickerProps) {
  const [open, setOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date | undefined>(() =>
    dateFromValue(value),
  );
  const [now, setNow] = useState(() => Date.now());

  const selectedDateString = selectedDate
    ? calendarDateToString(selectedDate)
    : "";
  const slots = useMemo(
    () =>
      selectedDateString
        ? availability
          ? getTutorAvailableTimeSlots(selectedDateString, policy, availability, now)
          : getAvailableTimeSlots(selectedDateString, policy, now)
        : [],
    [selectedDateString, policy, availability, now],
  );
  const selectedTime = value ? value.slice(11, 16) : "";
  const abbreviatedZone = getTimeZoneAbbreviation(
    new Date(now).toISOString(),
    policy.timeZone,
  );
  const today = todayInPolicy(policy, now);
  const defaultMonth = calendarDateFromString(today) ?? new Date();
  const hasValue = Boolean(value);
  const display = displayValue(value, policy);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      setSelectedDate(dateFromValue(value));
      setNow(Date.now());
    }
    setOpen(nextOpen);
  }

  function handleDateSelect(date: Date | undefined) {
    setSelectedDate(date ?? undefined);
  }

  function handleTimeSelect(slotLocalStart: string) {
    onChange(slotLocalStart);
    setOpen(false);
  }

  function handleClear() {
    onChange("");
    setSelectedDate(undefined);
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          ref={ref}
          id={id}
          type="button"
          variant="outline"
          disabled={disabled}
          aria-invalid={ariaInvalid || undefined}
          aria-describedby={ariaDescribedBy}
          aria-labelledby={
            ariaLabelledBy ? `${ariaLabelledBy} ${id}-value` : undefined
          }
          className={cn(
            "h-12 w-full justify-start gap-2.5 rounded-xl border-brand-navy/15 bg-brand-cream/40 px-3.5 text-left text-base font-medium text-brand-navy hover:border-brand-blue hover:bg-white focus-visible:border-brand-blue focus-visible:bg-white aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
            !hasValue && "font-normal text-brand-muted/70",
            className,
          )}
        >
          <CalendarIcon
            className="size-4 shrink-0 text-brand-blue-ink"
            aria-hidden="true"
          />
          <span id={`${id}-value`} className="min-w-0 flex-1 truncate">
            {hasValue ? display : placeholder}
          </span>
          <ChevronDown
            className="size-4 shrink-0 text-brand-muted"
            aria-hidden="true"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        aria-label="Choose a date and time"
        className="w-[min(21.5rem,calc(100vw-2rem))] gap-0 overflow-hidden rounded-2xl border border-brand-line/80 bg-white p-0 shadow-[0_24px_60px_-30px_rgba(12,49,102,0.45)] ring-brand-navy/10"
      >
        <div className="flex justify-center p-2 pb-0">
          <Calendar
            mode="single"
            selected={selectedDate}
            defaultMonth={defaultMonth}
            onSelect={handleDateSelect}
            disabled={(date) =>
              availability
                ? !isTutorCalendarDateSelectable(date, policy, availability, now)
                : !isCalendarDateSelectable(date, policy, now)
            }
            className="bg-transparent p-1 [--cell-size:--spacing(9)]"
          />
        </div>

        <div className="border-t border-brand-line/70 p-3">
          <div className="flex items-center justify-between gap-2 text-xs font-semibold text-brand-muted">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden="true" />
              {selectedDateString
                ? `Available times · ${selectedDateString}`
                : "Choose a date, then a time"}
            </span>
            <span className="rounded-full bg-brand-sky-soft px-2 py-0.5 text-[0.68rem] font-bold text-brand-navy">
              {abbreviatedZone || policy.timeZone}
            </span>
          </div>

          {selectedDate ? (
            slots.length > 0 ? (
              <div
                role="group"
                aria-label="Available times"
                className="mt-2 grid max-h-44 grid-cols-3 gap-1.5 overflow-y-auto pr-1"
              >
                {slots.map((slot) => {
                  const isSelected = slot.time === selectedTime;
                  return (
                    <Button
                      key={slot.localStart}
                      type="button"
                      size="sm"
                      variant={isSelected ? "secondary" : "ghost"}
                      aria-pressed={isSelected}
                      onClick={() => handleTimeSelect(slot.localStart)}
                      className={cn(
                        "h-9 justify-center rounded-lg px-2 text-sm font-semibold",
                        isSelected
                          ? "bg-brand-sky-soft text-brand-navy ring-1 ring-brand-blue/40"
                          : "text-brand-navy hover:bg-brand-sky-soft/70",
                      )}
                    >
                      {slot.label}
                    </Button>
                  );
                })}
              </div>
            ) : (
              <p className="mt-2 rounded-xl bg-brand-sand/60 px-3 py-2.5 text-xs leading-relaxed text-brand-muted">
                No times are available on this day.
              </p>
            )
          ) : (
            <p className="mt-2 text-xs leading-relaxed text-brand-muted">
              Pick an available day from the calendar to see start times.
            </p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-brand-line/70 bg-brand-cream/50 px-3 py-2 text-[0.7rem] leading-snug text-brand-muted">
          <span>
            {policyHoursSummary(policy)} · {policy.timeZone}
          </span>
          {hasValue ? (
            <button
              type="button"
              onClick={handleClear}
              className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold text-brand-blue-ink hover:bg-brand-sky-soft focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
            >
              Clear
            </button>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Tells whether a committed wall-clock value satisfies the current policy. */
export function validatePickerValue(
  value: string,
  policy: SchedulingPolicy,
  now: number = Date.now(),
): string | null {
  if (!value) return "Choose a date and time.";
  const resolution = localStartToInstant(value, policy.timeZone);
  if (!resolution.ok) {
    return resolution.reason === "nonexistent"
      ? "That local time does not occur because of daylight saving. Choose another time."
      : "Choose a valid date and time.";
  }
  const issues = validateBookingSchedule({
    iso: resolution.iso,
    timeZone: policy.timeZone,
    durationMinutes: policy.defaultDurationMinutes,
    policy,
    now,
  });
  return issues[0]?.message ?? null;
}
