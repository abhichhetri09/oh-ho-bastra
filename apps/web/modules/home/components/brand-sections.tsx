import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";
import { Reveal, Stagger, StaggerItem } from "@/components/motion/reveal";
import { site } from "@/lib/site";
import { cn } from "@/lib/utils";

/**
 * A centred section title in uppercase with a quiet line under it, and an
 * optional "View all" link: the storefront's section header.
 */
export function CenteredHeading({
  title,
  subtitle,
  href,
  className,
}: {
  title: string;
  subtitle?: string;
  href?: string;
  className?: string;
}) {
  return (
    <Reveal
      className={cn(
        "mb-8 flex flex-col items-center gap-3 text-center sm:mb-12",
        className,
      )}
    >
      <h2 className="display text-3xl uppercase sm:text-5xl">
        <AccentWord text={title} />
      </h2>
      <span aria-hidden className="h-1 w-12 bg-primary" />
      {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      {href && (
        <Link
          href={href}
          className="group mt-1 inline-flex items-center gap-2 font-mono text-[0.6875rem] tracking-[0.16em] text-clay uppercase"
        >
          <span className="link-underline">View all</span>
          <ArrowRightIcon className="size-3 transition-transform duration-300 group-hover:translate-x-1" />
        </Link>
      )}
    </Reveal>
  );
}

/**
 * A full-width strip of the brand line scrolling sideways in big type,
 * paused for reduced-motion users (the marquee utility handles that).
 * Decorative: the words are hidden from screen readers.
 */
export function BrandMarquee() {
  const words = Array.from({ length: 8 }, () => site.marquee).flat();
  return (
    <div
      aria-hidden
      className="overflow-hidden bg-primary py-4 text-primary-foreground sm:py-6"
    >
      <div className="animate-marquee flex w-max [animation-duration:100s]">
        {[0, 1].map((copy) => (
          <div key={copy} className="flex shrink-0 items-center">
            {words.map((word, i) => (
              <span
                key={`${copy}-${i}`}
                className="display flex items-center text-3xl uppercase sm:text-5xl"
              >
                <span className="px-6 sm:px-10">{word}</span>
                <span className="text-xl text-foreground sm:text-3xl">✦</span>
              </span>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Four numbered promises in a ruled grid, rising in one after another. */
export function StandardSection() {
  const { standard } = site;
  return (
    <section className="container-page">
      <CenteredHeading title={standard.title} />
      <Stagger className="grid border-t border-l border-border sm:grid-cols-2 lg:grid-cols-4">
        {standard.items.map((item, i) => (
          <StaggerItem
            key={item.title}
            className="group space-y-4 border-r border-b border-border p-6 shadow-[inset_0_3px_0_var(--primary)] transition-colors duration-500 hover:bg-primary hover:text-primary-foreground sm:p-8"
          >
            <p className="font-mono text-[0.6875rem] tracking-[0.16em] text-clay uppercase transition-colors duration-500 group-hover:text-primary-foreground">
              {String(i + 1).padStart(2, "0")} / {item.title}
            </p>
            <h3 className="display text-2xl uppercase">{item.title}</h3>
            <p className="text-sm leading-relaxed opacity-75">{item.body}</p>
          </StaggerItem>
        ))}
      </Stagger>
    </section>
  );
}

/** The brand story: a photo beside a big two-line statement and a button. */
export function StorySection() {
  const { story } = site;
  return (
    <section className="container-page grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <Reveal className="relative aspect-4/5 overflow-hidden rounded-media bg-surface">
        <Image
          src={story.image}
          alt=""
          fill
          sizes="(min-width: 1024px) 50vw, 100vw"
          className="object-cover transition-transform duration-[2000ms] ease-out-expo hover:scale-[1.04]"
        />
      </Reveal>
      <Reveal delay={0.15} className="space-y-6">
        <p className="eyebrow text-clay">{story.eyebrow}</p>
        <h2 className="display text-4xl uppercase sm:text-6xl">
          {story.title.map((line, i) => (
            <span
              key={line}
              className={cn(
                "block",
                i === story.title.length - 1 && "text-clay",
              )}
            >
              {line}
            </span>
          ))}
        </h2>
        <p className="max-w-md leading-relaxed text-muted-foreground">
          {story.body}
        </p>
        <Link
          href={story.cta.href}
          className="group inline-flex h-12 items-center gap-3 rounded-control bg-primary px-7 font-mono text-xs font-medium tracking-[0.16em] text-primary-foreground uppercase transition-opacity duration-300 hover:opacity-85"
        >
          {story.cta.label}
          <ArrowRightIcon className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
        </Link>
      </Reveal>
    </section>
  );
}

/**
 * The text with one of its words in the theme's accent (orange in Ember),
 * a different word from title to title. The pick comes from the text
 * itself, not Math.random, so the server and the browser agree and it
 * stays put between visits.
 */
const FILLER = new Set(["the", "a", "an", "by", "of", "and", "&", "for", "in"]);

export function AccentWord({ text }: { text: string }) {
  const words = text.trim().split(/\s+/);
  let hash = 0;
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  // Filler words ("the", "by", "&") never get the accent.
  const candidates = words
    .map((_, i) => i)
    .filter((i) => !FILLER.has(words[i]!.toLowerCase()));
  const pool = candidates.length > 0 ? candidates : words.map((_, i) => i);
  const pick = pool[hash % pool.length];
  return (
    <>
      {words.map((word, i) => (
        <span key={i} className={i === pick ? "text-clay" : undefined}>
          {word}
          {i < words.length - 1 && " "}
        </span>
      ))}
    </>
  );
}
