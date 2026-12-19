"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { StatusBadge } from "@/components/consultations/status-badge";
import { Button } from "@/components/ui/button";
import {
  calendarDateForInstant,
  formatCalendarDay,
  formatCalendarTimeRange,
  formatCalendarTimeWindow,
  shiftCalendarPeriod,
  type CalendarRange,
  type CalendarView,
} from "@/lib/scheduling/calendar";
import type { AvailabilityRule } from "@/lib/scheduling/availability";
import type {
  ScheduleConsultation,
  ScheduleTimeOff,
} from "@/lib/operations/types";
import { cn } from "@/lib/utils";

const EVENT_TONES: Record<
  ScheduleConsultation["status"],
  { surface: string; rail: string }
> = {
  scheduled: {
    surface: "bg-brand-sky-soft/70 hover:bg-brand-sky-soft",
    rail: "bg-brand-blue",
  },
  completed: {
    surface: "bg-brand-lime/15 hover:bg-brand-lime/25",
    rail: "bg-brand-navy",
  },
  cancelled: {
    surface: "bg-brand-sand/45 hover:bg-brand-sand/70",
    rail: "bg-status-cancelled",
  },
  no_show: {
    surface: "bg-brand-sand/45 hover:bg-brand-sand/70",
    rail: "bg-brand-muted",
  },
};

function buildHref(
  basePath: string,
  params: {
    view: CalendarView;
    date: string;
    query?: Record<string, string | undefined>;
  },
) {
  const search = new URLSearchParams();
  search.set("view", params.view);
  search.set("date", params.date);
  for (const [key, value] of Object.entries(params.query ?? {})) {
    if (value) search.set(key, value);
  }
  return `${basePath}?${search.toString()}`;
}

function localDateKey(iso: string, timeZone: string): string {
  return calendarDateForInstant(iso, timeZone);
}

function lastLocalDateKey(iso: string, timeZone: string): string {
  const end = Date.parse(iso);
  if (Number.isNaN(end)) return calendarDateForInstant(iso, timeZone);
  return calendarDateForInstant(new Date(Math.max(0, end - 1)).toISOString(), timeZone);
}

function timeOffByDay(
  timeOff: ScheduleTimeOff[],
  days: string[],
  timeZone: string,
): Map<string, ScheduleTimeOff[]> {
  const map = new Map<string, ScheduleTimeOff[]>();
  for (const block of timeOff) {
    const startDay = localDateKey(block.starts_at, timeZone);
    const endDay = lastLocalDateKey(block.ends_at, timeZone);
    for (const day of days) {
      if (day >= startDay && day <= endDay) {
        const list = map.get(day) ?? [];
        list.push(block);
        map.set(day, list);
      }
    }
  }
  return map;
}

function EventButton({
  consultation,
  timeZone,
  showTutor,
  onSelect,
}: {
  consultation: ScheduleConsultation;
  timeZone: string;
  showTutor: boolean;
  onSelect: (consultation: ScheduleConsultation) => void;
}) {
  const tone = EVENT_TONES[consultation.status];
  const timeLabel = formatCalendarTimeRange(
    consultation.scheduled_at,
    consultation.ends_at,
    timeZone,
  );

  return (
    <button
      type="button"
      data-event-id={consultation.id}
      data-status={consultation.status}
      onClick={() => onSelect(consultation)}
      className={cn(
        "group relative flex w-full min-w-0 flex-col items-start rounded-xl py-2 pr-2 pl-3 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
        tone.surface,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "absolute inset-y-2 left-0 w-[3px] rounded-full",
          tone.rail,
        )}
      />
      <span className="flex w-full min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <span className="text-xs leading-snug font-bold whitespace-nowrap text-brand-navy tabular-nums">
          {timeLabel}
        </span>
        {consultation.has_open_handoff ? (
          <span className="inline-flex items-center gap-1 text-xs leading-snug font-bold text-amber-900">
            <span
              aria-hidden="true"
              className="size-1.5 shrink-0 rounded-full bg-amber-500"
            />
            Cover
          </span>
        ) : null}
      </span>
      <span className="mt-0.5 block w-full truncate text-sm leading-snug font-bold text-brand-navy">
        {consultation.student_name}
      </span>
      {showTutor ? (
        <span className="block w-full truncate text-xs leading-snug font-semibold text-brand-muted">
          {consultation.tutor_name ?? "Unassigned"}
        </span>
      ) : null}
      <StatusBadge
        status={consultation.status}
        variant="compact"
        className="mt-1.5"
      />
    </button>
  );
}

