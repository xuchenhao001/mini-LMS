import { Ban, CalendarClock, CircleCheck } from "lucide-react";

import { CONSULTATION_STATUS_LABELS } from "@/lib/consultations/presentation";
import type { ConsultationStatus } from "@/lib/consultations/types";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<
  ConsultationStatus,
  { className: string; icon: typeof CalendarClock }
> = {
  scheduled: {
    className: "bg-brand-sky-soft text-brand-navy ring-brand-blue/20",
    icon: CalendarClock,
  },
  completed: {
    className: "bg-brand-lime/70 text-brand-navy ring-brand-navy/10",
    icon: CircleCheck,
  },
  cancelled: {
    className: "bg-brand-sand text-status-cancelled ring-status-cancelled-ring/60",
    icon: Ban,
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
      {CONSULTATION_STATUS_LABELS[status]}
    </span>
  );
}
