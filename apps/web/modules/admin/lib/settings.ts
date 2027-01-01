// Admin → Settings: its pages (the sub-navigation, each page's heading and
// the command palette's entries).

export type SettingsPageId =
  | "store"
  | "appearance"
  | "announcements"
  | "delivery"
  | "referrals"
  | "admins";

export type SettingsPage = {
  id: SettingsPageId;
  href: string;
  label: string;
  /** A few words under the label in the sub-navigation. */
  hint: string;
  /** One sentence under the page's heading. */
  description: string;
};

export const SETTINGS_PAGES: SettingsPage[] = [
  {
    id: "store",
    href: "/admin/settings/store",
    label: "Store details",
    hint: "Seller, Y-tunnus, contact",
    description:
      "Who's selling and how shoppers reach you, shown in the footer, contact page and legal pages.",
  },
  {
    id: "appearance",
    href: "/admin/settings/appearance",
    label: "Appearance",
    hint: "Theme, font and corners",
    description:
      "Colours, type and corners for the whole storefront. Choosing previews it here; save to show it to shoppers.",
  },
  {
    id: "announcements",
    href: "/admin/settings/announcements",
    label: "Announcement bar",
    hint: "Top banner messages",
    description:
      "Short messages that scroll across the top of every shop page, in order. Turn it off to hide it without losing them.",
  },
  {
    id: "delivery",
    href: "/admin/settings/delivery",
    label: "Delivery",
    hint: "Price, returns and product copy",
    description:
      "One price for every order, free from a total you choose, how many days a return can take, and the shipping and returns text on product pages. The threshold counts the bag after any discount code.",
  },
  {
    id: "referrals",
    href: "/admin/settings/referrals",
    label: "Referrals",
    hint: "Friend discount and credit",
    description:
      "What a referred friend gets off their first order, and the store credit the referrer earns. Referrals keep the rule they were made under.",
  },
  {
    id: "admins",
    href: "/admin/settings/admins",
    label: "Admins",
    hint: "Who can use the admin",
    description:
      "Every registered account. Make a shopper an admin, or remove an admin. They need to have signed up first.",
  },
];

export function settingsPage(id: SettingsPageId): SettingsPage {
  return SETTINGS_PAGES.find((page) => page.id === id)!;
}

/** Whether pathname is (inside) a settings page. */
export function isSettingsCurrent(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}
