import {
  Ban,
  CalendarClock,
  CircleCheck,
  CircleSlash,
  ListChecks,
  type LucideIcon,
} from "lucide-react";

import {
  CONSULTATION_SUMMARY_META,
  STUDENT_SUMMARY_ORDER,
  type ConsultationSummaryKey,
  type SummaryCounts,
} from "@/lib/consultations/summary";
import { cn } from "@/lib/utils";

const SUMMARY_ICONS: Record<ConsultationSummaryKey, LucideIcon> = {
  scheduled: CalendarClock,
  completed: CircleCheck,
  cancelled: Ban,
  no_show: CircleSlash,
  total: ListChecks,
};

const CARD_TONES: Record<ConsultationSummaryKey, string> = {
  scheduled: "bg-brand-sky-soft text-brand-blue-ink",
  completed: "bg-brand-lime text-brand-navy",
  cancelled: "bg-brand-sand text-status-cancelled",
  no_show: "bg-brand-sand text-brand-navy",
  total: "bg-brand-sand text-brand-navy",
};

const PREVIEW_TONES: Record<ConsultationSummaryKey, { tile: string; label: string }> = {
  scheduled: { tile: "bg-brand-navy text-white", label: "text-brand-cream/85" },
  completed: { tile: "bg-brand-lime/70 text-brand-navy", label: "text-brand-navy/80" },
  cancelled: { tile: "bg-white text-status-cancelled ring-1 ring-status-cancelled-ring/50", label: "text-status-cancelled" },
  no_show: { tile: "bg-brand-sand text-brand-navy", label: "text-brand-muted" },
  total: { tile: "bg-brand-cream text-brand-navy", label: "text-brand-muted" },
};

/**
 * Canonical consultation summary tiles. The student dashboard renders `cards`;
 * the landing page hero renders the same definitions and labels in a compact
 * `preview` variant so the public example cannot drift from the product.
 */
export function ConsultationSummaryTiles({
  counts,
  variant = "cards",
  totalLabel = CONSULTATION_SUMMARY_META.total.label,
  totalNote = CONSULTATION_SUMMARY_META.total.note,
  label,
}: {
  counts: SummaryCounts;
  variant?: "cards" | "preview";
  totalLabel?: string;
  totalNote?: string;
  label?: string;
}) {
  const items = STUDENT_SUMMARY_ORDER.map((key) => ({
    key,
    value: counts[key],
    label:
      key === "total"
        ? totalLabel
        : CONSULTATION_SUMMARY_META[key].label,
    note: key === "total" ? totalNote : CONSULTATION_SUMMARY_META[key].note,
  }));

  if (variant === "preview") {
    return (
      <div
        data-preview-summary
        className="grid grid-cols-3 gap-1.5 sm:grid-cols-5"
      >
        {items.map((item) => {
          const tone = PREVIEW_TONES[item.key];
          return (
            <span
              key={item.key}
              data-summary-key={item.key}
              data-summary-value={item.value}
              className={cn(
                "flex min-w-0 flex-col rounded-2xl px-2.5 py-2.5 text-left",
                tone.tile,
              )}
            >
              <span className="block text-lg leading-none font-extrabold tracking-[-0.04em]">
                {item.value}
              </span>
              <span
                data-summary-label
                className={cn(
                  "mt-1.5 block text-xs leading-snug font-semibold",
                  tone.label,
                )}
              >
                {item.label}
              </span>
            </span>
          );
        })}
      </div>
    );
  }

  return (
    <section
      aria-label={label ?? "Consultation summary"}
      className="grid grid-cols-2 gap-3.5 xl:grid-cols-5"
    >
      {items.map((item) => {
        const Icon = SUMMARY_ICONS[item.key];
        return (
          <div
            key={item.key}
            data-summary-key={item.key}
            data-summary-value={item.value}
            className="flex h-full flex-col rounded-[1.6rem] border border-brand-line/80 bg-white p-4.5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] sm:p-5"
          >
            <span
              className={cn(
                "flex size-11 shrink-0 items-center justify-center rounded-2xl",
                CARD_TONES[item.key],
              )}
            >
              <Icon className="size-5" strokeWidth={2.2} aria-hidden="true" />
            </span>
            <p className="mt-3.5 text-[1.85rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
              {item.value}
            </p>
            <p
              data-summary-label
              className="mt-1.5 text-sm leading-snug font-semibold text-brand-muted"
            >
              {item.label}
            </p>
            <p className="mt-2.5 text-xs leading-relaxed text-brand-muted">
              {item.note}
            </p>
          </div>
        );
      })}
    </section>
  );
}
