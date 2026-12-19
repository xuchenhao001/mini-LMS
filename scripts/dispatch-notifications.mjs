#!/usr/bin/env node
// Processes the transactional notification_outbox table.
// Runs outside the Next.js runtime with a service-role key so the public app
// never needs service_role credentials. If no email provider is configured
// (no RESEND_API_KEY / NOTIFICATION_FROM), rows are logged and marked sent so
// local development can still exercise the queue. In-app notifications are
// already written to public.notifications in the original transaction.
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const resendKey = process.env.RESEND_API_KEY;
const from = process.env.NOTIFICATION_FROM;

if (!url || !serviceKey) {
  console.error(
    "Set NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY to dispatch notifications.",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Enqueue the single 3-day feedback reminder for pending invites before
// dispatching. The RPC is idempotent (it stamps reminded_at) and only callable
// by the service role. A failure here should not block other notifications.
const reminders = await supabase.rpc("enqueue_feedback_reminders");
if (reminders.error) {
  console.error("Could not enqueue feedback reminders:", reminders.error.message);
} else if (reminders.data) {
  console.log(`Feedback reminders enqueued: ${reminders.data}.`);
}

const siteOrigin = (
  process.env.NEXT_PUBLIC_SITE_URL ??
  process.env.APP_URL ??
  "http://localhost:3000"
).replace(/\/+$/, "");

function withLink(body, href) {
  if (!href || typeof href !== "string") return body;
  const path = href.startsWith("/") ? href : `/${href}`;
  return `${body}\n\n${siteOrigin}${path}`;
}

const { data: rows, error } = await supabase
  .from("notification_outbox")
  .select("*")
  .eq("status", "pending")
  .lte("next_attempt_at", new Date().toISOString())
  .order("id", { ascending: true })
  .limit(50);

if (error) {
  console.error("Could not load pending notifications:", error.message);
  process.exit(1);
}

let sent = 0;
let deferred = 0;

for (const row of rows ?? []) {
  const payload = row.payload ?? {};
  const bodyText = withLink(payload.body ?? "", payload.href);
  let deliveryError = null;

  try {
    if (resendKey && from) {
      if (!row.recipient_email) {
        throw new Error("No recipient email on outbox row");
      }
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [row.recipient_email],
          subject: payload.title ?? "Contour Learning Hub notification",
          text: bodyText,
        }),
      });
      if (!response.ok) {
        throw new Error(`Email provider returned ${response.status}`);
      }
    } else {
      console.log(
        `[notification] ${row.recipient_email ?? row.recipient_user_id}: ${payload.title ?? ""} — ${bodyText}`,
      );
    }
  } catch (error) {
    deliveryError = error instanceof Error ? error.message : String(error);
  }

  if (deliveryError) {
    const attempts = (row.attempts ?? 0) + 1;
    const failedPermanently = attempts >= 5;
    const nextAttemptAt = new Date(
      Date.now() + Math.min(60, 2 ** attempts) * 60_000,
    ).toISOString();
    const { error: updateError } = await supabase
      .from("notification_outbox")
      .update({
        status: failedPermanently ? "failed" : "pending",
        attempts,
        next_attempt_at: nextAttemptAt,
        last_error: deliveryError.slice(0, 500),
      })
      .eq("id", row.id);
    if (updateError) {
      console.error(`Could not record delivery failure for outbox ${row.id}:`, updateError.message);
    }
    deferred += 1;
    continue;
  }

  const { error: updateError } = await supabase
    .from("notification_outbox")
    .update({
      status: "sent",
      attempts: (row.attempts ?? 0) + 1,
      sent_at: new Date().toISOString(),
      last_error: null,
    })
    .eq("id", row.id);
  if (updateError) {
    console.error(`Could not mark outbox ${row.id} sent:`, updateError.message);
  } else {
    sent += 1;
  }
}

console.log(`Notification outbox processed: ${sent} sent, ${deferred} deferred.`);
