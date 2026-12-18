import {
  formatDayNumber,
  formatMonthShort,
} from "@/lib/consultations/format";
import { formatZonedDateTime } from "@/lib/scheduling/zoned";
import { cn } from "@/lib/utils";

export const DISPLAY_LOCALE = "en-AU";

/**
 * Renders a consultation time deterministically in the booking/organisation
 * timezone (never the SSR runtime's timezone), so server and client markup
 * match without a post-hydration swap or UTC fallback flash.
 */
export function LocalDateTime({
  iso,
  timeZone,
  className,
}: {
  iso: string;
  timeZone: string;
  className?: string;
}) {
  return (
    <time dateTime={iso} className={className}>
      {formatZonedDateTime(iso, timeZone, DISPLAY_LOCALE)}
    </time>
  );
}

export function LocalDateBadge({
  iso,
  timeZone,
  className,
}: {
  iso: string;
  timeZone: string;
  className?: string;
}) {
  const day = formatDayNumber(iso, DISPLAY_LOCALE, timeZone);
  const month = formatMonthShort(iso, DISPLAY_LOCALE, timeZone);

  return (
    <time
      dateTime={iso}
      className={cn(
        "flex size-[4.5rem] shrink-0 flex-col items-center justify-center rounded-2xl",
        className,
      )}
    >
      <span className="text-[1.7rem] leading-none font-extrabold tracking-[-0.045em]">
        {day}
      </span>
      <span className="mt-1 text-[0.68rem] leading-none font-bold tracking-[0.12em] uppercase">
        {month}
      </span>
    </time>
  );
}
