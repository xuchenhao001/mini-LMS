import { localStartToInstant } from "@/lib/scheduling/zoned";

export type CalendarView = "week" | "month";

export type CalendarDay = {
  /** Calendar date in the organisation timezone, YYYY-MM-DD. */
  date: string;
  /** ISO weekday: 1 = Monday … 7 = Sunday. */
  weekday: number;
  dayNumber: number;
  inCurrentMonth: boolean;
  isWeekend: boolean;
};

export type CalendarRange = {
  view: CalendarView;
  /** Anchor calendar date (YYYY-MM-DD) in the organisation timezone. */
  date: string;
  startDate: string;
  endDate: string;
  fromIso: string;
  toIso: string;
  title: string;
  days: CalendarDay[];
};

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (value: number) => String(value).padStart(2, "0");

export function parseCalendarDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const match = DATE_PATTERN.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

function dateFromParts(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function partsFromDate(date: string): {
  year: number;
  month: number;
  day: number;
} {
  const parsed = parseCalendarDate(date);
  if (!parsed) throw new Error(`Invalid calendar date: ${date}`);
  const [year, month, day] = parsed.split("-").map(Number);
  return { year, month, day };
}

export function addCalendarDays(date: string, days: number): string {
  const { year, month, day } = partsFromDate(date);
  const result = new Date(Date.UTC(year, month - 1, day + days));
  return dateFromParts(
    result.getUTCFullYear(),
    result.getUTCMonth() + 1,
    result.getUTCDate(),
  );
}

export function addCalendarMonths(date: string, months: number): string {
  const { year, month, day } = partsFromDate(date);
  const targetFirst = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(targetFirst.getUTCFullYear(), targetFirst.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return dateFromParts(
    targetFirst.getUTCFullYear(),
    targetFirst.getUTCMonth() + 1,
    Math.min(day, lastDay),
  );
}

export function isoWeekdayOfDate(date: string): number {
  const { year, month, day } = partsFromDate(date);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

export function startOfWeek(date: string): string {
  return addCalendarDays(date, -(isoWeekdayOfDate(date) - 1));
}

function startOfMonth(date: string): string {
  const { year, month } = partsFromDate(date);
  return dateFromParts(year, month, 1);
}

function endOfMonth(date: string): string {
  const { year, month } = partsFromDate(date);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return dateFromParts(year, month, lastDay);
}

export function formatCalendarDay(date: string): {
  weekdayShort: string;
  dayMonth: string;
  long: string;
} {
  const { year, month, day } = partsFromDate(date);
  const instant = new Date(Date.UTC(year, month - 1, day, 12));
  return {
    weekdayShort: new Intl.DateTimeFormat("en-AU", {
      weekday: "short",
      timeZone: "UTC",
    }).format(instant),
    dayMonth: new Intl.DateTimeFormat("en-AU", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }).format(instant),
    long: new Intl.DateTimeFormat("en-AU", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(instant),
  };
}

export function formatCalendarTitle(
  view: CalendarView,
  date: string,
): string {
  const { year, month, day } = partsFromDate(date);
  const instant = new Date(Date.UTC(year, month - 1, day, 12));
  if (view === "month") {
    return new Intl.DateTimeFormat("en-AU", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(instant);
  }
  const start = startOfWeek(date);
  const end = addCalendarDays(start, 6);
  const startParts = partsFromDate(start);
  const endParts = partsFromDate(end);
  const startDate = new Date(
    Date.UTC(startParts.year, startParts.month - 1, startParts.day, 12),
  );
  const endDate = new Date(
    Date.UTC(endParts.year, endParts.month - 1, endParts.day, 12),
  );
  const startText = new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(startDate);
  const endText = new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(endDate);
  return `${startText} – ${endText}`;
}

export function shiftCalendarPeriod(
  date: string,
  view: CalendarView,
  delta: -1 | 1,
): string {
  return view === "week"
    ? addCalendarDays(date, 7 * delta)
    : addCalendarMonths(startOfMonth(date), delta);
}

function toDay(
  date: string,
  monthAnchor: string | null,
): CalendarDay {
  const { day } = partsFromDate(date);
  const weekday = isoWeekdayOfDate(date);
  return {
    date,
    weekday,
    dayNumber: day,
    inCurrentMonth: monthAnchor
      ? date.slice(0, 7) === monthAnchor.slice(0, 7)
      : true,
    isWeekend: weekday >= 6,
  };
}

/**
 * Builds a bounded calendar range (one week or one month grid, at most 42
 * days) with UTC query boundaries resolved against the organisation timezone.
 */
export function buildCalendarRange(
  view: CalendarView,
  date: string,
  timeZone: string,
): CalendarRange {
  const anchor = parseCalendarDate(date) ?? parseCalendarDate(
    new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date()),
  )!;

  let startDate: string;
  let endDate: string;

  if (view === "week") {
    startDate = startOfWeek(anchor);
    endDate = addCalendarDays(startDate, 6);
  } else {
    const first = startOfMonth(anchor);
    const last = endOfMonth(anchor);
    startDate = startOfWeek(first);
    endDate = addCalendarDays(startOfWeek(last), 6);
  }

  const startInstant = localStartToInstant(`${startDate}T00:00`, timeZone);
  const dayAfterEnd = localStartToInstant(
    `${addCalendarDays(endDate, 1)}T00:00`,
    timeZone,
  );
  if (!startInstant.ok || !dayAfterEnd.ok) {
    throw new Error("Could not resolve calendar range in the organisation timezone.");
  }

  const totalDays =
    Math.round(
      (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) /
        86_400_000,
    ) + 1;
  const days: CalendarDay[] = [];
  for (let index = 0; index < totalDays; index += 1) {
    days.push(toDay(addCalendarDays(startDate, index), view === "month" ? anchor : null));
  }

  return {
    view,
    date: anchor,
    startDate,
    endDate,
    fromIso: startInstant.iso,
    toIso: dayAfterEnd.iso,
    title: formatCalendarTitle(view, anchor),
    days,
  };
}

/** Calendar date (YYYY-MM-DD) of an instant in the supplied timezone. */
export function calendarDateForInstant(
  iso: string,
  timeZone: string,
): string {
  const local = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
  return local.slice(0, 10);
}

/** Formats an instant as a short time in the organisation timezone, e.g. 9:30 am. */
export function formatCalendarTime(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-AU", {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(iso));
}

function splitTimeLabel(label: string): { clock: string; period: string } {
  const normalized = label.replace(/[\u00a0\u202f]/g, " ").trim();
  const match = /^(.*?)\s*([ap]m)$/i.exec(normalized);
  if (!match) return { clock: normalized, period: "" };
  return { clock: match[1], period: match[2].toLowerCase() };
}

function formatClockRange(startLabel: string, endLabel: string): string {
  const start = splitTimeLabel(startLabel);
  const end = splitTimeLabel(endLabel);
  // A non-breaking space keeps the clock and its am/pm marker on one line.
  if (start.period && start.period === end.period) {
    return `${start.clock}–${end.clock}\u00a0${end.period}`;
  }
  const startText = start.period
    ? `${start.clock}\u00a0${start.period}`
    : start.clock;
  const endText = end.period ? `${end.clock}\u00a0${end.period}` : end.clock;
  return `${startText}–${endText}`;
}

/**
 * Formats a start/end instant as a compact 12-hour range in the organisation
 * timezone, e.g. "5:00–6:00 pm" or "11:30 am–1:00 pm".
 */
export function formatCalendarTimeRange(
  startIso: string,
  endIso: string,
  timeZone: string,
): string {
  return formatClockRange(
    formatCalendarTime(startIso, timeZone),
    formatCalendarTime(endIso, timeZone),
  );
}

/** Formats a local "HH:mm" value as a 12-hour clock time, e.g. "8:00 am". */
export function formatCalendarTimeOfDay(value: string): string {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  if (!match) return value;
  const instant = new Date(
    Date.UTC(2000, 0, 1, Number(match[1]), Number(match[2])),
  );
  return new Intl.DateTimeFormat("en-AU", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(instant);
}

/** Formats an availability window in a local "HH:mm" form, e.g. "8:00 am–8:00 pm". */
export function formatCalendarTimeWindow(start: string, end: string): string {
  return formatClockRange(
    formatCalendarTimeOfDay(start),
    formatCalendarTimeOfDay(end),
  );
}

export function dateAndTimeToInstant(
  date: string,
  time: string,
  timeZone: string,
): { ok: true; iso: string } | { ok: false; message: string } {
  if (!parseCalendarDate(date)) {
    return { ok: false, message: "Choose a valid date." };
  }
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return { ok: false, message: "Choose a valid time." };
  }
  const resolution = localStartToInstant(`${date}T${time}`, timeZone);
  if (!resolution.ok) {
    return {
      ok: false,
      message:
        resolution.reason === "nonexistent"
          ? "That local time does not occur because of daylight saving. Choose another time."
          : "Choose a valid date and time.",
    };
  }
  return { ok: true, iso: resolution.iso };
}
