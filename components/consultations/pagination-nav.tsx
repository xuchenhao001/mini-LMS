import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type PaginationNavProps = {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  basePath?: string;
  itemLabel: string;
  itemLabelPlural?: string;
  className?: string;
  /** Preserves active filters when provided; falls back to `?page=N`. */
  hrefForPage?: (page: number) => string;
};

/**
 * Server-rendered pagination footer: "Showing X–Y of Z" plus Previous / Next
 * links. Callers with filters pass `hrefForPage` so pagination keeps them.
 */
export function PaginationNav({
  page,
  totalPages,
  total,
  pageSize,
  basePath = "",
  itemLabel,
  itemLabelPlural,
  className,
  hrefForPage,
}: PaginationNavProps) {
  if (total <= 0) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, total);
  const plural =
    total === 1 ? itemLabel : (itemLabelPlural ?? `${itemLabel}s`);
  const pageHref = (target: number) =>
    hrefForPage ? hrefForPage(target) : `${basePath}?page=${target}`;

  return (
    <nav
      aria-label="Pagination"
      className={cn(
        "flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <p className="text-sm text-brand-muted">
        Showing{" "}
        <span className="font-bold text-brand-navy">
          {start}–{end}
        </span>{" "}
        of <span className="font-bold text-brand-navy">{total}</span> {plural}
      </p>

      {totalPages > 1 ? (
        <div className="flex items-center gap-2">
          {page > 1 ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-brand-navy/15 bg-white"
            >
              <Link href={pageHref(page - 1)} rel="prev">
                <ChevronLeft className="size-4" aria-hidden="true" />
                Previous
              </Link>
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              className="border-brand-navy/15 bg-white"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              Previous
            </Button>
          )}

          <span
            aria-current="page"
            className="px-1 text-xs font-bold text-brand-navy"
          >
            Page {page} of {totalPages}
          </span>

          {page < totalPages ? (
            <Button
              asChild
              variant="outline"
              size="sm"
              className="border-brand-navy/15 bg-white"
            >
              <Link href={pageHref(page + 1)} rel="next">
                Next
                <ChevronRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled
              className="border-brand-navy/15 bg-white"
            >
              Next
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
      ) : null}
    </nav>
  );
}
