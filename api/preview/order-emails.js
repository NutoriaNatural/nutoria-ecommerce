import { previewEmailGallery } from "../../lib/preview-email-gallery.mjs";

export default function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Robots-Tag", "noindex, nofollow, noarchive");
  response.setHeader("X-Content-Type-Options", "nosniff");
  if (process.env.VERCEL_ENV !== "preview") return response.status(404).end();
  if (request.method !== "GET") {
    response.setHeader("Allow", "GET");
    return response.status(405).end();
  }
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  return response.status(200).end(previewEmailGallery());
}
