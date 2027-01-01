import type { Metadata } from "next";
import { JsonLd } from "@/components/seo/json-ld";
import { site } from "@/lib/site";
import { storeLd } from "@/lib/seo/structured-data";
import { siteUrl } from "@/lib/site-url";
import { getCollections, getListing } from "@/modules/catalog/api";
import { ProductRail } from "@/modules/catalog/components/product-rail";
import { DEFAULT_FILTERS } from "@/modules/catalog/lib/filters";
import {
  BrandMarquee,
  CenteredHeading,
  StandardSection,
  StorySection,
} from "@/modules/home/components/brand-sections";
import { getHomeSlides } from "@/modules/home/api";
import { CategoryTiles } from "@/modules/home/components/category-tiles";
import { Hero } from "@/modules/home/components/hero";
import { HomeSlider } from "@/modules/home/components/home-slider";

export const metadata: Metadata = {
  title: { absolute: site.homeTitle },
  alternates: { canonical: "/" },
};

/** How many products each rail on the landing page shows. */
const RAIL = 12;

/**
 * The landing page, top to bottom: hero banner, later home slides, best
 * sellers, categories, new arrivals, the brand strip, the standard, and
 * the story. The first slide that is on is the hero: picture, title, and
 * line of copy.
 */
export default async function LandingPage() {
  const [featured, newest, collections, slides] = await Promise.all([
    getListing(null, { ...DEFAULT_FILTERS, featured: true }),
    getListing(null, DEFAULT_FILTERS),
    getCollections(),
    getHomeSlides(),
  ]);
  const newArrivals = (newest?.data.products ?? []).slice(0, RAIL);
  // Topped up with the newest tees while too few are featured.
  const heroSlide = slides[0];
  const laterSlides = slides.slice(1);
  const bestSellers = [
    ...new Map(
      [...(featured?.data.products ?? []), ...newArrivals].map(
        (product) => [product.id, product] as const,
      ),
    ).values(),
  ].slice(0, RAIL);

  return (
    <div className="space-y-20 pb-20 sm:space-y-28 sm:pb-28">
      <JsonLd data={storeLd(siteUrl())} />
      <Hero
        image={heroSlide?.image}
        alt={heroSlide?.title}
        title={heroSlide?.title}
        body={heroSlide?.body}
      />

      {laterSlides.length > 0 && <HomeSlider slides={laterSlides} />}

      {bestSellers.length > 0 && (
        <section className="container-page">
          <CenteredHeading
            title={site.picks.title}
            subtitle={site.picks.subtitle}
            href={site.picks.href}
          />
          <ProductRail products={bestSellers} label={site.picks.title} />
        </section>
      )}

      {collections.length > 0 && (
        <section className="container-page" aria-label={site.categories.title}>
          <CenteredHeading title={site.categories.title} />
          <CategoryTiles collections={collections} />
        </section>
      )}

      {newArrivals.length > 0 && (
        <section className="container-page">
          <CenteredHeading
            title={site.newest.title}
            subtitle={site.newest.subtitle}
            href={site.newest.href}
          />
          <ProductRail products={newArrivals} label={site.newest.title} />
        </section>
      )}

      <BrandMarquee />
      <StandardSection />
      <StorySection />
    </div>
  );
}
