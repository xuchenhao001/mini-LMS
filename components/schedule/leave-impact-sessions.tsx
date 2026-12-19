import { LocalDateTime } from "@/components/consultations/local-date-time";
import type { LeaveImpact } from "@/lib/operations/types";

/** Lists the future consultations inside a leave range. */
export function LeaveImpactSessions({
  impact,
  emptyCopy = "No future scheduled consultations fall inside this range.",
}: {
  impact: LeaveImpact;
  emptyCopy?: string;
}) {
  if (impact.sessions.length === 0) {
    return (
      <p className="rounded-2xl border border-dashed border-brand-navy/20 bg-brand-cream/35 px-4 py-3 text-sm text-brand-muted">
        {emptyCopy}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-bold tracking-wide text-brand-muted uppercase">
        Sessions in this range
      </p>
      <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
        {impact.sessions.map((session) => (
          <li
            key={session.id}
            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl border border-brand-line/75 bg-brand-cream/35 px-3.5 py-2.5"
          >
            <span className="min-w-0">
              <span className="block text-sm font-bold text-brand-navy">
                {session.student_name}
              </span>
              <LocalDateTime
                iso={session.scheduled_at}
                timeZone={session.time_zone}
                className="mt-0.5 block text-xs font-semibold text-brand-muted"
              />
            </span>
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-full bg-brand-sand px-2 py-0.5 text-xs font-semibold text-brand-muted">
                {session.duration_minutes} min
              </span>
              {session.has_open_cover ? (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-900 ring-1 ring-amber-200">
                  Cover already open
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ul>
      {impact.session_count > impact.sessions.length ? (
        <p className="text-xs text-brand-muted">
          Showing the first {impact.sessions.length} of {impact.session_count}{" "}
          sessions.
        </p>
      ) : null}
      {impact.session_count > impact.affected_count ? (
        <p className="text-xs leading-relaxed text-brand-muted">
          {impact.session_count - impact.affected_count} session
          {impact.session_count - impact.affected_count === 1 ? " already has" : "s already have"}{" "}
          an open cover request; {impact.affected_count} new cover request
          {impact.affected_count === 1 ? "" : "s"} will be opened.
        </p>
      ) : null}
    </div>
  );
}
