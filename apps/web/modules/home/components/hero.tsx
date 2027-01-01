import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { site } from "@/lib/site";

/**
 * The landing hero: a full-bleed photo that settles in from a slight zoom,
 * with a big uppercase headline rising in line by line over its shaded
 * foot. Everything animates with CSS so it plays on first paint, before
 * hydration; the image only animates transform, so it doesn't delay the
 * LCP. The whole banner links to the shop, as a campaign banner does.
 * A home slide supplies the picture, title, and line of copy. With none,
 * the default t-shirt photo and store headline stay.
 */
export function Hero({
  image,
  alt,
  title,
  body,
}: {
  /** The current home-slide picture. Left out, the default t-shirt photo. */
  image?: string;
  alt?: string;
  /** The current home-slide title. Left out, the store headline. */
  title?: string;
  /** The current home-slide line of copy. Null hides the line. */
  body?: string | null;
}) {
  const { hero } = site;
  const lines = title ? [title] : hero.title;
  const copy = title ? body : hero.body;
  return (
    <section className="relative h-[78svh] min-h-112 overflow-hidden bg-[oklch(0.12_0_0)] sm:h-[86svh]">
      <Image
        src={image ?? hero.image}
        alt={alt ?? hero.imageAlt}
        fill
        preload
        sizes="100vw"
        className="animate-[hero-settle_2.4s_var(--ease-out-expo)_both] object-cover"
      />
      {/* Fixed dark shade and light text: legible over any photo. */}
      <div className="absolute inset-0 bg-linear-to-t from-[oklch(0.1_0_0/0.75)] via-[oklch(0.1_0_0/0.15)] to-transparent" />
      <div className="absolute inset-x-0 bottom-0 container-page pb-10 text-[oklch(0.98_0_0)] sm:pb-16">
        <h1 className="display text-[clamp(2.75rem,8vw,7.5rem)] uppercase">
          {lines.map((line, i) => (
            <span key={line} className="block overflow-hidden pb-[0.06em]">
              <span
                className="animate-rise block"
                style={{ "--i": i + 1 } as React.CSSProperties}
              >
                {i === lines.length - 1 && lines.length > 1 ? (
                  <span className="text-primary">{line}</span>
                ) : (
                  line
                )}
              </span>
            </span>
          ))}
        </h1>
        <div
          className="animate-rise mt-6 flex flex-wrap items-center justify-between gap-6"
          style={{ "--i": 5 } as React.CSSProperties}
        >
          {copy ? (
            <p className="max-w-2xl text-sm leading-relaxed opacity-85 sm:text-base">
              {copy}
            </p>
          ) : (
            <span />
          )}
          <Link
            href={hero.cta.href}
            className="group inline-flex h-12 items-center gap-3 rounded-control bg-primary px-7 font-mono text-xs font-medium tracking-[0.16em] text-primary-foreground uppercase transition-colors duration-300 hover:bg-[oklch(0.98_0_0)] hover:text-[oklch(0.12_0_0)]"
          >
            {hero.cta.label}
            <ArrowRightIcon className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </section>
  );
}
