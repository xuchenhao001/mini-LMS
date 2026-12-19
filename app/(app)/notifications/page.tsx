import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { NotificationsReadButton } from "@/components/notifications/notifications-read-button";
import { Button } from "@/components/ui/button";
import { requireProfile } from "@/lib/auth/session";
import { getSchedulingPolicy } from "@/lib/scheduling/server";
import { firstParam } from "@/lib/workspace/list";
import {
  encodeNotificationCursor,
  notificationCursorFilter,
  parseNotificationCursor,
} from "@/lib/workspace/notifications";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Updates about your consultations, leave and cover.",
};

const PAGE_SIZE = 30;

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ before?: string | string[] }>;
}) {
  const { supabase } = await requireProfile();
  const params = await searchParams;
  const cursor = parseNotificationCursor(firstParam(params.before));

  let rowsQuery = supabase
    .from("notifications")
    .select("*")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(PAGE_SIZE + 1);
  if (cursor) {
    rowsQuery = rowsQuery.or(notificationCursorFilter(cursor));
  }

  const [policy, rowsResult, unreadResult, totalResult] = await Promise.all([
    getSchedulingPolicy(supabase, "notifications"),
    rowsQuery,
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .is("read_at", null),
    supabase.from("notifications").select("id", { count: "exact", head: true }),
  ]);

  if (rowsResult.error) {
    console.error("Notifications query failed:", rowsResult.error.message);
    throw new Error("Could not load notifications.");
  }
  if (unreadResult.error || totalResult.error) {
    console.error(
      "Notifications count query failed:",
      unreadResult.error?.message ?? totalResult.error?.message,
    );
    throw new Error("Could not load notifications.");
  }

  const allRows = rowsResult.data ?? [];
  const hasMore = allRows.length > PAGE_SIZE;
  const rows = hasMore ? allRows.slice(0, PAGE_SIZE) : allRows;
  const lastRow = rows[rows.length - 1];
  const nextHref =
    hasMore && lastRow
      ? `/notifications?before=${encodeNotificationCursor({
          createdAt: lastRow.created_at,
          id: lastRow.id,
        })}`
      : null;
  const unreadCount = unreadResult.count ?? 0;
  const totalCount = totalResult.count ?? 0;

  return (
    <div className="space-y-7">
      <header className="enter-rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-brand-navy ring-1 ring-brand-line">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-brand-blue" />
            Inbox
          </p>
          <h1 className="mt-4 text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.04em] text-brand-navy sm:text-[2.6rem]">
            Notifications
          </h1>
          <p className="mt-2.5 max-w-2xl text-[0.98rem] leading-relaxed text-brand-muted">
            Assignment changes, cancellations, outcomes, leave decisions and
            cover alerts for your account.
          </p>
          <p className="mt-2 text-sm font-semibold text-brand-navy">
            {unreadCount} unread · {totalCount}{" "}
            {totalCount === 1 ? "notification" : "notifications"} in total
          </p>
        </div>
        <NotificationsReadButton unreadCount={unreadCount} />
      </header>

      {rows.length === 0 && !cursor ? (
        <div className="rounded-[1.9rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center">
          <h2 className="text-lg font-extrabold text-brand-navy">You&apos;re all caught up</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-brand-muted">
            Updates about your consultations, leave and cover will appear here.
          </p>
        </div>
      ) : (
        <>
          {rows.length === 0 ? (
            <div className="rounded-[1.9rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center">
              <h2 className="text-lg font-extrabold text-brand-navy">
                No older notifications
              </h2>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-brand-muted">
                You have reached the beginning of your notification history.
              </p>
              <Button
                asChild
                variant="outline"
                size="sm"
                className="mt-4 border-brand-navy/15 bg-white"
              >
                <Link href="/notifications">Back to newest notifications</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {rows.map((notification) => (
                <article
                  key={notification.id}
                  className={`rounded-[1.5rem] border p-4 shadow-[0_18px_45px_-40px_rgba(12,49,102,0.35)] ${
                    notification.read_at
                      ? "border-brand-line/70 bg-white/70"
                      : "border-brand-blue/30 bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="text-sm font-extrabold text-brand-navy">
                      {notification.title}
                    </h2>
                    {!notification.read_at ? (
                      <span className="rounded-full bg-brand-sky-soft px-2 py-0.5 text-xs leading-none font-extrabold text-brand-navy ring-1 ring-brand-blue/20">
                        New
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-brand-muted">
                    {notification.body}
                  </p>
                  <p className="mt-2 text-xs font-semibold text-brand-muted">
                    <LocalDateTime
                      iso={notification.created_at}
                      timeZone={policy.timeZone}
                    />
                  </p>
                  {notification.href ? (
                    <Link
                      href={notification.href}
                      className="touch-target mt-2 inline-flex items-center gap-1.5 rounded-full text-xs font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 transition-colors hover:decoration-brand-blue-ink focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
                    >
                      {notification.kind === "consultation.feedback_invite" ||
                      notification.kind === "consultation.feedback_reminder"
                        ? "Give feedback"
                        : notification.kind === "feedback.follow_up_requested"
                          ? "Open feedback case"
                          : "Open"}
                      <ArrowRight className="size-3.5" aria-hidden="true" />
                    </Link>
                  ) : null}
                </article>
              ))}
            </div>
          )}

          {(cursor || nextHref) && rows.length > 0 ? (
            <nav
              aria-label="Notification history"
              className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between"
            >
              <p className="text-sm text-brand-muted">
                {cursor
                  ? "Showing older notifications."
                  : `Showing your newest ${rows.length} notifications.`}
              </p>
              <div className="flex items-center gap-2">
                {cursor ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="border-brand-navy/15 bg-white"
                  >
                    <Link href="/notifications">
                      <ChevronLeft className="size-4" aria-hidden="true" />
                      Newer
                    </Link>
                  </Button>
                ) : null}
                {nextHref ? (
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="border-brand-navy/15 bg-white"
                  >
                    <Link href={nextHref} rel="next">
                      Older notifications
                      <ChevronRight className="size-4" aria-hidden="true" />
                    </Link>
                  </Button>
                ) : null}
              </div>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
