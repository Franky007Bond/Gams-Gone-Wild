// The member's saved motivation (FR-7.7), for the profile and the motivation page. Presentation
// only: the remove action comes in as a prop. Items show as text; a saved video is shown by its
// description only, so nothing external loads here (SC-008). Strings render as text (SC-010).
import type { FavoriteView } from "@/domain/motivation";
import { text } from "@/ui/text";

type RemoveAction = (itemId: string) => void | Promise<void>;

export function FavoritesList({
  items,
  removeAction,
}: {
  items: readonly FavoriteView[];
  removeAction: RemoveAction;
}) {
  const t = text.motivation.favorites;
  if (items.length === 0) return <p className="gw-hint">{t.empty}</p>;
  return (
    <ul className="gw-list">
      {items.map((item) => (
        <li key={item.id} className="gw-card gw-stack">
          <ul className="gw-tags">
            <li className="gw-tag">{text.motivation.kinds[item.kind]}</li>
          </ul>
          <p>{item.body}</p>
          {item.attribution ? <p className="gw-hint">{item.attribution}</p> : null}
          <form action={removeAction.bind(null, item.id)} className="gw-actions">
            <button type="submit" className="gw-button gw-button--tertiary">
              {t.remove}
            </button>
          </form>
        </li>
      ))}
    </ul>
  );
}
