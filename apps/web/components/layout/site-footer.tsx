import Link from "next/link";
import {
  FacebookLogoIcon,
  InstagramLogoIcon,
  TiktokLogoIcon,
} from "@phosphor-icons/react/ssr";
import { Reveal } from "@/components/motion/reveal";
import { accountOf } from "@/lib/auth/redirect";
import { getSessionUser } from "@/lib/auth/session";
import { site } from "@/lib/site";
import { storeBusiness } from "@/lib/theme-server";
import { getCollections } from "@/modules/catalog/api";
import { AcceptedPayments } from "./accepted-payments";

const signedOutLinks = [
  { label: "Sign in", href: "/auth/login" },
  { label: "Create account", href: "/auth/register" },
];

const helpLinks = [
  { label: "Contact", href: "/contact" },
  { label: "Track an order", href: "/orders/track" },
  { label: "Shipping policy", href: "/shipping" },
  { label: "Returns & exchanges", href: "/returns" },
  { label: "Terms & conditions", href: "/terms" },
  { label: "Privacy policy", href: "/privacy" },
];

const socialLinks = [
  { label: "Instagram", href: site.social.instagram, Icon: InstagramLogoIcon },
  { label: "Facebook", href: site.social.facebook, Icon: FacebookLogoIcon },
  { label: "TikTok", href: site.social.tiktok, Icon: TiktokLogoIcon },
].filter((link) => link.href);

const signedInLinks = [
  { label: "Your account", href: "/account" },
  { label: "Orders", href: "/account/orders" },
  { label: "Wishlist", href: "/account/wishlist" },
  { label: "Your bag", href: "/cart" },
];

export async function SiteFooter() {
  const [roots, user, business] = await Promise.all([
    getCollections().catch(() => []),
    getSessionUser(),
    storeBusiness(),
  ]);
  const columns = [
    {
      title: "Shop",
      links: [
        { label: "Shop all", href: "/shop" },
        ...roots.map((c) => ({ label: c.name, href: `/categories/${c.slug}` })),
        { label: "Editor's picks", href: "/shop?featured=true" },
      ],
    },
    { title: "Help", links: helpLinks },
    {
      title: "Account",
      links: accountOf(user) ? signedInLinks : signedOutLinks,
    },
  ];

  return (
    <footer
      data-site-footer
      className="mt-24 border-t border-border bg-secondary/40"
    >
      <Reveal className="container-page grid grid-cols-3 gap-x-4 gap-y-12 py-16 md:grid-cols-[1.4fr_1fr_1fr_1fr] md:gap-12">
        <div className="col-span-3 max-w-sm space-y-4 md:col-span-1">
          <p className="display text-3xl">{site.tagline}.</p>
          <p className="text-sm text-muted-foreground">{site.description}</p>
          {socialLinks.length > 0 && (
            <ul className="flex gap-2 pt-2">
              {socialLinks.map(({ label, href, Icon }) => (
                <li key={label}>
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={label}
                    className="flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors duration-300 hover:border-primary hover:bg-primary hover:text-primary-foreground"
                  >
                    <Icon className="size-4" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
        {columns.map((column) => (
          <div key={column.title}>
            <p className="eyebrow mb-4">{column.title}</p>
            <ul className="space-y-2.5 text-[0.8125rem]">
              {column.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="link-underline transition-colors duration-300 hover:text-clay"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Reveal>

      <div className="container-page overflow-hidden pb-6">
        {/* The wordmark, one line, scaled to the page width. */}
        <p
          aria-hidden
          className="font-serif text-[clamp(2rem,5vw,4.5rem)] leading-[0.85] tracking-[-0.03em] whitespace-nowrap text-[color:var(--wordmark,var(--foreground))] select-none"
        >
          {site.name}
        </p>
      </div>

      <div className="border-t border-border">
        <div className="container-page flex flex-wrap items-center justify-between gap-4 py-5 pr-16 text-xs text-muted-foreground sm:pr-20">
          <span>
            © {new Date().getUTCFullYear()} {site.name}
            {business.business_name && business.business_name !== site.name
              ? ` · ${business.business_name}`
              : ""}
            {business.business_id ? ` · Y-tunnus ${business.business_id}` : ""}
          </span>
          <AcceptedPayments />
        </div>
      </div>
    </footer>
  );
}
