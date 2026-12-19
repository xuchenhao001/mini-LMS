import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, Plus } from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { PaginationNav } from "@/components/consultations/pagination-nav";
import { AdminLeavePendingList } from "@/components/schedule/admin-leave-pending-list";
import { RecordLeaveSheet } from "@/components/schedule/record-leave-sheet";
import { Button } from "@/components/ui/button";
import { fieldControlClass } from "@/components/ui/form-field";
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
import { parsePageParam, totalPages } from "@/lib/consultations/pagination";
import {
  LEAVE_KIND_LABELS,
  LEAVE_STATUS_LABELS,
  LEAVE_STATUS_STYLES,
} from "@/lib/operations/labels";
import { listLeaveRequests, listTutors } from "@/lib/operations/server";
import type {
  LeaveKind,
  LeaveRequestRow,
  LeaveStatus,
  LeaveTab,
} from "@/lib/operations/types";
import { uuidSchema } from "@/lib/operations/validation";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { todayInPolicy } from "@/lib/scheduling/slots";
import {
  buildHref,
  firstParam,
  parseEnumParam,
  resolveDateWindow,
} from "@/lib/workspace/list";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Leave requests",
  description: "Review tutor leave and record approved time off.",
};

const PAGE_SIZE = 25;
const TABS: readonly LeaveTab[] = ["pending", "upcoming", "history"];
const TAB_LABELS: Record<LeaveTab, string> = {
  pending: "Pending",
  upcoming: "Upcoming",
  history: "History",
};
const LEAVE_KINDS: readonly LeaveKind[] = ["planned", "sick", "other"];
const LEAVE_STATUSES: readonly LeaveStatus[] = [
  "requested",
  "approved",
  "declined",
  "cancelled",
];

type LeavePageProps = {
  searchParams: Promise<{
    tab?: string | string[];
    tutor?: string | string[];
    status?: string | string[];
    kind?: string | string[];
    from?: string | string[];
    to?: string | string[];
    page?: string | string[];
    record?: string | string[];
  }>;
};

