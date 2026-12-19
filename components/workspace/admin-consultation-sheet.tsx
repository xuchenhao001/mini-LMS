"use client";

import { useRouter } from "next/navigation";
import { LockKeyhole } from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { StatusBadge } from "@/components/consultations/status-badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import type { AdminConsultationRow } from "@/lib/operations/types";

/** Read-only detail sheet for the admin consultation register. */
export function AdminConsultationSheet({
  consultation,
  closeHref,
}: {
  consultation: AdminConsultationRow | null;
  closeHref: string;
}) {
  const router = useRouter();

  if (!consultation) return null;

  const close = () => router.replace(closeHref, { scroll: false });
  const studentName = `${consultation.first_name} ${consultation.last_name}`;

  return (
    <Sheet open onOpenChange={(open) => !open && close()}>
      <SheetContent
        showCloseButton
        className="w-full gap-0 border-brand-line bg-white p-0 sm:max-w-xl"
      >
        <div className="border-b border-brand-line/70 px-6 py-5 pr-14">
          <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
            Consultation record
          </p>
          <SheetTitle className="mt-1.5 text-xl leading-tight font-extrabold tracking-[-0.025em] text-brand-navy">
            {studentName}
          </SheetTitle>
          <SheetDescription className="mt-2 flex flex-wrap items-center gap-2 text-sm text-brand-muted">
            <StatusBadge status={consultation.status} />
            <span>
              with {consultation.tutor_name} · {consultation.duration_minutes} min
            </span>
          </SheetDescription>
        </div>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <section aria-labelledby="consultation-brief-heading">
            <h2
              id="consultation-brief-heading"
              className="text-base font-extrabold tracking-[-0.015em] text-brand-navy"
            >
              Brief
            </h2>
            {consultation.reason ? (
              <p className="mt-2 max-w-prose text-sm leading-relaxed whitespace-pre-wrap text-brand-navy">
                {consultation.reason}
              </p>
            ) : (
              <p className="mt-2 text-sm leading-relaxed text-brand-muted">
                No brief is available for this role. Briefs require the
                consultation brief read permission.
              </p>
            )}
          </section>

          <section
            aria-labelledby="consultation-details-heading"
            className="border-t border-brand-line/70 pt-5"
          >
            <h2
              id="consultation-details-heading"
              className="text-base font-extrabold tracking-[-0.015em] text-brand-navy"
            >
              Details
            </h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Student</dt>
                <dd className="mt-0.5 font-bold text-brand-navy">{studentName}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Tutor</dt>
                <dd className="mt-0.5 font-bold text-brand-navy">
                  {consultation.tutor_name}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Scheduled</dt>
                <dd className="mt-0.5 font-semibold text-brand-navy">
                  <LocalDateTime
                    iso={consultation.scheduled_at}
                    timeZone={consultation.time_zone}
                  />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Ends</dt>
                <dd className="mt-0.5 font-semibold text-brand-navy">
                  <LocalDateTime
                    iso={consultation.ends_at}
                    timeZone={consultation.time_zone}
                  />
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Time zone</dt>
                <dd className="mt-0.5 font-semibold text-brand-navy">
                  {consultation.time_zone}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold text-brand-muted">Booked</dt>
                <dd className="mt-0.5 font-semibold text-brand-navy">
                  <LocalDateTime
                    iso={consultation.created_at}
                    timeZone={consultation.time_zone}
                  />
                </dd>
              </div>
            </dl>

            <div className="mt-4 space-y-3 rounded-2xl bg-brand-cream/50 px-4 py-3">
              <div>
                <p className="text-xs font-semibold text-brand-muted">
                  Consultation ID
                </p>
                <p className="mt-0.5 font-mono text-xs break-all text-brand-navy">
                  {consultation.id}
                </p>
              </div>
              <div>
                <p className="text-xs font-semibold text-brand-muted">Student ID</p>
                <p className="mt-0.5 font-mono text-xs break-all text-brand-navy">
                  {consultation.student_id}
                </p>
              </div>
            </div>
          </section>

          <p className="flex items-start gap-2.5 rounded-2xl bg-brand-sand/45 px-4 py-3 text-xs leading-relaxed text-brand-muted">
            <LockKeyhole
              className="mt-0.5 size-3.5 shrink-0 text-brand-navy"
              aria-hidden="true"
            />
            Read-only register. Change assignments, outcomes and cover through
            the Team schedule, Cover queue and other audited workflows.
          </p>
        </div>

        <div className="flex justify-end border-t border-brand-line/70 bg-brand-cream/40 px-6 py-4">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="border-brand-navy/15 bg-white"
            onClick={close}
          >
            Close
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
