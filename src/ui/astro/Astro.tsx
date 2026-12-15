"use client";

import Image from "next/image";
import { useState } from "react";
import { type AstroPose, astroPoseSrc, fallbackAstroPose, resolveAstroPose } from "@/domain/astro";
import { text } from "@/ui/text";

export type AstroSize = "sm" | "md" | "lg";

// Rendered size in CSS pixels; the image optimizer serves versions that fit it (REQ-029).
const SIZE_PX: Record<AstroSize, number> = { sm: 48, md: 72, lg: 120 };

// The single, swappable Astro component (FR-12.7): every Astro appearance renders through it, as
// the delivered static pose artwork (DQ-1). Callers pass a pose key, a text alternative and a
// size. A missing or unknown pose shows `wave`; if the file cannot load, the closest pose is shown
// and the text alternative is kept.
export function Astro({
  pose,
  alt = text.astro.alt,
  size = "md",
}: {
  pose?: AstroPose | string;
  alt?: string;
  size?: AstroSize;
}) {
  const resolved = resolveAstroPose(pose);
  const [failedPose, setFailedPose] = useState<AstroPose | null>(null);
  const shown = failedPose === resolved ? fallbackAstroPose(resolved) : resolved;
  const px = SIZE_PX[size];

  return (
    <span className={`gw-astro gw-astro--${size}`}>
      <Image
        src={astroPoseSrc(shown)}
        alt={alt}
        className="gw-astro-img"
        width={px}
        height={px}
        onError={() => setFailedPose(resolved)}
      />
    </span>
  );
}
