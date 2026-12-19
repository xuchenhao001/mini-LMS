import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { LocalDateTime } from "@/components/consultations/local-date-time";
import { NotificationsReadButton } from "@/components/notifications/notifications-read-button";
import { requireProfile } from "@/lib/auth/session";
import { getSchedulingPolicy } from "@/lib/scheduling/server";

export const metadata: Metadata = {
  title: "Notifications",
  description: "Updates about your consultations, leave and cover.",
};

export default async function NotificationsPage() {
  const { supabase } = await requireProfile();
  const [policy, { data: notifications, error }] = await Promise.all([
    getSchedulingPolicy(supabase, "notifications"),
    supabase
      .from("notifications")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (error) {
    console.error("Notifications query failed:", error.message);
    throw new Error("Could not load notifications.");
  }

  const rows = notifications ?? [];
  const unread = rows.filter((row) => !row.read_at).length;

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
        </div>
        <NotificationsReadButton unreadCount={unread} />
      </header>

      {rows.length === 0 ? (
        <div className="rounded-[1.9rem] border border-dashed border-brand-navy/20 bg-white/70 px-6 py-12 text-center">
          <h2 className="text-lg font-extrabold text-brand-navy">You&apos;re all caught up</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-brand-muted">
            Updates about your consultations, leave and cover will appear here.
          </p>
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
                  className="touch-target mt-2 inline-flex items-center gap-1.5 rounded-full text-xs font-bold text-brand-blue-ink underline decoration-brand-blue/30 underline-offset-4 transition-colors hover:decoration-brand-blue-ink focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40"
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
    </div>
  );
}
