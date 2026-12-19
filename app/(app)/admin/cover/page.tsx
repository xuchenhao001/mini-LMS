import type { Metadata } from "next";

import { CoverQueueManager } from "@/components/schedule/cover-queue-manager";
import { PERMISSIONS } from "@/lib/auth/permissions";
import { requireAnyPermission } from "@/lib/auth/session";
import {
  getCoverQueue,
  getReassignmentCandidates,
} from "@/lib/operations/server";

export const metadata: Metadata = {
  title: "Cover queue",
  description: "Assign replacement tutors to consultations needing cover.",
};

export default async function CoverQueuePage() {
  const { supabase } = await requireAnyPermission([
    PERMISSIONS.coverManage,
    PERMISSIONS.assignmentManage,
  ]);
  const queue = await getCoverQueue(supabase);
  const items = await Promise.all(
    queue.map(async (item) => ({
      item,
      candidates: await getReassignmentCandidates(supabase, item.consultation_id),
    })),
  );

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
          Open requests are sorted by session time. Only tutors who are active,
          available for the slot, not on leave and not already booked are offered
          as replacements; the database re-checks everything when you assign.
        </p>
      </header>

      <CoverQueueManager items={items} />
    </div>
  );
}
