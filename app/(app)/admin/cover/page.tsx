import type { Metadata } from "next";
import Link from "next/link";

import { PaginationNav } from "@/components/consultations/pagination-nav";
import { CoverQueueManager } from "@/components/schedule/cover-queue-manager";
import { Button } from "@/components/ui/button";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requireAnyPermission } from "@/lib/auth/session";
import { parsePageParam, totalPages } from "@/lib/consultations/pagination";
import { listCoverQueue } from "@/lib/operations/server";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { todayInPolicy } from "@/lib/scheduling/slots";

export const metadata: Metadata = {
  title: "Cover queue",
  description: "Assign replacement tutors to consultations needing cover.",
};

const PAGE_SIZE = 25;

export default async function CoverQueuePage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const { supabase } = await requireAnyPermission([
    PERMISSIONS.coverManage,
    PERMISSIONS.assignmentManage,
  ]);
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const offset = (page - 1) * PAGE_SIZE;
  const [policy, data] = await Promise.all([
    getSchedulingPolicy(supabase, "admin/cover"),
    listCoverQueue(supabase, { limit: PAGE_SIZE, offset }),
  ]);
  const pages = totalPages(data.total, PAGE_SIZE);
  const isOutOfRange = data.total > 0 && page > pages;
  const afterLastHref = page > 1 ? `/admin/cover?page=${page - 1}` : "/admin/cover";

  return (
    <div className="space-y-7">
      <header className="enter-rise">
        <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
          Operations
        </p>
        <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
          Cover queue
        </h1>
        <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
          Open requests are sorted by session time. Choose a request to load
          active tutors who are available for the slot, not on leave and not
          already booked; the database re-checks everything when you assign.
        </p>
      </header>

      {isOutOfRange ? (
        <div className="rounded-[1.9rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center">
          <h2 className="text-lg font-extrabold text-brand-navy">
            No cover requests on this page
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-brand-muted">
            There are {data.total} open {data.total === 1 ? "request" : "requests"}{" "}
            across {pages} {pages === 1 ? "page" : "pages"}.
          </p>
          <Button
            asChild
            variant="outline"
            size="sm"
            className="mt-5 border-brand-navy/15 bg-white"
          >
            <Link href={pages > 1 ? `/admin/cover?page=${pages}` : "/admin/cover"}>
              {pages > 1 ? `Go to page ${pages}` : "Back to the cover queue"}
            </Link>
          </Button>
        </div>
      ) : (
        <>
          <CoverQueueManager
            items={data.items}
            today={todayInPolicy(policy)}
            timeZone={policy.timeZone}
            afterLastHref={afterLastHref}
          />

          {data.total > 0 ? (
            <PaginationNav
              page={page}
              totalPages={pages}
              total={data.total}
              pageSize={PAGE_SIZE}
              basePath="/admin/cover"
              itemLabel="cover request"
            />
          ) : null}
        </>
      )}
    </div>
  );
}
