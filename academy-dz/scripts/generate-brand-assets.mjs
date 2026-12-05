#!/usr/bin/env node
/**
 * Renders the app icons and the social-share image from the logo mark
 * (src/components/brand/logo.tsx), with the browser Playwright already uses.
 *
 *   node scripts/generate-brand-assets.mjs
 *
 * Writes:
 *   src/app/icon.svg                       browser tab icon (vector)
 *   src/app/apple-icon.png                 iPhone / iPad home screen, 180×180
 *   public/icons/icon-192.png, icon-512.png    Android install icons
 *   public/icons/maskable-512.png          Android adaptive icon (safe zone)
 *   src/app/[locale]/opengraph-image.png   link preview (WhatsApp, Facebook…), 1200×630
 *   src/app/[locale]/twitter-image.png     same image for X / Twitter
 * Run it again after changing the logo, and commit the files.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = new URL("..", import.meta.url).pathname;
const out = (p) => {
  const file = join(root, p);
  mkdirSync(dirname(file), { recursive: true });
  return file;
};

// The mark, same drawing as <LogoMark /> (40×40 grid).
const markPaths = `
  <path d="M0 13.5h40M0 26.5h40M13.5 0v40M26.5 0v40" stroke="#ffffff" stroke-opacity=".12" stroke-width="1"/>
  <path d="M9 4v32" stroke="#ff4d6a" stroke-width="1.6" stroke-linecap="round"/>
  <path d="M24.5 9.5 33 30H16z" fill="none" stroke="#ffffff" stroke-width="3.2" stroke-linejoin="round"/>`;
const roundedMark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="10" fill="#2547b8"/>${markPaths}</svg>`;
// Full-bleed square: the launcher applies its own mask (circle, squircle…).
const squareMark = (scale) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#2547b8"/><g transform="translate(20 20) scale(${scale}) translate(-20 -20)">${markPaths}</g></svg>`;

writeFileSync(out("src/app/icon.svg"), roundedMark + "\n");

const fonts = join(root, "node_modules/@fontsource");
const fontFace = (family, file, weight) =>
  `@font-face{font-family:"${family}";src:url("${pathToFileURL(join(fonts, file)).href}") format("woff2");font-weight:${weight};}`;
const css = [
  fontFace("Plex", "ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-arabic-400-normal.woff2", 400),
  fontFace("Plex", "ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-400-normal.woff2", 400),
  fontFace("Plex", "ibm-plex-sans-arabic/files/ibm-plex-sans-arabic-latin-700-normal.woff2", 700),
  fontFace("Kufi", "../@fontsource-variable/noto-kufi-arabic/files/noto-kufi-arabic-arabic-wght-normal.woff2", "100 900"),
].join("");

const browser = await chromium.launch();
async function render(html, width, height, file, transparent = false) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html><head><style>${css}html,body{margin:0;width:${width}px;height:${height}px;overflow:hidden;background:transparent}</style></head><body>${html}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out(file), omitBackground: transparent });
  await page.close();
}
const img = (svg, size) => `<img src="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}" width="${size}" height="${size}" style="display:block">`;

await render(img(squareMark(1), 180), 180, 180, "src/app/apple-icon.png");
await render(img(roundedMark, 192), 192, 192, "public/icons/icon-192.png", true);
await render(img(roundedMark, 512), 512, 512, "public/icons/icon-512.png", true);
// Keep the drawing inside the central 80% circle that every mask preserves.
await render(img(squareMark(0.72), 512), 512, 512, "public/icons/maskable-512.png");

await render(
  `<div dir="rtl" style="position:relative;width:1200px;height:630px;background:#ffffff;
      background-image:linear-gradient(#e7ecf8 1px,transparent 1px),linear-gradient(90deg,#e7ecf8 1px,transparent 1px);
      background-size:30px 30px;font-family:Plex,sans-serif;color:#0f1a3a">
    <div style="position:absolute;inset-block:0;inset-inline-start:96px;width:3px;background:#d21034;opacity:.75"></div>
    <div style="position:absolute;inset-inline-start:150px;inset-inline-end:90px;top:120px;display:flex;align-items:center;gap:56px">
      <div style="flex:1">
        <div dir="ltr" style="text-align:right;font-weight:700;font-size:44px;letter-spacing:-0.5px">ACADEMY <span style="color:#d21034">DZ</span></div>
        <div style="font-family:Kufi,sans-serif;font-weight:700;font-size:64px;line-height:1.35;margin-top:18px">منصة الرياضيات والفيزياء</div>
        <div style="font-size:34px;line-height:1.6;margin-top:18px;color:#3b4a6b">من السنة الأولى متوسط إلى البكالوريا<br>تحضير شهادتي التعليم المتوسط والبكالوريا</div>
      </div>
      ${img(roundedMark, 260)}
    </div>
  </div>`,
  1200,
  630,
  "src/app/[locale]/opengraph-image.png",
);
// No final newline: the text is copied as-is into og:image:alt.
const alt = "ACADEMY DZ — منصة الرياضيات والفيزياء، من السنة الأولى متوسط إلى البكالوريا";
writeFileSync(out("src/app/[locale]/opengraph-image.alt.txt"), alt);
copyFileSync(out("src/app/[locale]/opengraph-image.png"), out("src/app/[locale]/twitter-image.png"));
writeFileSync(out("src/app/[locale]/twitter-image.alt.txt"), alt);
await browser.close();
console.log("Brand assets written.");
