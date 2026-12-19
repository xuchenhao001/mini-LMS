import type { Metadata } from "next";
import Link from "next/link";
import { ScrollText, Search } from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { PaginationNav } from "@/components/consultations/pagination-nav";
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
import { getAuditEvents } from "@/lib/operations/server";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import {
  buildHref,
  firstParam,
  parseQueryParam,
  resolveDateWindow,
} from "@/lib/workspace/list";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "Audit log",
  description: "Append-only record of role, assignment, leave and outcome changes.",
};

const PAGE_SIZE = 50;

type AuditPageProps = {
  searchParams: Promise<{
    q?: string | string[];
    action?: string | string[];
    entity?: string | string[];
    from?: string | string[];
    to?: string | string[];
    page?: string | string[];
  }>;
};

export default async function AuditPage({ searchParams }: AuditPageProps) {
  const { supabase } = await requirePermission(PERMISSIONS.auditRead);
  const params = await searchParams;
  const policy = await getSchedulingPolicy(supabase, "admin/audit");

  const query = parseQueryParam(params.q);
  const rawAction = firstParam(params.action)?.trim().slice(0, 80);
  const action = rawAction || undefined;
  const rawEntity = firstParam(params.entity)?.trim().slice(0, 60);
  const entityType = rawEntity || undefined;
  const dateWindow = resolveDateWindow({
    from: firstParam(params.from),
    to: firstParam(params.to),
    timeZone: policy.timeZone,
  });
  const page = parsePageParam(params.page);
  const offset = (page - 1) * PAGE_SIZE;

  const data = await getAuditEvents(supabase, {
    limit: PAGE_SIZE,
    offset,
    query,
    action,
    entityType,
    fromIso: dateWindow.fromIso,
    toIso: dateWindow.toIso,
  });

  const pages = totalPages(data.total, PAGE_SIZE);
  const isOutOfRange = data.total > 0 && page > pages;
  const filtersActive = Boolean(
    query || action || entityType || dateWindow.fromDate || dateWindow.toDate,
  );
  const resetHref = buildHref("/admin/audit", {});
  const hrefForPage = (target: number) =>
    buildHref("/admin/audit", {
      q: query,
      action,
      entity: entityType,
      from: dateWindow.fromDate,
      to: dateWindow.toDate,
      page: target,
    });

  return (
    <div className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          Administration
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          Audit log
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          Append-only history of role changes, assignments, leave decisions,
          outcomes, notes and settings. Search or filter to trace a change.
        </p>
      </header>

      <form
        method="get"
        action="/admin/audit"
        role="search"
        className="flex flex-wrap items-end gap-3 rounded-[1.5rem] border border-brand-line/80 bg-white/80 p-4"
      >
        <label className="block min-w-[13rem] flex-1 text-xs font-semibold text-brand-navy">
          Search
          <span className="relative mt-1.5 block">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-brand-muted"
              aria-hidden="true"
            />
            <input
              key={query ?? "empty"}
              type="search"
              name="q"
              defaultValue={query ?? ""}
              maxLength={120}
              placeholder="Actor, action, entity or details"
              className={cn(fieldControlClass, "h-11 w-full pl-10 text-sm")}
            />
          </span>
        </label>
        <label className="block w-full min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy sm:w-auto">
          Action
          <select
            name="action"
            defaultValue={action ?? ""}
            className={cn(fieldControlClass, "h-11 w-full text-sm sm:max-w-[15rem]")}
          >
            <option value="">All actions</option>
            {action && !data.actions.includes(action) ? (
              <option value={action}>{action}</option>
            ) : null}
            {data.actions.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="block w-full min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy sm:w-auto">
          Entity
          <select
            name="entity"
            defaultValue={entityType ?? ""}
            className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-auto")}
          >
            <option value="">All entities</option>
            {entityType && !data.entity_types.includes(entityType) ? (
              <option value={entityType}>{entityType}</option>
            ) : null}
            {data.entity_types.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="block min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy">
          From
          <input
            type="date"
            name="from"
            defaultValue={dateWindow.fromDate ?? ""}
            className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-[10.5rem]")}
          />
        </label>
        <label className="block min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy">
          To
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
            href={resetHref}
            className="touch-target inline-flex h-11 items-center px-2 text-xs font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 hover:decoration-brand-blue-ink"
          >
            Reset filters
          </Link>
        ) : null}
      </form>

      <section className="overflow-hidden rounded-[1.9rem] border border-brand-line/85 bg-white shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)]">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-brand-line/70 px-5 py-4 sm:px-6">
          <div>
            <h2 className="text-lg font-extrabold tracking-[-0.025em] text-brand-navy sm:text-xl">
              Recorded events
            </h2>
            <p className="mt-0.5 text-sm text-brand-muted">
              Newest first. Times shown in {policy.timeZone}.
            </p>
          </div>
          <span className="rounded-full bg-brand-sand px-3 py-1 text-xs font-bold text-brand-navy">
            {data.total} {data.total === 1 ? "event" : "events"}
          </span>
        </div>

        {data.total === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
              <ScrollText className="size-6" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              {filtersActive
                ? "No audit events match these filters"
                : "No audit events recorded yet"}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              {filtersActive
                ? "Try a wider date range or clear the search and filters."
                : "Workflow changes will appear here as staff assign, review and update records."}
            </p>
            {filtersActive ? (
              <Button
                asChild
                size="sm"
                variant="outline"
                className="mt-5 border-brand-navy/15 bg-white"
              >
                <Link href={resetHref}>Reset filters</Link>
              </Button>
            ) : null}
          </div>
        ) : isOutOfRange ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              No audit events on this page
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              There are {data.total} {data.total === 1 ? "event" : "events"} across{" "}
              {pages} {pages === 1 ? "page" : "pages"}.
            </p>
            <Button
              asChild
              variant="outline"
              size="lg"
              className="mt-5 h-11 border-brand-navy/15 bg-white"
            >
              <Link href={hrefForPage(pages)}>Go to page {pages}</Link>
            </Button>
          </div>
        ) : (
          <>
            <div>
              <Table label="Audit log" className="min-w-[860px]">
                <TableHeader>
                  <TableRow className="border-brand-line/80 bg-brand-sand/45 hover:bg-brand-sand/45">
                    <TableHead className="h-11 px-5 text-xs font-bold text-brand-navy sm:px-6">
                      When
                    </TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                      Actor
                    </TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                      Action
                    </TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">
                      Entity
                    </TableHead>
                    <TableHead className="h-11 px-5 text-xs font-bold text-brand-navy sm:px-6">
                      Details
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.events.map((event) => (
                    <TableRow key={event.id} className="border-brand-line/65">
                      <TableCell className="px-5 py-3 align-top text-xs font-semibold whitespace-normal text-brand-navy sm:px-6">
                        <LocalDateTime iso={event.created_at} timeZone={policy.timeZone} />
                      </TableCell>
                      <TableCell className="px-4 py-3 align-top text-xs break-all whitespace-normal text-brand-muted">
                        {event.actor_email ?? "System / trusted SQL"}
                      </TableCell>
                      <TableCell className="px-4 py-3 align-top font-mono text-xs whitespace-normal text-brand-navy">
                        {event.action}
                      </TableCell>
                      <TableCell className="px-4 py-3 align-top font-mono text-xs whitespace-normal text-brand-muted">
                        {event.entity_type}
                        {event.entity_id ? ` · ${event.entity_id.slice(0, 8)}…` : ""}
                      </TableCell>
                      <TableCell className="max-w-[24rem] px-5 py-3 align-top font-mono text-xs leading-relaxed break-words whitespace-normal text-brand-muted sm:px-6">
                        {Object.keys(event.metadata).length > 0
                          ? JSON.stringify(event.metadata)
                          : "—"}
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
                total={data.total}
                pageSize={PAGE_SIZE}
                itemLabel="event"
                hrefForPage={hrefForPage}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
