import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Search, UserCog, Users } from "lucide-react";

import { PaginationNav } from "@/components/consultations/pagination-nav";
import { Button } from "@/components/ui/button";
import { fieldControlClass } from "@/components/ui/form-field";
import { PersonDetailSheet } from "@/components/workspace/person-detail-sheet";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requirePermission } from "@/lib/auth/session";
import { parsePageParam, totalPages } from "@/lib/consultations/pagination";
import { uuidSchema } from "@/lib/operations/validation";
import { getPersonDetail, listPeople } from "@/lib/operations/server";
import type { PeopleScope, PersonRow } from "@/lib/operations/types";
import {
  buildHref,
  firstParam,
  parseEnumParam,
  parseQueryParam,
} from "@/lib/workspace/list";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "People & roles",
  description: "Find people, manage additive roles, and manage tutor activation.",
};

const PAGE_SIZE = 25;
const SCOPES: readonly PeopleScope[] = ["staff", "students", "all"];
const SCOPE_LABELS: Record<PeopleScope, string> = {
  staff: "Staff",
  students: "Students",
  all: "All people",
};

type PeoplePageProps = {
  searchParams: Promise<{
    q?: string | string[];
    scope?: string | string[];
    page?: string | string[];
    person?: string | string[];
  }>;
};

