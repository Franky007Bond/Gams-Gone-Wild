import type { MetadataRoute } from "next";
import { text } from "@/ui/text";

// Installable web app manifest. Installation only: version 1 has no offline mode and no push
// notifications (NFR-4.10), so there is no service worker and no related manifest member.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: text.appName,
    short_name: "Gams",
    description:
      "A training companion for a hiking group preparing for a multi-day Dolomites trek.",
    lang: "en",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#fff8f2",
    theme_color: "#0b3c49",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
      { src: "/icons/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
