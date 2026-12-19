import type { Metadata } from "next";
import Link from "next/link";
import {
  Ban,
  CalendarClock,
  CircleCheck,
  CircleSlash,
  ListChecks,
  LockKeyhole,
  Search,
  ShieldCheck,
} from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { PaginationNav } from "@/components/consultations/pagination-nav";
import { StatusBadge } from "@/components/consultations/status-badge";
import { AdminConsultationSheet } from "@/components/workspace/admin-consultation-sheet";
import { Button } from "@/components/ui/button";
import { fieldControlClass } from "@/components/ui/form-field";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { parsePageParam, totalPages } from "@/lib/consultations/pagination";
import { CONSULTATION_SUMMARY_META } from "@/lib/consultations/summary";
import type { ConsultationStatus } from "@/lib/consultations/types";
import {
  getAdminConsultation,
  listAdminConsultations,
  listTutors,
} from "@/lib/operations/server";
import type { AdminConsultationRow } from "@/lib/operations/types";
import { uuidSchema } from "@/lib/operations/validation";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { todayInPolicy } from "@/lib/scheduling/slots";
import {
  buildHref,
  CONSULTATION_RANGE_PRESETS,
  consultationRangeLabel,
  excerpt,
  firstParam,
  parseEnumParam,
  parseQueryParam,
  resolveConsultationRange,
  type ConsultationRangePreset,
} from "@/lib/workspace/list";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "All consultations",
  description: "Read-only register of every consultation across the system.",
};

const PAGE_SIZE = 25;
const STATUSES: readonly ConsultationStatus[] = [
  "scheduled",
  "completed",
  "cancelled",
  "no_show",
];
const RANGE_VALUES: readonly ConsultationRangePreset[] =
  CONSULTATION_RANGE_PRESETS.map((option) => option.value);
const SORT_VALUES = ["asc", "desc"] as const;

type AdminPageProps = {
  searchParams: Promise<{
    q?: string | string[];
    status?: string | string[];
    tutor?: string | string[];
    range?: string | string[];
    from?: string | string[];
    to?: string | string[];
    sort?: string | string[];
    page?: string | string[];
    consultation?: string | string[];
  }>;
};

type HrefOverrides = Partial<{
  q: string;
  status: ConsultationStatus | "";
  tutor: string;
  range: ConsultationRangePreset;
  from: string;
  to: string;
  sort: "asc" | "desc";
  page: number;
  consultation: string;
}>;

