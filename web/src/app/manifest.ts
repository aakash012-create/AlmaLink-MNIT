import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AlmaLink MNIT",
    short_name: "AlmaLink",
    description:
      "Independent student-built chat, reels, and community network for MNIT Jaipur students and alumni.",
    id: "/",
    scope: "/",
    start_url: "/messages",
    display: "standalone",
    background_color: "#FAF3EA",
    theme_color: "#B85C43",
    orientation: "portrait",
    icons: [
      {
        src: "/almalink-logo-120.png",
        sizes: "120x120",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/almalink-logo-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/almalink-logo-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/almalink-logo-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
