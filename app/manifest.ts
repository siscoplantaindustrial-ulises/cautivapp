import type { MetadataRoute } from "next";
import { currentBar } from "@/lib/brand/current";

export default function manifest(): MetadataRoute.Manifest {
  const { bar, theme, copy } = currentBar();
  return {
    id: "/",
    name: bar.nombre,
    short_name: bar.nombre,
    description: copy.marca.descripcion,
    lang: bar.idioma,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: theme.colores.noche.bg,
    theme_color: theme.colores.noche.bg,
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