export default async function AdminLeavePage({ searchParams }: LeavePageProps) {
  const { supabase } = await requirePermission(PERMISSIONS.leaveReview);
  const params = await searchParams;
  const policy = await getSchedulingPolicy(supabase, "admin/leave");
  const today = todayInPolicy(policy);

  const tab = parseEnumParam(params.tab, TABS, "pending");
  const rawTutor = firstParam(params.tutor);
  const tutorId =
    rawTutor && uuidSchema.safeParse(rawTutor).success ? rawTutor : undefined;
  const rawKind = firstParam(params.kind);
  const kind =
    rawKind && (LEAVE_KINDS as readonly string[]).includes(rawKind)
      ? (rawKind as LeaveKind)
      : undefined;
  const rawStatus = firstParam(params.status);
  const status =
    rawStatus && (LEAVE_STATUSES as readonly string[]).includes(rawStatus)
      ? (rawStatus as LeaveStatus)
      : undefined;
  const dateWindow = resolveDateWindow({
    from: firstParam(params.from),
    to: firstParam(params.to),
    timeZone: policy.timeZone,
  });
  const page = parsePageParam(params.page);
  const recordOpen = firstParam(params.record) === "1";
  const offset = (page - 1) * PAGE_SIZE;

  const [data, tutors] = await Promise.all([
    listLeaveRequests(supabase, {
      tab,
      tutorId,
      status: tab === "history" ? status : undefined,
      kind,
      fromIso: dateWindow.fromIso,
      toIso: dateWindow.toIso,
      limit: PAGE_SIZE,
      offset,
    }),
    listTutors(supabase),
  ]);

  const pages = totalPages(data.total, PAGE_SIZE);
  const isOutOfRange = data.total > 0 && page > pages;
  const filtersActive = Boolean(
    tutorId || kind || (tab === "history" && status) || dateWindow.fromDate || dateWindow.toDate,
  );

  type HrefOverrides = Partial<{
    tab: LeaveTab;
    tutor: string;
    status: LeaveStatus;
    kind: LeaveKind;
    from: string;
    to: string;
    page: number;
    record: string;
  }>;

  const hrefFor = (overrides: HrefOverrides = {}) => {
    const nextTab = overrides.tab ?? tab;
    const next = {
      tab: nextTab,
      tutor: "tutor" in overrides ? overrides.tutor : tutorId,
      status:
        nextTab === "history"
          ? "status" in overrides
            ? overrides.status
            : status
          : undefined,
      kind: "kind" in overrides ? overrides.kind : kind,
      from: "from" in overrides ? overrides.from : dateWindow.fromDate,
      to: "to" in overrides ? overrides.to : dateWindow.toDate,
      page: overrides.page ?? page,
      record: "record" in overrides ? overrides.record : recordOpen ? "1" : undefined,
    };
    return buildHref("/admin/leave", next);
  };

  const tabs: Array<{ tab: LeaveTab; count: number }> = [
    { tab: "pending", count: data.counts.pending },
    { tab: "upcoming", count: data.counts.upcoming },
    { tab: "history", count: data.counts.history },
  ];

  return (
    <div className="space-y-7">
      <header className="enter-rise flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
            Operations
          </p>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            Leave requests
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
            Review requests in the order they affect sessions. Approving leave
            opens cover requests for affected future consultations; recording
            leave marks it approved immediately.
          </p>
        </div>
        <Button asChild size="lg" className="h-11 shrink-0 px-5">
          <Link href={hrefFor({ record: "1" })} scroll={false}>
            <Plus className="size-4" aria-hidden="true" />
            Record leave
          </Link>
        </Button>
      </header>

      <section aria-label="Leave filters" className="space-y-3">
        <nav aria-label="Leave views" className="flex flex-wrap gap-2">
          {tabs.map((item) => {
            const active = item.tab === tab;
            return (
              <Link
                key={item.tab}
                href={hrefFor({ tab: item.tab, page: 1 })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "touch-target inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
                  active
                    ? "bg-brand-navy text-white"
                    : "bg-white text-brand-muted ring-1 ring-brand-line hover:text-brand-navy",
                )}
              >
                {TAB_LABELS[item.tab]}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-xs leading-none font-extrabold",
                    active
                      ? "bg-white/15 text-white"
                      : "bg-brand-sand text-brand-navy",
                  )}
                >
                  {item.count}
                </span>
              </Link>
            );
          })}
        </nav>

        <form
          method="get"
          action="/admin/leave"
          className="flex flex-wrap items-end gap-3 rounded-[1.5rem] border border-brand-line/80 bg-white/80 p-4"
        >
          <input type="hidden" name="tab" value={tab} />
          <label className="block w-full min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy sm:w-auto">
            Tutor
            <select
              name="tutor"
              defaultValue={tutorId ?? ""}
              className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-auto")}
            >
              <option value="">All tutors</option>
              {tutors.map((tutor) => (
                <option key={tutor.id} value={tutor.id}>
                  {tutor.display_name}
                  {tutor.is_active ? "" : " (inactive)"}
                </option>
              ))}
            </select>
          </label>
          <label className="block w-full min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy sm:w-auto">
            Type
            <select
              name="kind"
              defaultValue={kind ?? ""}
              className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-auto")}
            >
              <option value="">All types</option>
              {LEAVE_KINDS.map((value) => (
                <option key={value} value={value}>
                  {LEAVE_KIND_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          {tab === "history" ? (
            <label className="block w-full min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy sm:w-auto">
              Status
              <select
                name="status"
                defaultValue={status ?? ""}
                className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-auto")}
              >
                <option value="">All statuses</option>
                {LEAVE_STATUSES.filter((value) => value !== "requested").map((value) => (
                  <option key={value} value={value}>
                    {LEAVE_STATUS_LABELS[value]}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <label className="block min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy">
            Leave starts from
            <input
              type="date"
              name="from"
              defaultValue={dateWindow.fromDate ?? ""}
              className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-[10.5rem]")}
            />
          </label>
          <label className="block min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy">
            Leave starts to
            <input
              type="date"
              name="to"
              defaultValue={dateWindow.toDate ?? ""}
              className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-[10.5rem]")}
            />
          </label>
          <Button
            type="submit"
            variant="outline"
            size="sm"
            className="h-11 border-brand-navy/15 bg-white px-5"
          >
            Apply
          </Button>
          {filtersActive ? (
            <Link
              href={buildHref("/admin/leave", { tab })}
              className="touch-target inline-flex h-11 items-center px-2 text-xs font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 hover:decoration-brand-blue-ink"
            >
              Reset filters
            </Link>
          ) : null}
        </form>
      </section>

      <section
        aria-labelledby="leave-list-heading"
        className="space-y-3"
      >
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2
              id="leave-list-heading"
              className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy sm:text-xl"
            >
              {tab === "pending"
                ? "Pending requests"
                : tab === "upcoming"
                  ? "Upcoming approved leave"
                  : "Leave history"}
            </h2>
            <p className="mt-0.5 text-sm text-brand-muted">
              {tab === "pending"
                ? "Sorted with already-started and soonest leave first."
                : tab === "upcoming"
                  ? "Approved leave that has not ended yet, soonest first."
                  : "Reviewed and ended leave, most recently reviewed first."}
            </p>
          </div>
          <span className="rounded-full bg-brand-sand px-3 py-1 text-xs font-bold text-brand-navy">
            {data.total} {data.total === 1 ? "request" : "requests"}
          </span>
        </div>

        {data.total === 0 ? (
          <div className="rounded-[1.6rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
              <CalendarClock className="size-5.5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              {filtersActive
                ? "No leave requests match these filters"
                : tab === "pending"
                  ? "No pending leave requests"
                  : tab === "upcoming"
                    ? "No upcoming approved leave"
                    : "No reviewed leave yet"}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              {filtersActive
                ? "Clear the filters to see all requests in this view."
                : tab === "pending"
                  ? "New tutor requests appear here for review."
                  : tab === "upcoming"
                    ? "Approved requests that have not finished yet will appear here."
                    : "Declined, cancelled and past approved leave will appear here."}
            </p>
            {filtersActive ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="mt-5 border-brand-navy/15 bg-white"
              >
                <Link href={buildHref("/admin/leave", { tab })}>Reset filters</Link>
              </Button>
            ) : null}
          </div>
        ) : isOutOfRange ? (
          <div className="rounded-[1.6rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              No leave requests on this page
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm text-brand-muted">
              There are {data.total} {data.total === 1 ? "request" : "requests"}{" "}
              across {pages} {pages === 1 ? "page" : "pages"}.
            </p>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="mt-5 h-11 border-brand-navy/15 bg-white"
            >
              <Link href={hrefFor({ page: pages })}>Go to page {pages}</Link>
            </Button>
          </div>
        ) : tab === "pending" ? (
          <AdminLeavePendingList items={data.items} timeZone={policy.timeZone} />
        ) : tab === "upcoming" ? (
          <div className="space-y-3">
            {data.items.map((leave) => (
              <article
                key={leave.id}
                className="rounded-[1.6rem] border border-brand-line/85 bg-white p-4 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold tracking-[-0.015em] text-brand-navy">
                        {leave.tutor_name}
                      </h3>
                      <span className="inline-flex rounded-full bg-brand-sand px-2.5 py-1 text-xs leading-none font-bold text-brand-navy">
                        {LEAVE_KIND_LABELS[leave.kind]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm break-all text-brand-muted">
                      {leave.tutor_email ?? "No email"}
                    </p>
                    <p className="mt-2.5 text-sm leading-relaxed text-brand-navy">
                      <LocalDateTime
                        iso={leave.starts_at}
                        timeZone={policy.timeZone}
                        className="font-bold"
                      />{" "}
                      <span aria-hidden="true">→</span>
                      <span className="sr-only">to</span>{" "}
                      <LocalDateTime
                        iso={leave.ends_at}
                        timeZone={policy.timeZone}
                        className="font-bold"
                      />
                    </p>
                    {leave.note ? (
                      <p className="mt-2 max-w-2xl text-sm leading-relaxed whitespace-pre-wrap text-brand-muted">
                        {leave.note}
                      </p>
                    ) : null}
                    {leave.decision_note ? (
                      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-brand-muted">
                        <span className="font-bold text-brand-navy">Reviewer note:</span>{" "}
                        {leave.decision_note}
                      </p>
                    ) : null}
                  </div>
                  <span className="inline-flex rounded-full bg-brand-sky-soft px-2.5 py-1 text-xs leading-none font-bold text-brand-navy ring-1 ring-brand-blue/20 ring-inset">
                    Approved
                  </span>
                </div>
                {leave.reviewed_by_email || leave.reviewed_at ? (
                  <p className="mt-3 border-t border-brand-line/70 pt-3 text-xs text-brand-muted">
                    Approved
                    {leave.reviewed_by_email
                      ? ` by ${leave.reviewed_by_email}`
                      : ""}
                    {leave.reviewed_at ? (
                      <>
                        {" "}·{" "}
                        <LocalDateTime
                          iso={leave.reviewed_at}
                          timeZone={policy.timeZone}
                        />
                      </>
                    ) : null}
                    . Any affected sessions are in the cover queue.
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        ) : (
          <>
            <div className="overflow-hidden rounded-[1.6rem] border border-brand-line/85 bg-white shadow-[0_20px_50px_-42px_rgba(12,49,102,0.3)]">
              <Table label="Leave history" className="min-w-[820px]">
                <TableHeader>
                  <TableRow className="border-brand-line/80 bg-brand-sand/45 hover:bg-brand-sand/45">
                    <TableHead className="h-11 px-5 text-xs font-bold text-brand-navy">
                      Tutor
                    </TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                      Leave
                    </TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                      Type
                    </TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                      Status
                    </TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                      Reviewed
                    </TableHead>
                    <TableHead className="h-11 px-5 text-xs font-bold text-brand-navy">
                      Note
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.items.map((leave) => (
                    <LeaveHistoryRow
                      key={leave.id}
                      leave={leave}
                      timeZone={policy.timeZone}
                    />
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="pt-1">
              <PaginationNav
                page={page}
                totalPages={pages}
                total={data.total}
                pageSize={PAGE_SIZE}
                itemLabel="leave request"
                hrefForPage={(target) => hrefFor({ page: target })}
              />
            </div>
          </>
        )}

        {(tab === "pending" || tab === "upcoming") &&
        data.total > PAGE_SIZE ? (
          <PaginationNav
            page={page}
            totalPages={pages}
            total={data.total}
            pageSize={PAGE_SIZE}
            itemLabel="leave request"
            hrefForPage={(target) => hrefFor({ page: target })}
          />
        ) : null}
      </section>

      <RecordLeaveSheet
        key={recordOpen ? "open" : "closed"}
        open={recordOpen}
        closeHref={hrefFor({ record: undefined })}
        policy={policy}
        tutors={tutors}
        today={today}
      />
    </div>
  );
}

function LeaveHistoryRow({
  leave,
  timeZone,
}: {
  leave: LeaveRequestRow;
  timeZone: string;
}) {
  return (
    <TableRow className="border-brand-line/65 hover:bg-brand-cream/50">
      <TableCell className="px-5 py-3.5 align-top whitespace-normal">
        <p className="text-sm font-bold text-brand-navy">{leave.tutor_name}</p>
        <p className="mt-0.5 text-xs break-all text-brand-muted">
          {leave.tutor_email ?? "No email"}
        </p>
      </TableCell>
      <TableCell className="px-4 py-3.5 align-top text-sm leading-relaxed whitespace-normal text-brand-navy">
        <LocalDateTime iso={leave.starts_at} timeZone={timeZone} />
        <span className="block text-xs text-brand-muted">
          to <LocalDateTime iso={leave.ends_at} timeZone={timeZone} />
        </span>
      </TableCell>
      <TableCell className="px-4 py-3.5 align-top text-sm whitespace-normal text-brand-navy">
        {LEAVE_KIND_LABELS[leave.kind]}
      </TableCell>
      <TableCell className="px-4 py-3.5 align-top whitespace-normal">
        <span
          className={cn(
            "inline-flex rounded-full px-2.5 py-1 text-xs leading-none font-bold ring-1 ring-inset",
            LEAVE_STATUS_STYLES[leave.status],
          )}
        >
          {LEAVE_STATUS_LABELS[leave.status]}
        </span>
      </TableCell>
      <TableCell className="px-4 py-3.5 align-top text-xs leading-relaxed whitespace-normal text-brand-muted">
        {leave.reviewed_at ? (
          <>
            <LocalDateTime iso={leave.reviewed_at} timeZone={timeZone} />
            {leave.reviewed_by_email ? (
              <span className="mt-0.5 block break-all">
                {leave.reviewed_by_email}
              </span>
            ) : null}
          </>
        ) : (
          "Not reviewed"
        )}
      </TableCell>
      <TableCell className="max-w-[22rem] px-5 py-3.5 align-top text-sm leading-relaxed whitespace-normal text-brand-muted">
        {leave.decision_note ? (
          <span className="text-brand-navy">{leave.decision_note}</span>
        ) : leave.note ? (
          leave.note
        ) : (
          "—"
        )}
      </TableCell>
    </TableRow>
  );
}
