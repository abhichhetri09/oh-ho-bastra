// Store-wide copy and editorial imagery in one place, so rebranding or
// swapping the photography is a one-file change. Editorial photos live in
// public/editorial (credits in CREDITS.md there); product images are
// R2 uploads. What shipping costs is the admin's (Admin → Settings
// → Delivery): the copy that names it takes the store's rule.

import type { ShippingRule } from "@repo/types";
import { shippingSentence } from "./shipping";

const IMG = "/editorial";

export const site = {
  name: "OH : HO !! Bastra",
  // How people type the name into a search box; the punctuation gets dropped.
  alternateNames: ["Oh Ho Bastra", "OhHoBastra", "Ohho Bastra"],
  // The home page's title: the words people search for, then the name.
  homeTitle:
    "Heavyweight Cotton T-Shirts & Custom Printed Tees | OH : HO !! Bastra",
  // When the terms and privacy policy last changed (shown on both pages).
  // The seller's details live in Admin → Settings (storeBusiness).
  legalUpdated: "2026-11-01",
  // The footer's social links; one left "" is not shown.
  social: {
    instagram: "https://www.instagram.com/ohhobastra/",
    facebook: "https://www.facebook.com/ohhobastra",
    tiktok: "https://www.tiktok.com/@ohhobastra",
  },
  tagline: "Tees, and the ones we print for you",
  description:
    "Heavyweight cotton t-shirts in a few good colours, plus custom prints and text when you want something that isn't on the rack.",
  // The top banner's messages until an admin edits them (Admin → Settings),
  // and its fallback while the API can't be reached.
  announcement: [
    "Free shipping on orders over €60",
    "30-day returns on plain tees",
    "Custom prints: send your art or a line of type",
  ],
  // The landing page, top to bottom (app/(shop)/page.tsx). The hero's last
  // title line is the theme's emphasis.
  hero: {
    title: ["Not just tees.", "Your statement."],
    body: "Heavyweight essentials, original streetwear and custom prints made to stand out.",
    cta: { label: "Shop all", href: "/shop" },
    image: `${IMG}/tshirt.jpeg`,
    imageAlt: "Olive, white and black OH : HO !! Bastra tees on wooden hangers",
  },
  // The category tiles come from the store's own categories (the three
  // biggest with products); these photos stand in for one without any.
  tileImages: [
    `${IMG}/white-hanger.jpg`,
    `${IMG}/custom-text.jpg`,
    `${IMG}/black-mint-folded.jpg`,
  ],
  picks: {
    title: "Best sellers",
    subtitle: "The pieces everyone is wearing.",
    href: "/shop?featured=true",
  },
  newest: {
    title: "The pieces everyone's talking about. Find your next 'Bastra'.",
    subtitle: "Fresh from our imagination to your wardrobe.",
    href: "/shop",
  },
  categories: { title: "Shop by category" },
  // The scrolling brand strip between sections.
  marquee: [
    "BREAK THE ORDINARY",
    "ORIGINAL GRAPHICS",
    "WEAR YOUR IDENTITY",
    "SHOP OH:HO!!",
  ],
  // Four numbered promises (the "standard" section).
  standard: {
    title: "The Bastra standard",
    items: [
      {
        title: "The Silhouette",
        body: "Relaxed proportions, dropped shoulders and a modern oversized silhouette.",
      },
      {
        title: "The fabric",
        body: "Premium, 280 GSM cotton, built for structure, comfort and everyday wear.",
      },
      {
        title: "Art first",
        body: "Original ideas. Distinctive artwork. Every design made to stand apart.",
      },
      {
        title: "Made to last",
        body: "Quality you can feel. Designs you'll want to wear.",
      },
    ],
  },
  story: {
    eyebrow: "Our story",
    title: ["Thread that connects,", "Comfort."],
    body: "OHHO Bastra was built on a simple idea: clothing should have character. From heavyweight essentials to original artwork and custom prints, we create pieces that bring individuality to everyday wear. No unnecessary noise. No ordinary thinking. Just style that speaks for itself.",
    cta: { label: "Shop all", href: "/shop" },
    image: `${IMG}/black-mint-folded.jpg`,
  },
  shippingCopy: (shipping: ShippingRule) =>
    `${shippingSentence(shipping)} Orders ship in two to four working days. Plain tees can be returned within 30 days of delivery (return postage is yours); custom prints are made for you and can't be returned unless faulty.`,
  authImage: `${IMG}/white-hanger.jpg`,
  authImageAlt: "A plain white tee on a wooden hanger",
} as const;
