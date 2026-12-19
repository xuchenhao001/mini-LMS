"use client";

import { useRef, useState } from "react";
import { Play } from "lucide-react";

export function DemoVideo({
  src,
  poster,
  durationLabel = "40-second",
}: {
  src: string;
  poster: string;
  durationLabel?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [started, setStarted] = useState(false);

  function handlePlay() {
    const video = videoRef.current;
    setStarted(true);
    if (!video) return;
    void video.play().catch(() => {
      // Native controls stay available if the browser blocks programmatic play.
    });
  }

  return (
    <div className="relative overflow-hidden rounded-[2rem] border border-brand-navy/10 bg-brand-navy shadow-[0_38px_80px_-46px_rgba(12,49,102,0.55)]">
      <video
        ref={videoRef}
        className="aspect-video h-auto w-full bg-brand-navy object-cover"
        controls={started}
        playsInline
        preload="metadata"
        poster={poster}
        width={1920}
        height={1080}
        aria-label={`Contour Learning Hub product demo: ${
          started ? "playing" : "poster frame"
        }. Shows one real booking from brief check to tutor-recorded outcome, student feedback and an admin follow-up.`}
      >
        <source src={src} type="video/mp4" />
        Your browser cannot play embedded video.{" "}
        <a href={src}>Download the demo video</a>.
      </video>

      {!started ? (
        <button
          type="button"
          onClick={handlePlay}
          aria-label={`Play the ${durationLabel} Contour Learning Hub demo`}
          className="group absolute inset-0 flex cursor-pointer items-center justify-center bg-brand-navy/15 transition-colors hover:bg-brand-navy/25 focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-lime/80 focus-visible:outline-none"
        >
          <span className="flex size-20 items-center justify-center rounded-full bg-brand-lime text-brand-navy shadow-[0_22px_48px_-22px_rgba(12,49,102,0.75)] transition-transform duration-200 group-hover:scale-105 group-active:translate-y-px sm:size-24">
            <Play className="ml-1 size-8 fill-current sm:size-9" aria-hidden="true" />
          </span>
          <span className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-full bg-brand-navy/95 px-4 py-2 text-xs font-bold text-brand-cream sm:bottom-6 sm:left-6 sm:text-sm">
            <span aria-hidden="true" className="size-2 rounded-full bg-brand-lime" />
            Watch the {durationLabel} demo
          </span>
        </button>
      ) : null}
    </div>
  );
}
