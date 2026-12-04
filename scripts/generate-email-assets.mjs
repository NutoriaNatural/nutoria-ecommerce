// Compatible email PNGs derived from the existing, unchanged official logo
// and the repository-native tracking icon. No AI generation or reconstruction.
import sharp from "sharp";
import { fileURLToPath } from "node:url";
const root = new URL("../", import.meta.url);
await sharp(fileURLToPath(new URL("assets/images/logo-nutoria-desktop.webp", root)))
  .resize({ width:840, withoutEnlargement:true })
  .png({ compressionLevel:9 })
  .toFile(fileURLToPath(new URL("assets/images/email-logo-nutoria.png", root)));
await sharp(fileURLToPath(new URL("assets/icons/email-tracking.svg", root)))
  .resize(48,48).png({ compressionLevel:9 })
  .toFile(fileURLToPath(new URL("assets/images/email-tracking-icon.png", root)));
