import type { MetadataRoute } from "next";

/**
 * Lets phones install the platform like an app ("Add to home screen" /
 * "Install app" in Chrome on Android). Opens on the dashboard: signed-out
 * visitors are sent to the login page first.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "ACADEMY DZ — منصة الرياضيات والفيزياء",
    short_name: "ACADEMY DZ",
    description: "منصة تعليمية جزائرية للرياضيات والعلوم الفيزيائية، من السنة الأولى متوسط إلى البكالوريا.",
    lang: "ar",
    dir: "rtl",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["education"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "الدورات", url: "/courses", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "لوحتي", url: "/dashboard", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
