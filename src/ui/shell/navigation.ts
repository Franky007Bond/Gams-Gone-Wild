import { text } from "@/ui/text";

// Navigation map: _docs/Project-Notes.md section 6.1. Presentation only; whether a route is
// permitted is enforced on the server, never by hiding a link (SC-001, SC-003).

export type IconName =
  | "home"
  | "progress"
  | "plus"
  | "motivation"
  | "more"
  | "feed"
  | "resources"
  | "profile"
  | "settings"
  | "organizer";

export interface NavItem {
  readonly id: string;
  readonly href: string;
  readonly label: string;
  readonly icon: IconName;
  readonly organizerOnly?: boolean;
  /** Extra routes that make this item the current one, for example the pages inside More. */
  readonly alsoActiveFor?: readonly string[];
}

const home: NavItem = { id: "home", href: "/", label: text.nav.home, icon: "home" };
const feed: NavItem = { id: "feed", href: "/feed", label: text.nav.feed, icon: "feed" };
const progress: NavItem = {
  id: "progress",
  href: "/progress",
  label: text.nav.progress,
  icon: "progress",
};
const motivation: NavItem = {
  id: "motivation",
  href: "/motivation",
  label: text.nav.motivation,
  icon: "motivation",
};
const resources: NavItem = {
  id: "resources",
  href: "/resources",
  label: text.nav.resources,
  icon: "resources",
};
const profile: NavItem = {
  id: "profile",
  href: "/profile",
  label: text.nav.profile,
  icon: "profile",
};
const settings: NavItem = {
  id: "settings",
  href: "/settings",
  label: text.nav.settings,
  icon: "settings",
};
const organizer: NavItem = {
  id: "organizer",
  href: "/organizer",
  label: text.nav.organizer,
  icon: "organizer",
  organizerOnly: true,
};

/** The Log action. The route is a placeholder owned by the activity-logging requirement. */
export const logAction: NavItem = {
  id: "log",
  href: "/log",
  label: text.nav.log,
  icon: "plus",
};

/** Pages reachable from the phone-only More entry. */
export const moreItems: readonly NavItem[] = [feed, resources, profile, settings, organizer];

const more: NavItem = {
  id: "more",
  href: "/more",
  label: text.nav.more,
  icon: "more",
  alsoActiveFor: moreItems.map((item) => item.href),
};

/** Phone bottom bar, left to right. Log is the centre entry (index 2). */
export const phoneBarItems: readonly NavItem[] = [home, progress, logAction, motivation, more];

/** Desktop sidebar, top to bottom. The prominent Log activity button sits above these. */
export const sidebarItems: readonly NavItem[] = [
  home,
  feed,
  progress,
  motivation,
  resources,
  profile,
  settings,
  organizer,
];

/** Organizer-only entries are omitted for everyone else. */
export function visibleItems(items: readonly NavItem[], isOrganizer: boolean): NavItem[] {
  return items.filter((item) => isOrganizer || !item.organizerOnly);
}

function matchesRoute(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function isActive(pathname: string, item: NavItem): boolean {
  if (matchesRoute(pathname, item.href)) return true;
  return (item.alsoActiveFor ?? []).some((href) => matchesRoute(pathname, href));
}
