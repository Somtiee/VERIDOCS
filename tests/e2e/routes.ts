export const PUBLIC_ROUTES = [
  "/",
  "/verify",
  "/demo",
  "/how-it-works",
  "/privacy",
  "/security",
  "/for-universities",
  "/for-employers",
  "/for-developers",
  "/docs",
  "/docs/getting-started",
  "/docs/canonicalization",
  "/docs/holder-binding",
  "/pricing",
];

export const APP_ROUTES = [
  "/app",
  "/app/credentials",
  "/app/issue",
  "/app/bulk-issue",
  "/app/verify",
  "/app/bulk-verify",
  "/app/wallet",
  "/app/privacy-pass",
  "/app/privacy-pass/verify",
  "/app/policies",
  "/app/policies/academic-qualification",
  "/app/policies/editor?new=1",
  "/app/policies/demo",
  "/app/circuits",
  "/app/issuers",
  "/app/reports",
  "/app/activity",
  "/app/organizations",
  "/app/settings",
];

export const ALL_ROUTES = [...PUBLIC_ROUTES, ...APP_ROUTES];

export const WIDTHS = [320, 360, 375, 390, 414, 430, 768, 820, 1024, 1280, 1440, 1920] as const;

/**
 * App routes whose functionality is NOT yet real must show a preview notice or
 * badge. Phase 04 made `/app`, `/app/bulk-verify`, `/app/reports`, `/app/activity`,
 * `/app/credentials`, `/app/wallet`, `/app/verify` and `/app/issue` fully real;
 * Phase 06 (prompt 06) made `/app/privacy-pass` and `/app/privacy-pass/verify` real.
 * Phase 07 (prompt 07) made `/app/policies/**` and `/app/circuits` real (PolicyEngine).
 * Prompt 06B made `/verify` and `/app/verify` QR scanning real (camera + image + typed reference).
 */
export const ROUTES_REQUIRING_PREVIEW_LABEL: string[] = [];
