import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * Demo brand lockup for the Contour Learning Hub mini-LMS. The mark is an
 * original set of contour lines, not a copy of Contour's production logo.
 */
export function BrandMark({
  className,
  tone = "navy",
}: {
  className?: string;
  tone?: "navy" | "cream";
}) {
  const tile = tone === "cream" ? "#fff9f1" : "#0c3166";
  const lineOne = tone === "cream" ? "#0c3166" : "#dcff3f";
  const lineTwo = tone === "cream" ? "#4d65ff" : "#fff9f1";
  const lineThree = tone === "cream" ? "#0c3166" : "#bdd8ff";

  return (
    <svg
      viewBox="0 0 40 40"
      aria-hidden="true"
      className={cn("size-9 shrink-0", className)}
    >
      <rect width="40" height="40" rx="12" fill={tile} />
      <path
        d="M8.5 14.5c5.5-4.2 14-5.4 22.5-3"
        fill="none"
        stroke={lineOne}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M8.5 21c6.7-4.2 14.8-4.8 22.5-2.4"
        fill="none"
        stroke={lineTwo}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M9 27.5c6.2-3.7 13.6-4.3 21-1.9"
        fill="none"
        stroke={lineThree}
        strokeWidth="4.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BrandLogo({
  href = "/",
  tone = "navy",
  className,
  showLabel = true,
}: {
  href?: string;
  tone?: "navy" | "cream";
  className?: string;
  showLabel?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "group inline-flex items-center gap-2.5 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        className,
      )}
    >
      <BrandMark
        tone={tone}
        className="transition-transform duration-300 group-hover:-rotate-3"
      />
      <span className="flex items-center gap-2">
        <span
          className={cn(
            "text-[1.45rem] leading-none font-extrabold tracking-[-0.045em]",
            tone === "cream" ? "text-brand-cream" : "text-brand-navy",
          )}
        >
          contour
        </span>
        {showLabel ? (
          <span
            className={cn(
              "hidden rounded-full px-2 py-1 text-[0.62rem] leading-none font-bold tracking-[0.08em] sm:inline-flex",
              tone === "cream"
                ? "bg-brand-cream/10 text-brand-cream"
                : "bg-brand-navy text-brand-cream",
            )}
          >
            Learning Hub
          </span>
        ) : null}
      </span>
      <span className="sr-only">
        {showLabel ? " home" : " Learning Hub home"}
      </span>
    </Link>
  );
}
