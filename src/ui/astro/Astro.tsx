import { text } from "@/ui/text";

export type AstroSize = "sm" | "md" | "lg";

// The single, swappable Astro component (FR-12.7): every Astro appearance renders through it.
// Official artwork is DEFERRED (DQ-1), so this draws the neutral placeholder the design
// requires: a simple friendly shape labelled "Astro". It deliberately copies no existing
// character. When approved artwork exists, replace the body of this component only; callers
// pass just `alt` and `size`.
export function Astro({ alt = text.astro.alt, size = "md" }: { alt?: string; size?: AstroSize }) {
  return (
    <span
      className={`gw-astro gw-astro--${size}`}
      role="img"
      aria-label={alt}
      data-astro="placeholder"
    >
      <svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">
        <rect className="gw-astro-body" x="6" y="10" width="52" height="46" rx="23" />
        <circle className="gw-astro-cheek" cx="18" cy="38" r="5" />
        <circle className="gw-astro-cheek" cx="46" cy="38" r="5" />
        <path className="gw-astro-detail" d="M23 30h.01M41 30h.01" />
        <path className="gw-astro-detail" d="M25 40c4 4 10 4 14 0" />
      </svg>
      <span aria-hidden="true">{text.astro.name}</span>
    </span>
  );
}
