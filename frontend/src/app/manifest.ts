import type { MetadataRoute } from "next";

/** Web App Manifest: название и иконки при добавлении на главный экран (Android, PWA). Иконки — из public/branding. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "TezElon — объявления на карте города",
    short_name: "TezElon",
    description: "Цифровые объявления на реальных поверхностях города: остановках, стенах и стендах.",
    lang: "ru",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f2f8f4",
    theme_color: "#ffffff",
    icons: [
      { src: "/branding/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/branding/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/branding/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
