export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE = 5000;

/**
 * Parses a `?page=` search param into a 1-based page number. Anything that is
 * not a plain positive integer within [1, MAX_PAGE] falls back to page 1 (or
 * is clamped), so an arbitrary query string can never produce a huge offset.
 */
export function parsePageParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^\d+$/.test(raw)) return 1;

  const page = Number(raw);
  if (!Number.isSafeInteger(page) || page < 1) return 1;
  return Math.min(page, MAX_PAGE);
}

/** Zero-based offset of the first row on `page`. */
export function pageToOffset(
  page: number,
  pageSize: number = DEFAULT_PAGE_SIZE,
): number {
  return (page - 1) * pageSize;
}

/** Total number of pages, never less than 1. */
export function totalPages(
  total: number,
  pageSize: number = DEFAULT_PAGE_SIZE,
): number {
  if (total <= 0) return 1;
  return Math.ceil(total / pageSize);
}
