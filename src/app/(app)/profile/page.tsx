import type { FavoriteView } from "@/domain/motivation";
import { readOwnFavorites } from "@/server/motivation/commands";
import { FavoritesList } from "@/ui/motivation/FavoritesList";
import { text } from "@/ui/text";
import { removeFavoriteAction } from "../motivation/actions";

export const metadata = { title: text.profile.title };

// FR-7.7: saved motivation is reachable from the member's profile. Other profile content belongs
// to later requirements; this page lists only what the signed-in member saved themselves.
export default async function ProfilePage() {
  let favorites: FavoriteView[] | null;
  try {
    favorites = await readOwnFavorites();
  } catch {
    favorites = null;
  }
  return (
    <div className="gw-stack">
      <h1>{text.profile.title}</h1>
      <p>{text.profile.explain}</p>
      <section className="gw-stack" aria-labelledby="profile-favorites">
        <h2 id="profile-favorites">{text.motivation.favorites.title}</h2>
        {favorites ? (
          <FavoritesList items={favorites} removeAction={removeFavoriteAction} />
        ) : (
          <p className="gw-message" role="status">
            {text.motivation.favorites.loading}
          </p>
        )}
      </section>
    </div>
  );
}