export default async function PeoplePage({ searchParams }: PeoplePageProps) {
  const { supabase } = await requirePermission(PERMISSIONS.roleManage);
  const params = await searchParams;
  const scope = parseEnumParam(params.scope, SCOPES, "staff");
  const query = parseQueryParam(params.q);
  const page = parsePageParam(params.page);
  const rawPerson = firstParam(params.person);
  const selectedId = rawPerson && uuidSchema.safeParse(rawPerson).success
    ? rawPerson
    : undefined;
  const offset = (page - 1) * PAGE_SIZE;

  const [data, selectedDetail] = await Promise.all([
    listPeople(supabase, {
      query,
      scope,
      limit: PAGE_SIZE,
      offset,
    }),
    selectedId
      ? getPersonDetail(supabase, selectedId).catch((error: unknown) => {
          console.error("Could not load selected person:", error);
          return null;
        })
      : Promise.resolve(null),
  ]);

  const pages = totalPages(data.total, PAGE_SIZE);
  const isOutOfRange = data.total > 0 && page > pages;
  const selected: PersonRow | null = selectedDetail;

  const scopeTabs: Array<{ scope: PeopleScope; count: number }> = [
    { scope: "staff", count: data.counts.staff },
    { scope: "students", count: data.counts.students },
    { scope: "all", count: data.counts.all },
  ];

  const hrefFor = (
    overrides: Partial<{
      q: string;
      scope: PeopleScope;
      page: number;
      person: string;
    }> = {},
  ) =>
    buildHref("/admin/people", {
      q: overrides.q ?? query,
      scope: overrides.scope ?? scope,
      page: overrides.page ?? page,
      person: overrides.person,
    });

  return (
    <div className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          Administration
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          People &amp; roles
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          Find a person to update their roles, display name or tutor status.
          Roles are additive, and deactivating a tutor flags future sessions for
          cover.
        </p>
      </header>

      <section aria-label="People filters" className="space-y-3">
        <nav aria-label="People scope" className="flex flex-wrap gap-2">
          {scopeTabs.map((tab) => {
            const active = tab.scope === scope;
            return (
              <Link
                key={tab.scope}
                href={hrefFor({ scope: tab.scope, page: 1 })}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "touch-target inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-bold transition-colors focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
                  active
                    ? "bg-brand-navy text-white"
                    : "bg-white text-brand-muted ring-1 ring-brand-line hover:text-brand-navy",
                )}
              >
                {SCOPE_LABELS[tab.scope]}
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-xs leading-none font-extrabold",
                    active
                      ? "bg-white/15 text-white"
                      : "bg-brand-sand text-brand-navy",
                  )}
                >
                  {tab.count}
                </span>
              </Link>
            );
          })}
        </nav>

        <form
          method="get"
          action="/admin/people"
          role="search"
          className="flex flex-wrap items-end gap-2 rounded-[1.5rem] border border-brand-line/80 bg-white/80 p-4"
        >
          <input type="hidden" name="scope" value={scope} />
          <label className="block min-w-[14rem] flex-1 text-xs font-semibold text-brand-navy">
            Search people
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
                placeholder="Name or email"
                className={cn(fieldControlClass, "h-11 w-full pl-10 text-sm")}
              />
            </span>
          </label>
          <Button type="submit" size="sm" className="h-11 px-5">
            Search
          </Button>
          {query ? (
            <Link
              href={hrefFor({ q: "", page: 1 })}
              className="touch-target inline-flex h-11 items-center px-2 text-xs font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 hover:decoration-brand-blue-ink"
            >
              Clear search
            </Link>
          ) : null}
        </form>
      </section>

      <section
        aria-labelledby="people-list-heading"
        className="overflow-hidden rounded-[1.9rem] border border-brand-line/85 bg-white shadow-[0_24px_60px_-46px_rgba(12,49,102,0.35)]"
      >
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-brand-line/70 px-5 py-4 sm:px-6">
          <div>
            <h2
              id="people-list-heading"
              className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy sm:text-xl"
            >
              {query ? `Results for “${query}”` : SCOPE_LABELS[scope]}
            </h2>
            <p className="mt-0.5 text-sm text-brand-muted">
              {data.total === 0
                ? "No people match this view."
                : `${data.total} ${data.total === 1 ? "person" : "people"} · select a row to manage access`}
            </p>
          </div>
          <span className="rounded-full bg-brand-sand px-3 py-1 text-xs font-bold text-brand-navy">
            {data.total} {data.total === 1 ? "person" : "people"}
          </span>
        </div>

        {data.total === 0 ? (
          <div className="px-6 py-14 text-center">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-brand-sand text-brand-navy">
              <Users className="size-6" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              {query ? "No people match your search" : "No people in this view"}
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              {query
                ? "Check the spelling, try an email address, or search all people instead."
                : "Try another scope or clear the search."}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {query ? (
                <Button asChild variant="outline" size="sm" className="border-brand-navy/15 bg-white">
                  <Link href={hrefFor({ q: "", page: 1 })}>Clear search</Link>
                </Button>
              ) : null}
              {scope !== "all" ? (
                <Button asChild size="sm">
                  <Link href={hrefFor({ scope: "all", q: query, page: 1 })}>
                    Search all people
                  </Link>
                </Button>
              ) : null}
            </div>
          </div>
        ) : isOutOfRange ? (
          <div className="px-6 py-14 text-center">
            <h3 className="text-lg font-extrabold tracking-[-0.02em] text-brand-navy">
              No people on this page
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-brand-muted">
              There are {data.total} {data.total === 1 ? "person" : "people"} across{" "}
              {pages} {pages === 1 ? "page" : "pages"}.
            </p>
            <Button asChild variant="outline" size="lg" className="mt-5 h-11 border-brand-navy/15 bg-white">
              <Link href={hrefFor({ page: pages })}>Go to page {pages}</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="hidden border-b border-brand-line/70 bg-brand-sand/45 px-5 py-2.5 text-xs font-bold text-brand-navy sm:grid sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_8.5rem_5.5rem] sm:items-center sm:gap-4 sm:px-6">
              <span>Person</span>
              <span>Roles</span>
              <span>Tutor</span>
              <span className="text-right">Manage</span>
            </div>
            <ul className="divide-y divide-brand-line/70">
              {data.people.map((person) => {
                const selectedRow = selected?.id === person.id;
                return (
                  <li key={person.id}>
                    <Link
                      href={buildHref("/admin/people", {
                        q: query,
                        scope,
                        page,
                        person: person.id,
                      })}
                      scroll={false}
                      aria-label={`Manage ${person.display_name || person.email || "person"}`}
                      className={cn(
                        "block px-5 py-4 transition-colors hover:bg-brand-cream/60 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/40 focus-visible:outline-none sm:grid sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_8.5rem_5.5rem] sm:items-center sm:gap-4 sm:px-6",
                        selectedRow && "bg-brand-sky-soft/40",
                      )}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold break-words text-brand-navy">
                          {person.display_name || "Unnamed user"}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-brand-muted">
                          {person.email ?? "No email"}
                        </p>
                      </div>
                      <div className="mt-2.5 flex flex-wrap gap-1.5 sm:mt-0">
                        {person.roles.length > 0 ? (
                          person.roles.map((role) => (
                            <span
                              key={role}
                              className="inline-flex rounded-full bg-brand-sky-soft px-2.5 py-1 text-xs leading-none font-bold text-brand-navy"
                            >
                              {data.roles.find((item) => item.code === role)?.label ?? role}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs font-semibold text-brand-muted">
                            No roles
                          </span>
                        )}
                      </div>
                      <div className="mt-2.5 sm:mt-0">
                        {person.roles.includes("tutor") ? (
                          <span
                            className={cn(
                              "inline-flex rounded-full px-2.5 py-1 text-xs leading-none font-bold",
                              person.tutor_active
                                ? "bg-brand-lime/60 text-brand-navy"
                                : "bg-brand-sand text-status-cancelled",
                            )}
                          >
                            {person.tutor_active ? "Active" : "Inactive"}
                          </span>
                        ) : (
                          <span className="text-xs text-brand-muted">Not a tutor</span>
                        )}
                      </div>
                      <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-brand-blue-ink sm:mt-0 sm:justify-end">
                        Manage
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-brand-line/70 px-5 py-4 sm:px-6">
              <PaginationNav
                page={page}
                totalPages={pages}
                total={data.total}
                pageSize={PAGE_SIZE}
                itemLabel="person"
                itemLabelPlural="people"
                hrefForPage={(target) => hrefFor({ page: target })}
              />
            </div>
          </>
        )}
      </section>

      {selectedId && !selected ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-cream/70 px-4 py-3 text-sm text-brand-muted ring-1 ring-brand-line/70">
          <p className="flex items-start gap-2">
            <UserCog className="mt-0.5 size-4 shrink-0 text-brand-navy" aria-hidden="true" />
            That person could not be found. Choose someone from the list.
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

      <PersonDetailSheet
        key={`${selected?.id ?? "closed"}:${selected?.display_name ?? ""}`}
        person={selected}
        roles={data.roles}
        closeHref={hrefFor({})}
      />
    </div>
  );
}
