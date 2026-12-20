"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import type { HomeSlide } from "@repo/types";
import { cn } from "@/lib/utils";

const AUTO_MS = 6000;

/**
 * The landing-page carousel: offer banners, custom-print notes, and similar
 * pictures the admin added. One slide fills the frame; several rotate, with
 * arrows and dots. A slide with a link is clickable as a whole.
 */
export function HomeSlider({ slides }: { slides: HomeSlide[] }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const count = slides.length;
  const slide = slides[index] ?? slides[0];

  useEffect(() => {
    if (count < 2 || paused) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(
      () => setIndex((i) => (i + 1) % count),
      AUTO_MS,
    );
    return () => window.clearInterval(id);
  }, [count, paused]);

  if (!slide) return null;

  function go(next: number) {
    setIndex((next + count) % count);
  }

  const frame = (
    <>
      <Image
        src={slide.image}
        alt={slide.title}
        fill
        sizes="100vw"
        preload={index === 0}
        className="object-cover"
      />
      <div className="absolute inset-0 bg-linear-to-t from-[oklch(0.1_0_0/0.7)] via-[oklch(0.1_0_0/0.15)] to-transparent" />
      <div className="absolute inset-x-0 bottom-0 container-page pb-10 text-[oklch(0.98_0_0)] sm:pb-12">
        <p className="display max-w-3xl text-3xl uppercase sm:text-5xl">
          {slide.title}
        </p>
        {slide.body && (
          <p className="mt-3 max-w-lg text-sm leading-relaxed opacity-85 sm:text-base">
            {slide.body}
          </p>
        )}
      </div>
    </>
  );

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Store highlights"
      className="relative h-[52svh] min-h-80 overflow-hidden bg-[oklch(0.12_0_0)] sm:h-[60svh]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={() => setPaused(false)}
    >
      {slide.href ? (
        slide.href.startsWith("/") ? (
          <Link href={slide.href} className="absolute inset-0">
            {frame}
          </Link>
        ) : (
          <a href={slide.href} className="absolute inset-0">
            {frame}
          </a>
        )
      ) : (
        <div className="absolute inset-0">{frame}</div>
      )}

      {count > 1 && (
        <>
          <button
            type="button"
            aria-label="Previous slide"
            onClick={() => go(index - 1)}
            className="absolute top-1/2 left-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-[oklch(0.1_0_0/0.45)] text-[oklch(0.98_0_0)] backdrop-blur-sm transition-colors hover:bg-[oklch(0.1_0_0/0.7)] sm:left-6"
          >
            <CaretLeftIcon className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Next slide"
            onClick={() => go(index + 1)}
            className="absolute top-1/2 right-3 z-10 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-[oklch(0.1_0_0/0.45)] text-[oklch(0.98_0_0)] backdrop-blur-sm transition-colors hover:bg-[oklch(0.1_0_0/0.7)] sm:right-6"
          >
            <CaretRightIcon className="size-5" />
          </button>
          <div className="absolute bottom-4 left-1/2 z-10 flex -translate-x-1/2 gap-2">
            {slides.map((item, i) => (
              <button
                key={item.id}
                type="button"
                aria-label={`Show slide ${i + 1}: ${item.title}`}
                aria-current={i === index}
                onClick={() => setIndex(i)}
                className={cn(
                  "h-1.5 rounded-full transition-all",
                  i === index
                    ? "w-6 bg-[oklch(0.98_0_0)]"
                    : "w-1.5 bg-[oklch(0.98_0_0/0.45)] hover:bg-[oklch(0.98_0_0/0.75)]",
                )}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
