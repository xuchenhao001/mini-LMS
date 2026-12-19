import type { Metadata } from "next";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { PaginationNav } from "@/components/consultations/pagination-nav";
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
import { totalPages } from "@/lib/consultations/pagination";
import { getAuditEvents } from "@/lib/operations/server";
import { getSchedulingPolicy } from "@/lib/scheduling/server";

export const metadata: Metadata = {
  title: "Audit log",
  description: "Append-only record of role, assignment, leave and outcome changes.",
};

const PAGE_SIZE = 50;

function parsePage(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10_000) return 1;
  return parsed;
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { supabase } = await requirePermission(PERMISSIONS.auditRead);
  const params = await searchParams;
  const page = parsePage(params.page);
  const offset = (page - 1) * PAGE_SIZE;
  const [policy, data] = await Promise.all([
    getSchedulingPolicy(supabase, "admin/audit"),
    getAuditEvents(supabase, PAGE_SIZE, offset),
  ]);
  const pages = totalPages(data.total, PAGE_SIZE);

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
          outcomes, notes and settings. Written inside the same transaction as
          the change it records.
        </p>
      </header>

      <section className="overflow-hidden rounded-[1.9rem] border border-brand-line/85 bg-white shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)]">
        {data.events.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-brand-muted">
            No audit events recorded yet.
          </div>
        ) : (
          <>
            <div>
              <Table label="Audit log" className="min-w-[820px]">
                <TableHeader>
                  <TableRow className="border-brand-line/80 bg-brand-sand/45 hover:bg-brand-sand/45">
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">When</TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Actor</TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Action</TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Entity</TableHead>
                    <TableHead className="h-11 px-4 text-xs font-bold text-brand-navy">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.events.map((event) => (
                    <TableRow key={event.id} className="border-brand-line/65">
                      <TableCell className="px-4 py-3 align-top text-xs font-semibold whitespace-normal text-brand-navy">
                        <LocalDateTime iso={event.created_at} timeZone={policy.timeZone} />
                      </TableCell>
                      <TableCell className="px-4 py-3 align-top text-xs whitespace-normal text-brand-muted">
                        {event.actor_email ?? "System / trusted SQL"}
                      </TableCell>
                      <TableCell className="px-4 py-3 align-top font-mono text-xs whitespace-normal text-brand-navy">
                        {event.action}
                      </TableCell>
                      <TableCell className="px-4 py-3 align-top font-mono text-xs whitespace-normal text-brand-muted">
                        {event.entity_type}
                        {event.entity_id ? ` · ${event.entity_id.slice(0, 8)}…` : ""}
                      </TableCell>
                      <TableCell className="max-w-[22rem] px-4 py-3 align-top font-mono text-xs leading-relaxed whitespace-normal text-brand-muted">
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
                basePath="/admin/audit"
                itemLabel="event"
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
