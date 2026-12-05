/**
 * The origin that QR codes and verify links point to.
 *
 * Order: `NEXT_PUBLIC_APP_ORIGIN` (set at build time for a deployment), then
 * the origin the app is running on, then `http://localhost:3000` (tests and
 * other non-browser contexts). VERIDOCS deliberately has no hard-coded public
 * domain: a printed QR code must never send people to a host the deployer
 * does not control.
 */
export const FALLBACK_APP_ORIGIN = "http://localhost:3000";

export function appOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_APP_ORIGIN;
  if (configured) {
    try {
      const u = new URL(configured);
      if (u.protocol === "https:" || u.protocol === "http:") return u.origin;
    } catch {
      /* fall through to the runtime origin */
    }
  }
  const loc = (globalThis as { location?: { protocol?: string; origin?: string } }).location;
  if (loc?.origin && (loc.protocol === "https:" || loc.protocol === "http:")) return loc.origin;
  return FALLBACK_APP_ORIGIN;
}
