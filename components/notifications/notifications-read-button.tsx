"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { markNotificationsReadRequest } from "@/lib/operations/client";

export function NotificationsReadButton({ unreadCount }: { unreadCount: number }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function markRead() {
    if (pending) return;
    setPending(true);
    const result = await markNotificationsReadRequest();
    setPending(false);
    if (!result.ok) {
      toast.error(result.message);
      if (result.code === "unauthenticated") router.push("/login");
      return;
    }
    toast.success("Notifications marked as read.");
    router.refresh();
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="border-brand-navy/15 bg-white"
      disabled={pending || unreadCount === 0}
      onClick={() => void markRead()}
    >
      <CheckCheck className="size-4" aria-hidden="true" />
      {pending ? "Updating…" : "Mark all read"}
    </Button>
  );
}
