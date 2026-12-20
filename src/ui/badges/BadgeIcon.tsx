"use client";

// The badge picture from public/badges/<key>.png; falls back to _default.png, then to nothing.
import { useState } from "react";

const DEFAULT_ICON = "/badges/_default.png";

export function BadgeIcon({
  badgeKey,
  size,
  className,
}: {
  badgeKey: string;
  size: number;
  className?: string;
}) {
  const [source, setSource] = useState<string | null>(`/badges/${badgeKey}.png`);
  if (source === null) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={source}
      alt=""
      width={size}
      height={size}
      className={className}
      onError={() => setSource((current) => (current === DEFAULT_ICON ? null : DEFAULT_ICON))}
    />
  );
}
