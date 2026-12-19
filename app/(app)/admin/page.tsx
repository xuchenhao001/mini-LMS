import type { Metadata } from "next";
import Link from "next/link";
import {
  Ban,
  CalendarClock,
  CircleCheck,
  CircleSlash,
  LockKeyhole,
  ShieldCheck,
  Users,
} from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { PaginationNav } from "@/components/consultations/pagination-nav";
import { StatusBadge } from "@/components/consultations/status-badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import {
  DEFAULT_PAGE_SIZE,
  pageToOffset,
  parsePageParam,
  totalPages,
} from "@/lib/consultations/pagination";
import type { Consultation } from "@/lib/consultations/types";
import { listTutors } from "@/lib/operations/server";

export const metadata: Metadata = {
  title: "All consultations",
  description:
    "Read-only register of every consultation across the system.",
};

type AdminPageProps = {
  searchParams: Promise<{ page?: string | string[] }>;
};

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const { supabase } = await requirePermission(PERMISSIONS.consultationReadAll);
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const offset = pageToOffset(page);
  const tutors = await listTutors(supabase);
  const tutorById = new Map(tutors.map((tutor) => [tutor.id, tutor]));

  // RLS policy "Admins can read all consultations" returns every row for a
  // caller with consultation.read.all; requirePermission redirects others.
  // Counts are read first from one SQL aggregate: they drive the summary cards
  // and let out-of-range/empty pages skip the row query entirely (PostgREST
  // rejects an offset at or past the end of the result set with 416).
  const { data: counts, error: countsError } = await supabase
    .rpc("consultation_status_counts")
    .single();

  if (countsError) {
    console.error("Admin consultation counts query failed:", countsError.message);
    throw new Error("Could not load all consultations.");
  }

  const total = counts.total;
  const pages = totalPages(total, DEFAULT_PAGE_SIZE);
  const isOutOfRange = total > 0 && page > pages;
  const lastPageHref = pages > 1 ? `/admin?page=${pages}` : "/admin";

  let consultations: Consultation[] = [];

  if (total > 0 && !isOutOfRange) {
    const { data, error } = await supabase
      .from("consultations")
      .select("*")
      .order("scheduled_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + DEFAULT_PAGE_SIZE - 1);

    if (error && error.code !== "PGRST103") {
      console.error("Admin consultations query failed:", error.message);
      throw new Error("Could not load all consultations.");
    }

    consultations = data ?? [];
  }

  const summary = [
    {
      label: "All consultations",
      value: total,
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
      tile: "bg-brand-sand text-status-cancelled",
    },
    {
      label: "No show",
      value: counts.no_show,
      icon: CircleSlash,
      tile: "bg-brand-sand text-brand-navy",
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
            Admin register
          </p>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            All consultations
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
            Every student booking across the system, with its assigned tutor.
            Staff changes go through the team schedule, cover queue and audited
            workflows rather than direct edits here.
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-brand-navy px-4 py-2 text-sm font-bold text-brand-cream sm:self-auto">
          <LockKeyhole className="size-4 text-brand-lime" aria-hidden="true" />
          Read-only access
        </span>
      </header>

      <section
        aria-label="Consultation summary"
        className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 xl:grid-cols-5"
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
            {total} {total === 1 ? "consultation" : "consultations"}
          </span>
        </div>

        {total === 0 ? (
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
        ) : isOutOfRange ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              No consultations on this page
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              There are {total} {total === 1 ? "consultation" : "consultations"}{" "}
              across {pages} {pages === 1 ? "page" : "pages"}.
            </p>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="mt-5 h-11 border-brand-navy/15 bg-white"
            >
              <Link href={lastPageHref}>
                {pages > 1 ? `Go to page ${pages}` : "Back to the register"}
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <div>
              <Table label="Consultation register" className="min-w-[920px]">
                <TableHeader>
                  <TableRow className="border-brand-line/80 bg-brand-sand/45 hover:bg-brand-sand/45">
                    <TableHead className="h-11 px-5 text-xs font-bold text-brand-navy sm:px-6">
                      Student
                    </TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                      Tutor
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
                          className="mt-1 font-mono text-xs text-brand-muted"
                          title={consultation.student_id}
                        >
                          ID {consultation.student_id.slice(0, 8)}…
                        </p>
                      </TableCell>
                      <TableCell className="px-4 py-4 align-top text-sm leading-relaxed whitespace-normal text-brand-navy">
                        {consultation.assigned_tutor_id
                          ? (tutorById.get(consultation.assigned_tutor_id)?.display_name ?? "Tutor")
                          : "Unassigned"}
                      </TableCell>
                      <TableCell className="max-w-[26rem] min-w-[15rem] px-4 py-4 align-top text-sm leading-relaxed whitespace-normal text-brand-muted">
                        {consultation.reason}
                      </TableCell>
                      <TableCell className="px-4 py-4 align-top whitespace-normal">
                        <LocalDateTime
                          iso={consultation.scheduled_at}
                          timeZone={consultation.time_zone}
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
            </div>
            <div className="border-t border-brand-line/70 px-5 py-4 sm:px-6">
              <PaginationNav
                page={page}
                totalPages={pages}
                total={total}
                pageSize={DEFAULT_PAGE_SIZE}
                basePath="/admin"
                itemLabel="consultation"
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
