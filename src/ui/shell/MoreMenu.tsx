import Link from "next/link";
import { text } from "@/ui/text";
import { Icon } from "./Icon";
import { moreItems, visibleItems } from "./navigation";

// Phone-only overflow page (Project-Notes 6.1): the entries that do not fit the bottom bar.
export function MoreMenu({ isOrganizer = false }: { isOrganizer?: boolean }) {
  return (
    <>
      <h1>{text.more.title}</h1>
      <ul className="gw-more-list">
        {visibleItems(moreItems, isOrganizer).map((item) => (
          <li key={item.id}>
            <Link href={item.href} className="gw-nav-link">
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
