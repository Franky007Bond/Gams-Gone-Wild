import type { FavoriteView } from "@/domain/motivation";
import { readOwnFavorites } from "@/server/motivation/commands";
import { FavoritesList } from "@/ui/motivation/FavoritesList";
import { MotivationExperience } from "@/ui/motivation/MotivationExperience";
import { SuggestForm } from "@/ui/motivation/SuggestForm";
import { text } from "@/ui/text";
import {
  favoriteAction,
  removeFavoriteAction,
  reportVideoAction,
  requestMotivationAction,
  suggestAction,
} from "./actions";

export const metadata = { title: text.motivation.title };

// The saved items failing to load must not hide the motivation flow itself.
async function attempt<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

// No item is chosen on load: the member asks for one, with or without a mood (FR-7.3). So loading
// the page reads no motivation content and counts nothing.
export default async function MotivationPage() {
  const favorites = await attempt<FavoriteView[]>(readOwnFavorites);
  return (
    <div className="gw-stack">
      <h1>{text.motivation.title}</h1>
      <MotivationExperience
        actions={{
          request: requestMotivationAction,
          favorite: favoriteAction,
          report: reportVideoAction,
        }}
      />
      <section className="gw-stack" aria-labelledby="favorites-title">
        <h2 id="favorites-title">{text.motivation.favorites.title}</h2>
        {favorites ? (
          <FavoritesList items={favorites} removeAction={removeFavoriteAction} />
        ) : (
          <p className="gw-message" role="status">
            {text.motivation.favorites.loading}
          </p>
        )}
      </section>
      <SuggestForm action={suggestAction} />
    </div>
  );
}
