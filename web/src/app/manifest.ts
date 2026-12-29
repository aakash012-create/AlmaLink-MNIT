import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "AlmaLink MNIT",
    short_name: "AlmaLink",
    description:
      "Independent student-built chat, reels, and community network for MNIT Jaipur students and alumni.",
    start_url: "/messages",
    display: "standalone",
    background_color: "#FAF3EA",
    theme_color: "#B85C43",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
