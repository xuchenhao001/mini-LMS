import type { Metadata } from "next";
import {
  Ban,
  CalendarClock,
  CircleCheck,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { StatusBadge } from "@/components/consultations/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth/session";
import { countByStatus } from "@/lib/consultations/sort";
import type { Consultation } from "@/lib/consultations/types";

export const metadata: Metadata = {
  title: "All consultations",
  description: "Read-only admin view of every consultation across the system.",
};

export default async function AdminPage() {
  const { supabase } = await requireAdmin();

  // RLS policy "Admins can read all consultations" returns every row for an
  // admin. Students never reach this query because requireAdmin redirects them.
  const { data, error } = await supabase
    .from("consultations")
    .select("*")
    .order("scheduled_at", { ascending: true });

  if (error) {
    console.error("Admin consultations query failed:", error.message);
    throw new Error("Could not load all consultations.");
  }

  const consultations: Consultation[] = data ?? [];
  const counts = countByStatus(consultations);

  const summary = [
    {
      label: "All consultations",
      value: counts.total,
      icon: Users,
      tile: "bg-brand-sky-soft text-brand-blue-ink",
    },
    {
      label: "Scheduled",
      value: counts.scheduled,
      icon: CalendarClock,
      tile: "bg-brand-sky-soft text-brand-blue-ink",
    },
    {
      label: "Completed",
      value: counts.completed,
      icon: CircleCheck,
      tile: "bg-brand-lime text-brand-navy",
    },
    {
      label: "Cancelled",
      value: counts.cancelled,
      icon: Ban,
      tile: "bg-brand-sand text-[#7a4a43]",
    },
  ];

  return (
    <div className="space-y-8">
      <header className="enter-rise flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
            <ShieldCheck
              className="size-3.5 text-brand-blue-ink"
              aria-hidden="true"
            />
            Admin view
          </p>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            All consultations
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
            Every student booking across the system, in one read-only list.
            Admins can review consultations here but cannot edit, reschedule or
            cancel them.
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-brand-navy px-4 py-2 text-sm font-bold text-brand-cream sm:self-auto">
          <LockKeyhole className="size-4 text-brand-lime" aria-hidden="true" />
          Read-only access
        </span>
      </header>

      <section
        aria-label="Consultation summary"
        className="grid grid-cols-2 gap-3.5 lg:grid-cols-4"
      >
        {summary.map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.label}
              className="rounded-[1.6rem] border border-brand-line/80 bg-white p-4 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] sm:p-5"
            >
              <span
                className={`flex size-11 items-center justify-center rounded-2xl ${item.tile}`}
              >
                <Icon className="size-5" strokeWidth={2.2} aria-hidden="true" />
              </span>
              <p className="mt-4 text-[1.9rem] leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                {item.value}
              </p>
              <p className="mt-1.5 text-sm font-semibold text-brand-muted">
                {item.label}
              </p>
            </div>
          );
        })}
      </section>

      <section
        aria-labelledby="admin-register-heading"
        className="overflow-hidden rounded-[1.9rem] border border-brand-line/85 bg-white shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)]"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-brand-line/70 px-5 py-5 sm:px-6">
          <div>
            <h2
              id="admin-register-heading"
              className="text-xl font-extrabold tracking-[-0.025em] text-brand-navy sm:text-2xl"
            >
              Consultation register
            </h2>
            <p className="mt-1 text-sm text-brand-muted">
              Ordered by scheduled time, earliest first.
            </p>
          </div>
          <span className="rounded-full bg-brand-sand px-3 py-1 text-xs font-bold text-brand-navy">
            {consultations.length}{" "}
            {consultations.length === 1 ? "consultation" : "consultations"}
          </span>
        </div>

        {consultations.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
              <CalendarClock className="size-7" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              No consultations in the system yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              When students book consultations, every one of them will appear
              in this register.
            </p>
          </div>
        ) : (
          <Table className="min-w-[780px]">
            <TableHeader>
              <TableRow className="border-brand-line/80 bg-brand-sand/45 hover:bg-brand-sand/45">
                <TableHead className="h-11 px-5 text-xs font-bold text-brand-navy sm:px-6">
                  Student
                </TableHead>
                <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                  Reason
                </TableHead>
                <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                  Scheduled for
                </TableHead>
                <TableHead className="h-11 px-5 text-xs font-bold text-brand-navy sm:px-6">
                  Status
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {consultations.map((consultation) => (
                <TableRow
                  key={consultation.id}
                  className="border-brand-line/65 hover:bg-brand-cream/60"
                >
                  <TableCell className="px-5 py-4 align-top whitespace-normal sm:px-6">
                    <p className="text-sm font-bold text-brand-navy">
                      {consultation.first_name} {consultation.last_name}
                    </p>
                    <p
                      className="mt-1 font-mono text-[0.7rem] text-brand-muted"
                      title={consultation.student_id}
                    >
                      ID {consultation.student_id.slice(0, 8)}…
                    </p>
                  </TableCell>
                  <TableCell className="max-w-[26rem] min-w-[15rem] px-4 py-4 align-top text-sm leading-relaxed whitespace-normal text-brand-muted">
                    {consultation.reason}
                  </TableCell>
                  <TableCell className="px-4 py-4 align-top whitespace-normal">
                    <LocalDateTime
                      iso={consultation.scheduled_at}
                      className="block min-w-[11.5rem] text-sm leading-relaxed font-semibold text-brand-navy"
                    />
                  </TableCell>
                  <TableCell className="px-5 py-4 align-top whitespace-normal sm:px-6">
                    <StatusBadge status={consultation.status} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
