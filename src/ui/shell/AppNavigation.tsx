"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { text } from "@/ui/text";
import { Icon } from "./Icon";
import {
  isActive,
  logAction,
  phoneBarItems,
  sidebarItems,
  visibleItems,
  type NavItem,
} from "./navigation";

// Presentation only. `isOrganizer` only decides whether the Organizer entry is listed; the
// server still authorizes every Organizer route and command (SC-001).
export function AppNavigation({ isOrganizer }: { isOrganizer: boolean }) {
  const pathname = usePathname() ?? "/";
  return (
    <>
      <PhoneBar pathname={pathname} isOrganizer={isOrganizer} />
      <Sidebar pathname={pathname} isOrganizer={isOrganizer} />
    </>
  );
}

function current(pathname: string, item: NavItem) {
  return isActive(pathname, item) ? ("page" as const) : undefined;
}

function PhoneBar({ pathname, isOrganizer }: { pathname: string; isOrganizer: boolean }) {
  return (
    <nav className="gw-bottom-nav" aria-label={text.nav.label} data-nav="phone">
      <ul>
        {visibleItems(phoneBarItems, isOrganizer).map((item) => {
          const isLog = item.id === logAction.id;
          return (
            <li key={item.id}>
              <Link
                href={item.href}
                className={isLog ? "gw-nav-link gw-log-action" : "gw-nav-link"}
                aria-current={current(pathname, item)}
                aria-label={isLog ? text.nav.logActivity : undefined}
              >
                <Icon name={item.icon} size={isLog ? 32 : 24} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Sidebar({ pathname, isOrganizer }: { pathname: string; isOrganizer: boolean }) {
  return (
    <nav className="gw-sidebar" aria-label={text.nav.label} data-nav="desktop">
      <Link href="/" className="gw-sidebar-brand">
        <Image src="/icons/icon.svg" alt="" width={40} height={40} unoptimized />
        <span>{text.appName}</span>
      </Link>
      <Link
        href={logAction.href}
        className="gw-button gw-button--primary"
        aria-current={current(pathname, logAction)}
      >
        <Icon name="plus" size={20} />
        <span>{text.nav.logActivity}</span>
      </Link>
      <ul>
        {visibleItems(sidebarItems, isOrganizer).map((item) => (
          <li key={item.id}>
            <Link href={item.href} className="gw-nav-link" aria-current={current(pathname, item)}>
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
