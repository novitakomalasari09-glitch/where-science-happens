import type { MetadataRoute } from "next";

// Web app manifest: home-screen / in-app browsers use our globe icon and the app's paper background.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Where Science Happens",
    short_name: "Where Science Happens",
    description:
      "Ask where, who leads and how research on any topic has changed: interactive maps and charts from OpenAlex open data.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f7fa",
    theme_color: "#f7f7fa",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
