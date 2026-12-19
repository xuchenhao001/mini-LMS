import { Ban, CalendarClock, CircleCheck, CircleSlash } from "lucide-react";

import type { ConsultationStatus } from "@/lib/consultations/types";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<
  ConsultationStatus,
  { label: string; className: string; icon: typeof CalendarClock }
> = {
  scheduled: {
    label: "Scheduled",
    className: "bg-brand-sky-soft text-brand-navy ring-brand-blue/20",
    icon: CalendarClock,
  },
  completed: {
    label: "Completed",
    className: "bg-brand-lime/70 text-brand-navy ring-brand-navy/10",
    icon: CircleCheck,
  },
  cancelled: {
    label: "Cancelled",
    className: "bg-brand-sand text-status-cancelled ring-status-cancelled-ring/60",
    icon: Ban,
  },
  no_show: {
    label: "No show",
    className: "bg-brand-sand text-brand-navy ring-brand-navy/15",
    icon: CircleSlash,
  },
};

export function StatusBadge({
  status,
  className,
}: {
  status: ConsultationStatus;
  className?: string;
}) {
  const style = STATUS_STYLES[status];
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
