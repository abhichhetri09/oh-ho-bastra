"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  CaretRightIcon,
  ChatCircleTextIcon,
  EnvelopeSimpleIcon,
  GearSixIcon,
  HandshakeIcon,
  ImagesIcon,
  PackageIcon,
  ReceiptIcon,
  SignOutIcon,
  SquaresFourIcon,
  StackIcon,
  SlidersHorizontalIcon,
  TagIcon,
  TShirtIcon,
  TreeStructureIcon,
  UsersIcon,
  WalletIcon,
  type Icon,
} from "@phosphor-icons/react";
import type { AdminCounts } from "@repo/types";
import { initialsOf } from "@/components/layout/user-menu";
import { cn } from "@/lib/utils";
import { useLogout } from "@/modules/auth/hooks/mutations/use-logout";
import { useAuth } from "@/providers/auth-provider";
import { useAdminCounts } from "../queries";

type Badge = { count: number; label: string; urgent?: boolean };

type NavLink = {
  label: string;
  href: string;
  icon: Icon;
  badge?: (counts: AdminCounts) => Badge;
};

export const groups: { label: string; links: NavLink[] }[] = [
  {
    label: "Overview",
    links: [{ label: "Dashboard", href: "/admin", icon: SquaresFourIcon }],
  },
  {
    label: "Sales",
    links: [
      {
        label: "Orders",
        href: "/admin/orders",
        icon: ReceiptIcon,
        badge: (c) => ({ count: c.to_ship, label: "to ship" }),
      },
      { label: "Customers", href: "/admin/customers", icon: UsersIcon },
      { label: "Coupons", href: "/admin/coupons", icon: TagIcon },
      { label: "Referrals", href: "/admin/referrals", icon: HandshakeIcon },
      { label: "Store credit", href: "/admin/credit", icon: WalletIcon },
    ],
  },
  {
    label: "Catalog",
    links: [
      { label: "Products", href: "/admin/products", icon: PackageIcon },
      {
        label: "Inventory",
        href: "/admin/inventory",
        icon: StackIcon,
        badge: (c) => ({ count: c.out_of_stock, label: "under 4" }),
      },
      { label: "Blanks", href: "/admin/blanks", icon: TShirtIcon },
      {
        label: "Blank stock",
        href: "/admin/blanks/inventory",
        icon: StackIcon,
      },
      {
        label: "Options",
        href: "/admin/attributes",
        icon: SlidersHorizontalIcon,
      },
      {
        label: "Categories",
        href: "/admin/categories",
        icon: TreeStructureIcon,
      },
      { label: "Reviews", href: "/admin/reviews", icon: ChatCircleTextIcon },
    ],
  },
  {
    label: "Store",
    links: [
      {
        label: "Emails",
        href: "/admin/emails",
        icon: EnvelopeSimpleIcon,
        badge: (c) => ({
          count: c.failed_emails,
          label: "failed",
          urgent: true,
        }),
      },
      { label: "Home slides", href: "/admin/slides", icon: ImagesIcon },
      { label: "Settings", href: "/admin/settings", icon: GearSixIcon },
    ],
  },
];

const navHrefs = groups.flatMap((g) => g.links.map((l) => l.href));

function matchesHref(pathname: string, href: string): boolean {
  return href === "/admin"
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);
}

/** The longest matching nav link, so /admin/blanks/inventory is not also Blanks. */
function isCurrent(pathname: string, href: string): boolean {
  if (!matchesHref(pathname, href)) return false;
  return !navHrefs.some(
    (other) =>
      other !== href &&
      other.length > href.length &&
      matchesHref(pathname, other),
  );
}

/**
 * The admin sections in groups, for the sidebar and the mobile sheet. A
 * badge counts what's waiting in a section (orders to ship, sold-out
 * variants, failed emails).
 */
export function AdminNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const counts = useAdminCounts().data;
  return (
    <nav aria-label="Admin" className="flex flex-col gap-5">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="mb-1.5 px-4 font-mono text-[0.5625rem] tracking-[0.18em] text-muted-foreground/80 uppercase">
            {group.label}
          </p>
          <ul className="flex flex-col gap-0.5">
            {group.links.map(({ label, href, icon: LinkIcon, badge }) => {
              const b = counts && badge?.(counts);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={
                      isCurrent(pathname, href) ? "page" : undefined
                    }
                    className={cn(
                      "flex h-9 items-center gap-3 border-l-2 border-transparent px-4 text-[0.8125rem] text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-foreground",
                      "aria-[current=page]:border-foreground aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-foreground",
                    )}
                  >
                    <LinkIcon className="size-4" weight="light" />
                    {label}
                    {b && b.count > 0 && (
                      <span
                        className={cn(
                          "ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-mono text-[0.625rem] tabular-nums",
                          b.urgent
                            ? "bg-destructive text-white"
                            : "bg-foreground text-background",
                        )}
                      >
                        {b.count > 99 ? "99+" : b.count}
                        <span className="sr-only"> {b.label}</span>
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/**
 * Who is signed in, linking to their account page (the storefront's, where
 * the admin's own orders and profile live), with a way out.
 */
export function AdminAccount({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const user = useAuth((s) => s.user);
  const logout = useLogout();
  if (!user) return null;
  return (
    <div className="space-y-3">
      <Link
        href="/account"
        onClick={onNavigate}
        aria-current={isCurrent(pathname, "/account") ? "page" : undefined}
        className="flex items-center gap-3 border-l-2 border-transparent px-4 py-2 transition-colors hover:bg-sidebar-accent/60 aria-[current=page]:border-foreground aria-[current=page]:bg-sidebar-accent"
      >
        <span
          className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sidebar-primary font-mono text-[0.625rem] tracking-wider text-sidebar-primary-foreground"
          aria-hidden
        >
          {initialsOf(user.name)}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[0.8125rem]">{user.name}</span>
          <span className="block truncate text-xs text-muted-foreground">
            {user.email}
          </span>
        </span>
        <CaretRightIcon className="ml-auto size-3.5 shrink-0 text-muted-foreground" />
      </Link>
      <button
        type="button"
        onClick={() => logout.mutate()}
        disabled={logout.isPending}
        className="mx-4 inline-flex items-center gap-2 text-xs text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
      >
        <SignOutIcon className="size-3.5" />
        {logout.isPending ? "Signing out…" : "Sign out"}
      </button>
    </div>
  );
}