export function ScheduleCalendar({
  view,
  date,
  today,
  range,
  basePath,
  timeZone,
  consultations,
  timeOff,
  availability,
  query,
  onSelectConsultation,
}: {
  view: CalendarView;
  date: string;
  today: string;
  range: CalendarRange;
  basePath: string;
  timeZone: string;
  consultations: ScheduleConsultation[];
  timeOff: ScheduleTimeOff[];
  availability?: AvailabilityRule[];
  query?: Record<string, string | undefined>;
  onSelectConsultation: (consultation: ScheduleConsultation) => void;
}) {
  const dayKeys = useMemo(() => range.days.map((day) => day.date), [range.days]);
  const consultationsByDay = useMemo(() => {
    const map = new Map<string, ScheduleConsultation[]>();
    for (const consultation of consultations) {
      const key = localDateKey(consultation.scheduled_at, timeZone);
      const list = map.get(key) ?? [];
      list.push(consultation);
      map.set(key, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => Date.parse(a.scheduled_at) - Date.parse(b.scheduled_at));
    }
    return map;
  }, [consultations, timeZone]);
  const leaveByDay = useMemo(
    () => timeOffByDay(timeOff, dayKeys, timeZone),
    [timeOff, dayKeys, timeZone],
  );

  const initialSelectedDay = useMemo(() => {
    if (date >= range.startDate && date <= range.endDate) return date;
    const firstInMonth = range.days.find((day) => day.inCurrentMonth);
    return firstInMonth?.date ?? range.startDate;
  }, [date, range]);
  const [selectedDay, setSelectedDay] = useState(initialSelectedDay);
  const activeSelectedDay = dayKeys.includes(selectedDay)
    ? selectedDay
    : initialSelectedDay;

  const prevDate = shiftCalendarPeriod(date, view, -1);
  const nextDate = shiftCalendarPeriod(date, view, 1);

  const availabilityFor = (weekday: number) =>
    (availability ?? []).filter((rule) => rule.weekday === weekday);

  return (
    <section className="space-y-4" aria-label="Schedule calendar">
      <div
        data-schedule-toolbar
        className="rounded-[1.6rem] border border-brand-line/80 bg-white px-3 py-3 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] sm:px-4"
      >
        <div className="grid grid-cols-1 items-center gap-x-2 gap-y-3 min-[380px]:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[auto_minmax(0,1fr)_auto] lg:gap-x-4">
          <div className="order-2 flex items-center gap-1 lg:order-1">
            <Button
              asChild
              variant="outline"
              size="icon"
              className="h-11 w-11 border-brand-navy/15 bg-white lg:h-10 lg:w-10"
            >
              <Link
                href={buildHref(basePath, { view, date: prevDate, query })}
                aria-label="Previous period"
              >
                <ChevronLeft className="size-4" aria-hidden="true" />
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="sm"
              className="h-11 border-brand-navy/15 bg-white px-3 lg:h-9 lg:px-4"
            >
              <Link href={buildHref(basePath, { view, date: today, query })}>
                Today
              </Link>
            </Button>
            <Button
              asChild
              variant="outline"
              size="icon"
              className="h-11 w-11 border-brand-navy/15 bg-white lg:h-10 lg:w-10"
            >
              <Link
                href={buildHref(basePath, { view, date: nextDate, query })}
                aria-label="Next period"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </div>

          <h2 className="order-1 text-center text-lg leading-tight font-extrabold tracking-[-0.02em] text-brand-navy min-[380px]:col-span-2 sm:text-xl lg:order-2 lg:col-span-1">
            {range.title}
          </h2>

          <div className="order-3 flex items-center gap-0.5 justify-self-end rounded-full bg-brand-sand/70 p-1">
            {(["week", "month"] as const).map((option) => (
              <Link
                key={option}
                href={buildHref(basePath, { view: option, date, query })}
                aria-current={view === option ? "page" : undefined}
                className={cn(
                  "touch-target inline-flex h-11 min-w-11 items-center justify-center rounded-full px-3.5 text-xs leading-none font-bold capitalize transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none lg:h-8 lg:min-h-0 lg:min-w-0 lg:px-3.5",
                  view === option
                    ? "bg-brand-navy text-white"
                    : "text-brand-navy hover:bg-white/70",
                )}
              >
                {option}
              </Link>
            ))}
          </div>
        </div>
      </div>

      <p className="text-xs font-semibold text-brand-muted">
        All times shown in {timeZone}.
      </p>

      {view === "week" ? (
        <div
          data-schedule-week
          className="overflow-hidden rounded-[1.6rem] border border-brand-line/80 bg-white shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)]"
        >
          <div className="grid divide-y divide-brand-line/70 xl:grid-cols-7 xl:divide-x xl:divide-y-0">
            {range.days.map((day) => {
              const label = formatCalendarDay(day.date);
              const events = consultationsByDay.get(day.date) ?? [];
              const leaves = leaveByDay.get(day.date) ?? [];
              const windows = availabilityFor(day.weekday);
              const isToday = day.date === today;
              return (
                <div
                  key={day.date}
                  data-day={day.date}
                  className={cn(
                    "grid min-w-0 grid-cols-[4.25rem_minmax(0,1fr)] content-start gap-x-3 gap-y-2 p-4 sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-x-4 xl:flex xl:min-h-[12.5rem] xl:flex-col xl:gap-0 xl:p-3",
                    isToday && "bg-brand-sky-soft/40",
                  )}
                >
                  <p className="flex min-w-0 flex-col gap-0.5 xl:flex-row xl:flex-wrap xl:items-center xl:gap-x-2 xl:gap-y-1">
                    <span className="text-xs leading-none font-bold tracking-[0.1em] text-brand-muted uppercase">
                      {label.weekdayShort}
                    </span>
                    <span className="text-sm leading-snug font-extrabold tracking-[-0.01em] whitespace-nowrap text-brand-navy">
                      {label.dayMonth}
                    </span>
                    {isToday ? (
                      <span className="inline-flex w-fit items-center rounded-full bg-white px-2 py-0.5 text-xs leading-snug font-bold text-brand-navy ring-1 ring-brand-blue/30">
                        Today
                      </span>
                    ) : null}
                  </p>

                  <div className="flex min-w-0 flex-col gap-2 xl:mt-3 xl:flex-1">
                    {availability ? (
                      <p className="text-xs leading-snug font-semibold text-brand-muted">
                        {windows.length > 0
                          ? windows
                              .map((rule) =>
                                formatCalendarTimeWindow(
                                  rule.start_local,
                                  rule.end_local,
                                ),
                              )
                              .join(", ")
                          : "Not available"}
                      </p>
                    ) : null}

                    {leaves.map((leave) => (
                      <span
                        key={`${leave.id}-${day.date}`}
                        className={cn(
                          "rounded-lg px-2 py-1 text-xs leading-snug font-bold",
                          leave.status === "approved"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
                        )}
                      >
                        Leave ({leave.status}){leave.tutor_name ? ` · ${leave.tutor_name}` : ""}
                      </span>
                    ))}

                    {events.length > 0 ? (
                      <div className="min-w-0 space-y-2">
                        {events.map((consultation) => (
                          <EventButton
                            key={consultation.id}
                            consultation={consultation}
                            timeZone={timeZone}
                            showTutor={Boolean(consultation.tutor_name)}
                            onSelect={onSelectConsultation}
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs leading-snug font-medium text-brand-muted xl:mt-auto">
                        No consultations
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div
            role="region"
            aria-label="Month calendar"
            tabIndex={0}
            className="overflow-x-auto rounded-[1.6rem] border border-brand-line/80 bg-white p-2 focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
          >
            <div className="min-w-[44rem]">
              <div className="grid grid-cols-7 px-1 pb-2 text-center text-xs font-bold tracking-wide text-brand-muted uppercase">
                {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => (
                  <div key={name} className="py-1">
                    {name}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {range.days.map((day) => {
                  const events = consultationsByDay.get(day.date) ?? [];
                  const leaves = leaveByDay.get(day.date) ?? [];
                  const isToday = day.date === today;
                  const isSelected = day.date === activeSelectedDay;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDay(day.date)}
                      aria-pressed={isSelected}
                      aria-label={`${formatCalendarDay(day.date).long}${
                        leaves.length > 0 ? ", on leave" : ""
                      }${
                        events.length > 0
                          ? `, ${events.length} ${events.length === 1 ? "session" : "sessions"}`
                          : ""
                      }`}
                      className={cn(
                        "flex min-h-24 flex-col items-start gap-1 rounded-xl border p-2 text-left transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
                        isSelected
                          ? "border-brand-blue bg-brand-sky-soft/60"
                          : "border-brand-line/70 hover:bg-brand-cream/70",
                        !day.inCurrentMonth && "opacity-55",
                      )}
                    >
                      <span
                        className={cn(
                          "flex size-6 items-center justify-center rounded-full text-xs font-extrabold",
                          isToday ? "bg-brand-navy text-white" : "text-brand-navy",
                        )}
                      >
                        {day.dayNumber}
                      </span>
                      {leaves.length > 0 ? (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs leading-none font-bold text-amber-900">
                          Leave
                        </span>
                      ) : null}
                      {events.length > 0 ? (
                        <span className="rounded-full bg-brand-sky-soft px-1.5 py-0.5 text-xs leading-none font-extrabold text-brand-navy">
                          {events.length} {events.length === 1 ? "session" : "sessions"}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="rounded-[1.6rem] border border-brand-line/80 bg-white p-4 sm:p-5">
            <h3 className="text-base font-extrabold text-brand-navy">
              {formatCalendarDay(activeSelectedDay).long}
            </h3>
            {(consultationsByDay.get(activeSelectedDay) ?? []).length === 0 &&
            (leaveByDay.get(activeSelectedDay) ?? []).length === 0 ? (
              <p className="mt-2 text-sm text-brand-muted">
                Nothing scheduled on this day.
              </p>
            ) : (
              <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                {(consultationsByDay.get(activeSelectedDay) ?? []).map((consultation) => (
                  <EventButton
                    key={consultation.id}
                    consultation={consultation}
                    timeZone={timeZone}
                    showTutor={Boolean(consultation.tutor_name)}
                    onSelect={onSelectConsultation}
                  />
                ))}
                {(leaveByDay.get(activeSelectedDay) ?? []).map((leave) => (
                  <div
                    key={leave.id}
                    className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 ring-1 ring-amber-200"
                  >
                    Leave ({leave.status}) · {leave.tutor_name ?? "Tutor"} ·{" "}
                    {formatCalendarTimeRange(leave.starts_at, leave.ends_at, timeZone)}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
