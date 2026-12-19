import { Ban, CalendarClock, CircleCheck, CircleSlash } from "lucide-react";

import type { ConsultationStatus } from "@/lib/consultations/types";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<
  ConsultationStatus,
  {
    label: string;
    className: string;
    icon: typeof CalendarClock;
    dotClassName: string;
  }
> = {
  scheduled: {
    label: "Scheduled",
    className: "bg-brand-sky-soft text-brand-navy ring-brand-blue/20",
    icon: CalendarClock,
    dotClassName: "bg-brand-blue",
  },
  completed: {
    label: "Completed",
    className: "bg-brand-lime/70 text-brand-navy ring-brand-navy/10",
    icon: CircleCheck,
    dotClassName: "bg-brand-navy",
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-brand-sand text-status-cancelled ring-status-cancelled-ring/60",
    icon: Ban,
    dotClassName: "bg-status-cancelled",
  },
  no_show: {
    label: "No show",
    className: "bg-brand-sand text-brand-navy ring-brand-navy/15",
    icon: CircleSlash,
    dotClassName: "bg-brand-muted",
  },
};

/**
 * Full status pill for cards, tables and dialogs, or a compact dot + label for
 * dense calendar tiles where a pill cannot fit its column.
 */
export function StatusBadge({
  status,
  className,
  variant = "default",
}: {
  status: ConsultationStatus;
  className?: string;
  variant?: "default" | "compact";
}) {
  const style = STATUS_STYLES[status];

  if (variant === "compact") {
    return (
      <span
        data-status={status}
        data-variant="compact"
        className={cn(
          "inline-flex items-center gap-1.5 text-xs leading-none font-bold whitespace-nowrap text-brand-navy",
          className,
        )}
      >
        <span
          aria-hidden="true"
          className={cn("size-1.5 shrink-0 rounded-full", style.dotClassName)}
        />
        {style.label}
      </span>
    );
  }

  const Icon = style.icon;

  return (
    <span
      data-status={status}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs leading-none font-bold whitespace-nowrap ring-1 ring-inset",
        style.className,
        className,
      )}
    >
      <Icon className="size-3.5" strokeWidth={2.3} aria-hidden="true" />
      {style.label}
    </span>
  );
}
