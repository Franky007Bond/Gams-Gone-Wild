import { Astro } from "./Astro";

// An Astro moment: the Astro figure beside a short message (DESIGN.md Components).
// The message is rendered as plain text, never as markup (SC-010).
export function AstroMoment({ message }: { message: string }) {
  return (
    <section className="gw-card gw-astro-moment">
      <Astro />
      <p>{message}</p>
    </section>
  );
}
