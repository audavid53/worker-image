import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Frontyr.ai",
    short_name: "Frontyr",
    description: "Visualize your prompt. Direct it before you hit generate.",
    start_url: "/studio",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f6faf0",
    theme_color: "#7ab82b",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
