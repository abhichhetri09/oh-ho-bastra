import Image from "next/image";
import Link from "next/link";
import { Stagger, StaggerItem } from "@/components/motion/reveal";
import { site } from "@/lib/site";
import type { Collection } from "@/modules/catalog/api";

/**
 * Up to six square photo tiles into the store's categories: big rounded
 * corners and a soft drop shadow, a grey wash with a dark glow in the
 * middle, and the name centred over it in bold white caps with a shadow,
 * so it stays readable on a white product photo. Two a row on phones;
 * three a row on desktop, centred, so five sit as three and two.
 */
export function CategoryTiles({ collections }: { collections: Collection[] }) {
  return (
    <Stagger className="mx-auto flex max-w-[1100px] flex-wrap justify-center">
      {collections.slice(0, 6).map((tile, i) => (
        <StaggerItem key={tile.slug} className="w-1/2 p-1.5 md:w-1/3 md:p-3">
          <Link
            href={`/categories/${tile.slug}`}
            className="group relative block aspect-square overflow-hidden rounded-[20px] bg-surface shadow-[0_10px_28px_rgba(0,0,0,0.18)] outline-offset-4 focus-visible:outline-2 focus-visible:outline-ring md:rounded-[32px]"
          >
            <Image
              src={tile.image ?? site.tileImages[i % site.tileImages.length]!}
              alt=""
              fill
              sizes="(min-width: 768px) 360px, 50vw"
              className="object-cover transition-transform duration-[1200ms] ease-out-expo group-hover:scale-[1.04]"
            />
            {/* Grey wash, plus a dark glow behind the name. */}
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_38%_at_50%_50%,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.28)_45%,rgba(0,0,0,0)_75%),rgba(40,40,40,0.28)]" />
            <h3 className="display absolute inset-0 flex items-center justify-center px-3 text-center text-lg font-bold text-white uppercase [text-shadow:0_1px_2px_rgba(0,0,0,0.95),0_2px_10px_rgba(0,0,0,0.85),0_0_22px_rgba(0,0,0,0.7)] sm:text-2xl md:text-3xl">
              {tile.name}
            </h3>
          </Link>
        </StaggerItem>
      ))}
    </Stagger>
  );
}
