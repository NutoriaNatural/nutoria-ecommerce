import { previewEmailGallery } from "../../lib/preview-email-gallery.mjs";

// This project does not expose Vercel system variables. For this fixed-data
// gallery only, also allow its already-existing, exact Preview branch alias.
// Never trust x-forwarded-host or accept arbitrary *.vercel.app deployments.
export const galleryPreviewHost = "nutoria-ecommerce-git-admin-modernization-5d6dcc-nutorianatural.vercel.app";

export default function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  response.setHeader("X-Content-Type-Options", "nosniff");
  const allowed = process.env.VERCEL_ENV === "preview" ||
    (!process.env.VERCEL_ENV && request.headers?.host === galleryPreviewHost);
  if (!allowed) return response.status(404).end();
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).end();
  }
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  return response.status(200).end(previewEmailGallery(`https://${galleryPreviewHost}`));
}
