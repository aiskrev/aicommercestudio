// Derives the app icon, adaptive icon and splash image from the approved logo. The logo itself is only
// scaled and placed on the brand background, never redrawn. Needed again only if the owner changes the logo:
//   npm i --no-save sharp && node scripts/make-assets.mjs
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const sharp = createRequire(process.env.SHARP_FROM ?? import.meta.url)("sharp");
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const logo = path.join(root, "../web/src/assets/brand/logo-mark.webp");
const PAGE = "#0b0c0e";

async function place(file, canvas, size, background) {
  const mark = await sharp(logo).resize(size, size, { kernel: "lanczos3" }).png().toBuffer();
  const image = sharp({ create: { width: canvas, height: canvas, channels: 4, background: background ?? { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: mark, gravity: "centre" }]);
  // The App Store refuses an icon with an alpha channel.
  await (background ? image.flatten({ background }).removeAlpha() : image).png({ compressionLevel: 9 }).toFile(path.join(root, file));
}
mkdirSync(path.join(root, "assets"), { recursive: true });
await place("assets/icon.png", 1024, 900, PAGE);
// Launchers may crop the foreground to a circle of 66 of 108 units: the whole logo stays inside its square.
await place("assets/adaptive-foreground.png", 1024, 600);
await place("assets/splash.png", 512, 512);

// Google Play listing graphics (release/mobile/google): 512 px icon and 1024 x 500 feature graphic without alpha.
const store = path.join(root, "../../release/mobile/google/graphics");
mkdirSync(store, { recursive: true });
await sharp(path.join(root, "assets/icon.png")).resize(512, 512, { kernel: "lanczos3" }).ensureAlpha().png({ compressionLevel: 9 }).toFile(path.join(store, "icon-512.png"));
const mark = await sharp(logo).resize(400, 400, { kernel: "lanczos3" }).png().toBuffer();
await sharp({ create: { width: 1024, height: 500, channels: 3, background: PAGE } }).composite([{ input: mark, gravity: "centre" }]).flatten({ background: PAGE }).removeAlpha().png({ compressionLevel: 9 }).toFile(path.join(store, "feature-1024x500.png"));
