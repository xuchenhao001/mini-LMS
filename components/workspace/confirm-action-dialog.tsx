"use client";

import type { ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/**
 * Shared confirmation surface for consequential workspace actions. The caller
 * owns the commit handler; this component keeps the dialog open and disables
 * both choices while the mutation is pending, then lets the caller close it.
 */
export function ConfirmActionDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  pendingLabel = "Saving…",
  pending = false,
  confirmDisabled = false,
  destructive = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children?: ReactNode;
  confirmLabel: string;
  pendingLabel?: string;
  pending?: boolean;
  confirmDisabled?: boolean;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next);
      }}
    >
      <AlertDialogContent className="max-w-[calc(100vw-2rem)] gap-0 rounded-[1.5rem] border border-brand-line bg-white p-0 text-brand-navy ring-brand-navy/10 sm:max-w-lg">
        <div className="p-6 pb-4">
          <AlertDialogHeader className="place-items-start gap-1.5 text-left">
            <AlertDialogTitle className="text-lg leading-snug font-extrabold tracking-[-0.02em] text-brand-navy">
              {title}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-left text-sm leading-relaxed text-brand-muted">
              {description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {children ? (
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-brand-navy">
              {children}
            </div>
          ) : null}
        </div>
        <AlertDialogFooter className="mx-0 mb-0 flex flex-row flex-wrap justify-end gap-2 rounded-b-[1.5rem] border-t border-brand-line/70 bg-brand-cream/45 px-6 py-4">
          <AlertDialogCancel
            size="sm"
            disabled={pending}
            className="border-brand-navy/15 bg-white"
          >
            Cancel
          </AlertDialogCancel>
          <Button
            type="button"
            size="sm"
            variant={destructive ? "destructive" : "default"}
            disabled={pending || confirmDisabled}
            onClick={() => void onConfirm()}
          >
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