export default async function AdminPage({ searchParams }: AdminPageProps) {
  const { supabase } = await requirePermission(PERMISSIONS.consultationReadAll);
  const params = await searchParams;
  const policy = await getSchedulingPolicy(supabase, "admin");
  const today = todayInPolicy(policy);

  const query = parseQueryParam(params.q);
  const rawStatus = firstParam(params.status);
  const status =
    rawStatus && (STATUSES as readonly string[]).includes(rawStatus)
      ? (rawStatus as ConsultationStatus)
      : undefined;
  const rawTutor = firstParam(params.tutor);
  const tutorId =
    rawTutor && uuidSchema.safeParse(rawTutor).success ? rawTutor : undefined;
  const preset = parseEnumParam(params.range, RANGE_VALUES, "today");
  const sort = parseEnumParam(params.sort, SORT_VALUES, "asc");
  const page = parsePageParam(params.page);
  const range = resolveConsultationRange({
    preset,
    from: firstParam(params.from),
    to: firstParam(params.to),
    today,
    timeZone: policy.timeZone,
  });
  const offset = (page - 1) * PAGE_SIZE;
  const rawConsultation = firstParam(params.consultation);
  const consultationId =
    rawConsultation && uuidSchema.safeParse(rawConsultation).success
      ? rawConsultation
      : undefined;

  const [data, tutors, selected] = await Promise.all([
    listAdminConsultations(supabase, {
      query,
      status,
      fromIso: range.fromIso,
      toIso: range.toIso,
      tutorId,
      sort,
      limit: PAGE_SIZE,
      offset,
    }),
    listTutors(supabase),
    consultationId
      ? getAdminConsultation(supabase, consultationId).catch((error: unknown) => {
          console.error("Could not load selected consultation:", error);
          return null;
        })
      : Promise.resolve(null),
  ]);

  const pages = totalPages(data.total, PAGE_SIZE);
  const isOutOfRange = data.total > 0 && page > pages;
  const rangeLabel = consultationRangeLabel(range);
  const filtersActive = Boolean(
    query || tutorId || status || range.preset !== "today",
  );

  const hrefFor = (overrides: HrefOverrides = {}) => {
    const nextRange = overrides.range ?? range.preset;
    const nextFrom =
      nextRange === "custom"
        ? "from" in overrides
          ? overrides.from
          : range.preset === "custom"
            ? range.fromDate
            : today
        : undefined;
    const nextTo =
      nextRange === "custom"
        ? "to" in overrides
          ? overrides.to
          : range.preset === "custom"
            ? range.toDate
            : today
        : undefined;
    const nextStatus = "status" in overrides ? overrides.status || undefined : status;
    return buildHref("/admin", {
      q: "q" in overrides ? overrides.q : query,
      status: nextStatus,
      tutor: "tutor" in overrides ? overrides.tutor : tutorId,
      range: nextRange === "today" ? undefined : nextRange,
      from: nextFrom,
      to: nextTo,
      sort: ("sort" in overrides ? overrides.sort : sort) === "asc" ? undefined : "desc",
      page: overrides.page ?? page,
      consultation: overrides.consultation,
    });
  };

  const summaryTiles: Array<{
    key: string;
    label: string;
    value: number;
    status?: ConsultationStatus;
    icon: typeof CalendarClock;
    tile: string;
  }> = [
    {
      key: "all",
      label: "All consultations",
      value: data.counts.all,
      icon: ListChecks,
      tile: "bg-brand-sky-soft text-brand-blue-ink",
    },
    {
      key: "scheduled",
      label: CONSULTATION_SUMMARY_META.scheduled.label,
      value: data.counts.scheduled,
      status: "scheduled",
      icon: CalendarClock,
      tile: "bg-brand-sky-soft text-brand-blue-ink",
    },
    {
      key: "completed",
      label: CONSULTATION_SUMMARY_META.completed.label,
      value: data.counts.completed,
      status: "completed",
      icon: CircleCheck,
      tile: "bg-brand-lime text-brand-navy",
    },
    {
      key: "cancelled",
      label: CONSULTATION_SUMMARY_META.cancelled.label,
      value: data.counts.cancelled,
      status: "cancelled",
      icon: Ban,
      tile: "bg-brand-sand text-status-cancelled",
    },
    {
      key: "no_show",
      label: CONSULTATION_SUMMARY_META.no_show.label,
      value: data.counts.no_show,
      status: "no_show",
      icon: CircleSlash,
      tile: "bg-brand-sand text-brand-navy",
    },
  ];

  const closeHref = hrefFor({});
  const emptyTitle = filtersActive
    ? "No consultations match these filters"
    : "Nothing scheduled for today";

  return (
    <div className="space-y-7">
      <header className="enter-rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
              <ShieldCheck
                className="size-3.5 text-brand-blue-ink"
                aria-hidden="true"
              />
              Admin register
            </p>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-sand/70 px-3 py-1.5 text-xs font-bold text-brand-navy">
              <LockKeyhole className="size-3.5" aria-hidden="true" />
              Read-only
            </span>
          </div>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            All consultations
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
            Every student booking across the system. Staff changes go through
            the Team schedule, Cover queue and audited workflows rather than
            direct edits here.
          </p>
        </div>
      </header>

      <section aria-label="Date range and filters" className="space-y-3">
        <nav aria-label="Date range" className="flex flex-wrap gap-2">
          {CONSULTATION_RANGE_PRESETS.map((option) => {
            const active = option.value === range.preset;
            const href =
              option.value === "custom"
                ? hrefFor({
                    range: "custom",
                    from: range.fromDate,
                    to: range.toDate,
                    page: 1,
                  })
                : hrefFor({ range: option.value, page: 1 });
            return (
              <Link
                key={option.value}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "touch-target inline-flex items-center rounded-full px-3.5 py-2 text-xs font-bold transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
                  active
                    ? "bg-brand-navy text-white"
                    : "bg-white text-brand-muted ring-1 ring-brand-line hover:text-brand-navy",
                )}
              >
                {option.label}
              </Link>
            );
          })}
        </nav>

        <form
          method="get"
          action="/admin"
          role="search"
          className="flex flex-wrap items-end gap-3 rounded-[1.5rem] border border-brand-line/80 bg-white/80 p-4"
        >
          {status ? <input type="hidden" name="status" value={status} /> : null}
          <input type="hidden" name="range" value={range.preset} />
          {range.preset === "custom" ? (
            <>
              <label className="block min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy">
                From
                <input
                  type="date"
                  name="from"
                  defaultValue={range.fromDate}
                  className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-[10.5rem]")}
                />
              </label>
              <label className="block min-w-0 space-y-1.5 text-xs font-semibold text-brand-navy">
                To
                <input
                  type="date"
                  name="to"
                  defaultValue={range.toDate}
                  className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-[10.5rem]")}
                />
              </label>
            </>
          ) : null}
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
                placeholder="Student, tutor or brief"
                className={cn(fieldControlClass, "h-11 w-full pl-10 text-sm")}
              />
            </span>
          </label>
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
            Sort
            <select
              name="sort"
              defaultValue={sort}
              className={cn(fieldControlClass, "h-11 w-full text-sm sm:w-auto")}
            >
              <option value="asc">Soonest first</option>
              <option value="desc">Latest first</option>
            </select>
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
              href={buildHref("/admin", {})}
              className="touch-target inline-flex h-11 items-center px-2 text-xs font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 hover:decoration-brand-blue-ink"
            >
              Reset filters
            </Link>
          ) : null}
        </form>
      </section>

      <section aria-labelledby="register-summary-heading" className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2
            id="register-summary-heading"
            className="text-sm font-extrabold text-brand-navy"
          >
            Summary · {rangeLabel}
          </h2>
          <p className="text-xs text-brand-muted">
            Counts follow the active dates, tutor and search. Select a tile to
            filter by status.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-5">
          {summaryTiles.map((tile) => {
            const active =
              tile.status === undefined ? status === undefined : status === tile.status;
            const Icon = tile.icon;
            return (
              <Link
                key={tile.key}
                href={hrefFor({
                  status: tile.status ?? "",
                  page: 1,
                })}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "group flex h-full flex-col rounded-[1.4rem] border bg-white p-3.5 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
                  active
                    ? "border-brand-navy/35 bg-brand-sky-soft/35 ring-2 ring-brand-navy/15"
                    : "border-brand-line/80 hover:bg-brand-cream/50",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      "flex size-9 shrink-0 items-center justify-center rounded-xl",
                      tile.tile,
                    )}
                  >
                    <Icon className="size-4.5" strokeWidth={2.2} aria-hidden="true" />
                  </span>
                  {active ? (
                    <span className="rounded-full bg-brand-navy px-2 py-0.5 text-xs leading-none font-bold text-white">
                      Selected
                    </span>
                  ) : null}
                </div>
                <span className="mt-3 block text-2xl leading-none font-extrabold tracking-[-0.04em] text-brand-navy">
                  {tile.value}
                </span>
                <span className="mt-1.5 block text-sm leading-snug font-semibold text-brand-muted">
                  {tile.label}
                </span>
              </Link>
            );
          })}
        </div>
      </section>

      <section
        aria-labelledby="admin-register-heading"
        className="overflow-hidden rounded-[1.9rem] border border-brand-line/85 bg-white shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)]"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-brand-line/70 px-5 py-4 sm:px-6">
          <div>
            <h2
              id="admin-register-heading"
              className="text-lg font-extrabold tracking-[-0.025em] text-brand-navy sm:text-xl"
            >
              Consultation register
            </h2>
            <p className="mt-0.5 text-sm text-brand-muted">
              {rangeLabel}
              {status
                ? ` · ${CONSULTATION_SUMMARY_META[status].label}`
                : " · all statuses"}
              {" · "}
              {sort === "asc" ? "soonest first" : "latest first"}
              {query ? ` · matching “${query}”` : ""}
            </p>
          </div>
          <span className="rounded-full bg-brand-sand px-3 py-1 text-xs font-bold text-brand-navy">
            {data.total} {data.total === 1 ? "consultation" : "consultations"}
          </span>
        </div>

        {data.total === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
              <CalendarClock className="size-6" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              {emptyTitle}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              {filtersActive
                ? "Try a wider range, a different status, or clear the search and tutor filters."
                : "No consultations are scheduled in the organisation time zone for today."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {filtersActive ? (
                <>
                  <Button asChild size="sm">
                    <Link href={buildHref("/admin", {})}>Reset filters</Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="border-brand-navy/15 bg-white"
                  >
                    <Link href={hrefFor({ range: "all", page: 1 })}>
                      Search all time
                    </Link>
                  </Button>
                </>
              ) : (
                <>
                  <Button asChild size="sm">
                    <Link href={hrefFor({ range: "next7", page: 1 })}>
                      View next 7 days
                    </Link>
                  </Button>
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="border-brand-navy/15 bg-white"
                  >
                    <Link href={hrefFor({ range: "all", page: 1 })}>
                      Search all time
                    </Link>
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : isOutOfRange ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              No consultations on this page
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              There are {data.total}{" "}
              {data.total === 1 ? "consultation" : "consultations"} across {pages}{" "}
              {pages === 1 ? "page" : "pages"}.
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
        ) : (
          <>
            <div className="hidden border-b border-brand-line/70 bg-brand-sand/45 px-5 py-2.5 text-xs font-bold text-brand-navy lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_11rem_auto] lg:items-center lg:gap-4 lg:px-6">
              <span>Student &amp; tutor</span>
              <span>Brief</span>
              <span>Scheduled</span>
              <span>Status</span>
            </div>
            <ul className="divide-y divide-brand-line/70">
              {data.items.map((consultation) => (
                <li key={consultation.id}>
                  <ConsultationRowLink
                    consultation={consultation}
                    href={hrefFor({ consultation: consultation.id })}
                    isSelected={selected?.id === consultation.id}
                  />
                </li>
              ))}
            </ul>
            <div className="border-t border-brand-line/70 px-5 py-4 sm:px-6">
              <PaginationNav
                page={page}
                totalPages={pages}
                total={data.total}
                pageSize={PAGE_SIZE}
                itemLabel="consultation"
                hrefForPage={(target) => hrefFor({ page: target })}
              />
            </div>
          </>
        )}
      </section>

      {consultationId && !selected ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-cream/70 px-4 py-3 text-sm text-brand-muted ring-1 ring-brand-line/70">
          <p>
            That consultation could not be found. It may belong to a different
            filter or no longer be available.
          </p>
          <Link
            href={hrefFor({})}
            scroll={false}
            className="text-xs font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4"
          >
            Dismiss
          </Link>
        </div>
      ) : null}

      <AdminConsultationSheet
        key={selected?.id ?? "closed"}
        consultation={selected}
        closeHref={closeHref}
      />
    </div>
  );
}

