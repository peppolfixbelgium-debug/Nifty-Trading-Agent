import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { installPromptDismissed, isIosSafari, shouldOfferInstall } from "../src/lib/pwa";
// @ts-expect-error plain .mjs build script without type declarations
import { drawIconPng, ICON_FILES } from "../scripts/generate-pwa-icons.mjs";

const manifest = JSON.parse(readFileSync(new URL("../public/manifest.webmanifest", import.meta.url), "utf8"));
const serviceWorker = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");

test("manifest meets Chrome installability shape", () => {
  assert.equal(manifest.name, "Nifty Intelligence");
  assert.ok(manifest.short_name);
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.start_url.startsWith("/"));
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.lang, "en-IN");
  assert.match(manifest.theme_color, /^#[0-9a-f]{6}$/i);
  assert.match(manifest.background_color, /^#[0-9a-f]{6}$/i);
  const png = manifest.icons.filter((icon: { type: string }) => icon.type === "image/png");
  const anySizes = png.filter((i: { purpose: string }) => i.purpose === "any").map((i: { sizes: string }) => i.sizes);
  const maskableSizes = png.filter((i: { purpose: string }) => i.purpose === "maskable").map((i: { sizes: string }) => i.sizes);
  assert.ok(anySizes.includes("192x192") && anySizes.includes("512x512"), "any-purpose 192+512 PNG icons");
  assert.ok(maskableSizes.includes("512x512"), "maskable 512 PNG icon");
});

test("generated icons are real PNGs at the declared sizes", () => {
  for (const icon of ICON_FILES as Array<{ file: string; size: number; maskable: boolean }>) {
    const png: Buffer = drawIconPng(icon.size, icon);
    assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${icon.file} PNG signature`);
    assert.equal(png.readUInt32BE(16), icon.size, `${icon.file} width`);
    assert.equal(png.readUInt32BE(20), icon.size, `${icon.file} height`);
    assert.ok(png.length > 1000, `${icon.file} is not a blank image`);
  }
});

test("service worker never caches market data", () => {
  assert.match(serviceWorker, /startsWith\("\/api\/"\)/);
  const apiBranch = serviceWorker.slice(serviceWorker.indexOf('"/api/"'), serviceWorker.indexOf('"/api/"') + 200);
  assert.match(apiBranch, /fetch\(request\)/);
  assert.doesNotMatch(apiBranch, /caches\.(open|put|match)/);
  assert.match(serviceWorker, /request\.mode === "navigate"/);
  assert.match(serviceWorker, /SKIP_WAITING/);
  assert.match(serviceWorker, /caches\.delete/); // old versions purged on activate
});

test("index.html carries install metadata", () => {
  assert.match(indexHtml, /rel="manifest"/);
  assert.match(indexHtml, /apple-touch-icon" href="\/icons\/apple-touch-icon\.png"/);
  assert.match(indexHtml, /viewport-fit=cover/);
  assert.match(indexHtml, /apple-mobile-web-app-capable/);
  assert.equal((indexHtml.match(/name="theme-color"/g) ?? []).length, 2); // dark + light schemes
});

test("install offer logic respects standalone, platform and dismissal", () => {
  const now = 1_700_000_000_000;
  assert.equal(shouldOfferInstall({ standalone: true, hasDeferredPrompt: true, iosSafari: false, dismissedAt: null, now }), false);
  assert.equal(shouldOfferInstall({ standalone: false, hasDeferredPrompt: true, iosSafari: false, dismissedAt: null, now }), true);
  assert.equal(shouldOfferInstall({ standalone: false, hasDeferredPrompt: false, iosSafari: true, dismissedAt: null, now }), true);
  assert.equal(shouldOfferInstall({ standalone: false, hasDeferredPrompt: false, iosSafari: false, dismissedAt: null, now }), false);
  assert.equal(shouldOfferInstall({ standalone: false, hasDeferredPrompt: true, iosSafari: false, dismissedAt: now - 1000, now }), false);
  assert.equal(shouldOfferInstall({ standalone: false, hasDeferredPrompt: true, iosSafari: false, dismissedAt: now - 31 * 86400000, now }), true);
  assert.equal(installPromptDismissed(null, now), false);
  assert.equal(isIosSafari("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1"), true);
  assert.equal(isIosSafari("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"), false);
});
