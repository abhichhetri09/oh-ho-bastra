"use client";

import Image from "next/image";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";
import { useStoreLogo } from "@/providers/brand-provider";
import { LOGO_ASPECT, LOGO_SRC } from "./logo";

const LOGO_MASK = {
  maskImage: `url(${LOGO_SRC})`,
  WebkitMaskImage: `url(${LOGO_SRC})`,
  maskSize: "contain",
  WebkitMaskSize: "contain",
  maskRepeat: "no-repeat",
  WebkitMaskRepeat: "no-repeat",
  maskPosition: "center",
  WebkitMaskPosition: "center",
} as const;

/**
 * The official wordmark, drawn in the surrounding text colour so it reads
 * on both light and dark headers.
 */
export function BuiltInLogo({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label={site.name}
      className={cn(
        "inline-block h-[1.45em] bg-current align-middle",
        className,
      )}
      style={{ ...LOGO_MASK, width: `calc(1.45em * ${LOGO_ASPECT})` }}
    />
  );
}

/**
 * The store's brand wherever it heads a page: the admin's uploaded logo, or
 * the official wordmark. Sized by the surrounding font size, so each
 * header keeps its own scale.
 */
export function Brand({ className }: { className?: string }) {
  const logo = useStoreLogo();
  if (logo) {
    return (
      <Image
        src={logo}
        alt={site.name}
        width={320}
        height={80}
        priority
        className={cn(
          "inline-block h-[1.1em] w-auto max-w-[10em] object-contain align-middle",
          className,
        )}
      />
    );
  }
  return <BuiltInLogo className={className} />;
}