function ConsultationRowLink({
  consultation,
  href,
  isSelected,
}: {
  consultation: AdminConsultationRow;
  href: string;
  isSelected: boolean;
}) {
  const studentName = `${consultation.first_name} ${consultation.last_name}`;
  return (
    <Link
      href={href}
      scroll={false}
      aria-label={`View consultation for ${studentName}, ${consultation.status.replace("_", " ")}`}
      className={cn(
        "block px-5 py-4 transition-colors hover:bg-brand-cream/60 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/40 focus-visible:outline-none sm:px-6 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1.2fr)_11rem_auto] lg:items-start lg:gap-4",
        isSelected && "bg-brand-sky-soft/40",
      )}
    >
      <div className="min-w-0">
        <p className="text-sm font-bold break-words text-brand-navy">{studentName}</p>
        <p className="mt-0.5 text-xs text-brand-muted">
          Tutor: <span className="font-semibold text-brand-navy">{consultation.tutor_name}</span>
        </p>
        <p
          className="mt-0.5 font-mono text-xs break-all text-brand-muted"
          title={consultation.student_id}
        >
          ID {consultation.student_id.slice(0, 8)}…
        </p>
      </div>

      <div className="mt-2.5 min-w-0 lg:mt-0">
        <p
          className={cn(
            "line-clamp-2 text-sm leading-relaxed",
            consultation.reason ? "text-brand-muted" : "italic",
          )}
        >
          {consultation.reason
            ? excerpt(consultation.reason, 180)
            : "No brief available for this role."}
        </p>
        <span className="mt-1 inline-flex rounded-full bg-brand-cream px-2 py-0.5 text-xs font-semibold text-brand-muted ring-1 ring-brand-line lg:hidden">
          {consultation.duration_minutes} min
        </span>
      </div>

      <div className="mt-2.5 text-sm leading-relaxed font-semibold text-brand-navy lg:mt-0">
        <LocalDateTime
          iso={consultation.scheduled_at}
          timeZone={consultation.time_zone}
          className="block"
        />
        <span className="mt-0.5 block text-xs font-semibold text-brand-muted">
          {consultation.duration_minutes} min · {consultation.time_zone}
        </span>
      </div>

      <div className="mt-2.5 lg:mt-0">
        <StatusBadge status={consultation.status} />
      </div>
    </Link>
  );
}
