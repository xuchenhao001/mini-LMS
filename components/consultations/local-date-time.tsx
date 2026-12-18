"use client";

import { useSyncExternalStore } from "react";

import {
  formatDateTime,
  formatDayNumber,
  formatMonthShort,
} from "@/lib/consultations/format";
import { cn } from "@/lib/utils";

const subscribe = () => () => {};
const FALLBACK_LOCALE = "en-US";
const FALLBACK_TIME_ZONE = "UTC";

/**
 * False during SSR and the hydration render, true once running on the client.
 * Date text renders a deterministic en-US/UTC value first, explicitly labelled
 * "UTC" (so the hydrated client output agrees with the server and no-JS users
 * never see an unlabelled time in the wrong zone), and then switches to the
 * viewer's local locale and timezone without a hydration mismatch.
 */
function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

export function LocalDateTime({
  iso,
  className,
}: {
  iso: string;
  className?: string;
}) {
  const hydrated = useHydrated();
  const text = hydrated
    ? formatDateTime(iso)
    : formatDateTime(iso, FALLBACK_LOCALE, FALLBACK_TIME_ZONE);

  return (
    <time dateTime={iso} className={className}>
      {text}
      {hydrated ? null : (
        <span className="ml-1 text-[0.72em] font-bold tracking-[0.08em] text-brand-muted uppercase">
          UTC
        </span>
      )}
    </time>
  );
}

export function LocalDateBadge({
  iso,
  className,
}: {
  iso: string;
  className?: string;
}) {
  const hydrated = useHydrated();
  const day = hydrated
    ? formatDayNumber(iso)
    : formatDayNumber(iso, FALLBACK_LOCALE, FALLBACK_TIME_ZONE);
  const month = hydrated
    ? formatMonthShort(iso)
    : formatMonthShort(iso, FALLBACK_LOCALE, FALLBACK_TIME_ZONE);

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
      {hydrated ? null : (
        <span className="mt-1 text-[0.5rem] leading-none font-bold tracking-[0.1em] uppercase opacity-70">
          UTC
        </span>
      )}
    </time>
  );
}
