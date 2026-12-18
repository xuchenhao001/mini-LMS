import type { ReactNode } from "react";
import { ExternalLink as ExternalLinkIcon } from "lucide-react";

import { cn } from "@/lib/utils";

type ExternalLinkProps = {
  href: string;
  children: ReactNode;
  className?: string;
  /** Extra screen-reader context appended after the visible link text. */
  srHint?: string;
};

/**
 * External links open in the same tab by default, so the browser back button
 * behaves as expected and no `target="_blank"` tabnabbing protection is needed.
 */
export function ExternalLink({
  href,
  children,
  className,
  srHint,
}: ExternalLinkProps) {
  return (
    <a href={href} className={cn("inline-flex items-center gap-1.5", className)}>
      {children}
      <ExternalLinkIcon className="size-3.5 shrink-0" aria-hidden="true" />
      {srHint ? <span className="sr-only">{srHint}</span> : null}
    </a>
  );
}
