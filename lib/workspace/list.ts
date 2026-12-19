import { addCalendarDays, parseCalendarDate } from "@/lib/scheduling/calendar";
import { localStartToInstant } from "@/lib/scheduling/zoned";

export type SearchParamValue = string | string[] | undefined;

/** First value of a repeated query parameter, or undefined. */
export function firstParam(value: SearchParamValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Trims a free-text query and caps it to the same limit enforced by the RPC. */
export function parseQueryParam(
  value: SearchParamValue,
  maxLength = 120,
): string | undefined {
  const raw = firstParam(value);
  if (!raw) return undefined;
  const trimmed = raw.trim().slice(0, maxLength);
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseEnumParam<T extends string>(
  value: SearchParamValue,
  allowed: readonly T[],
  fallback: T,
): T {
  const raw = firstParam(value);
  return raw && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
}

/**
 * Builds a workspace URL from an ordered parameter map, omitting empty values,
 * null/undefined, and page 1 so canonical URLs stay short.
 */
export function buildHref(
  basePath: string,
  params: Record<string, string | number | boolean | null | undefined>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === null || value === undefined) continue;
    if (key === "page" && Number(value) <= 1) continue;
    const text = String(value);
    if (text.length === 0) continue;
    search.set(key, text);
  }
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}

export type DateWindow = {
  fromDate?: string;
  toDate?: string;
  /** Inclusive start instant in UTC. */
  fromIso?: string;
  /** Exclusive end instant in UTC. */
  toIso?: string;
};

/**
 * Resolves optional inclusive calendar-date inputs (YYYY-MM-DD) in the
 * organisation timezone into UTC instants. The end date is converted to the
 * following local midnight so a "to" date includes the whole local day.
 */
export function resolveDateWindow(input: {
  from?: string;
  to?: string;
  timeZone: string;
}): DateWindow {
  let fromDate = parseCalendarDate(input.from) ?? undefined;
  let toDate = parseCalendarDate(input.to) ?? undefined;

  if (fromDate && toDate && toDate < fromDate) {
    [fromDate, toDate] = [toDate, fromDate];
  }

  const from = fromDate
    ? localStartToInstant(`${fromDate}T00:00`, input.timeZone)
    : null;
  const to = toDate
    ? localStartToInstant(
        `${addCalendarDays(toDate, 1)}T00:00`,
        input.timeZone,
      )
    : null;

  return {
    fromDate,
    toDate,
    fromIso: from?.ok ? from.iso : undefined,
    toIso: to?.ok ? to.iso : undefined,
  };
}

export type ConsultationRangePreset =
  | "today"
  | "next7"
  | "last7"
  | "last30"
  | "custom"
  | "all";

export const CONSULTATION_RANGE_PRESETS: ReadonlyArray<{
  value: ConsultationRangePreset;
  label: string;
}> = [
  { value: "today", label: "Today" },
  { value: "next7", label: "Next 7 days" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "custom", label: "Custom" },
  { value: "all", label: "All time" },
];

export type ResolvedConsultationRange = {
  preset: ConsultationRangePreset;
  fromDate: string;
  /** Inclusive local end date. */
  toDate: string;
  /** Exclusive local end date used for the instant boundary. */
  endDateExclusive: string;
  fromIso?: string;
  toIso?: string;
};

/**
 * Turns the admin consultation register's date preset (or custom inclusive
 * dates) into local dates and UTC boundaries. Invalid custom ranges fall back
 * to Today so a malformed URL never produces an empty or unbounded query.
 */
export function resolveConsultationRange(input: {
  preset: ConsultationRangePreset;
  from?: string;
  to?: string;
  today: string;
  timeZone: string;
}): ResolvedConsultationRange {
  const { today, timeZone } = input;
  let preset = input.preset;
  let fromDate = today;
  let toDate = today;

  if (preset === "next7") {
    toDate = addCalendarDays(today, 6);
  } else if (preset === "last7") {
    fromDate = addCalendarDays(today, -6);
  } else if (preset === "last30") {
    fromDate = addCalendarDays(today, -29);
  } else if (preset === "custom") {
    const customFrom = parseCalendarDate(input.from);
    const customTo = parseCalendarDate(input.to);
    if (customFrom && customTo) {
      fromDate = customFrom <= customTo ? customFrom : customTo;
      toDate = customFrom <= customTo ? customTo : customFrom;
    } else {
      preset = "today";
      fromDate = today;
      toDate = today;
    }
  }

  const endDateExclusive = addCalendarDays(toDate, 1);
  if (preset === "all") {
    return {
      preset,
      fromDate,
      toDate,
      endDateExclusive,
      fromIso: undefined,
      toIso: undefined,
    };
  }

  const from = localStartToInstant(`${fromDate}T00:00`, timeZone);
  const to = localStartToInstant(`${endDateExclusive}T00:00`, timeZone);
  if (!from.ok || !to.ok) {
    throw new Error(`Invalid organisation time zone: ${timeZone}`);
  }

  return {
    preset,
    fromDate,
    toDate,
    endDateExclusive,
    fromIso: from.iso,
    toIso: to.iso,
  };
}

export function excerpt(text: string | null | undefined, maxLength = 160): string {
  if (!text) return "";
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLength) return compact;
  return `${compact.slice(0, maxLength - 1).trimEnd()}…`;
}

/** Human-readable label for the active consultation register range. */
export function consultationRangeLabel(
  range: Pick<ResolvedConsultationRange, "preset" | "fromDate" | "toDate">,
): string {
  const preset = CONSULTATION_RANGE_PRESETS.find(
    (option) => option.value === range.preset,
  );
  if (range.preset === "custom") {
    return `${formatDayMonth(range.fromDate)} – ${formatDayMonth(range.toDate)}`;
  }
  return preset?.label ?? "Today";
}

function formatDayMonth(date: string): string {
  return new Intl.DateTimeFormat("en-AU", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}
