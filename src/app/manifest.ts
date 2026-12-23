import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SoWeBuild Sales CRM",
    short_name: "SWB CRM",
    description: "Sales calling queue and deal pipeline for sales.sowebuild.in",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#FAF8F5",
    theme_color: "#7C3AED",
    orientation: "portrait",
    icons: [
      {
        src: "/brand/icon.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/brand/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
