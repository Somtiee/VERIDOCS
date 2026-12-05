/**
 * VERIDOCS design tokens — single source for values used outside CSS
 * (SVG brand assets, social image, docs, tests). CSS custom properties in
 * src/app/globals.css mirror these and are what components consume.
 * See docs/DESIGN_SYSTEM.md.
 */
export const brand = {
  midnightNavy: "#10263A",
  trustTeal: "#087F73",
  ivory: "#F6F4EE",
  mutedGold: "#B89A5E",
  darkSurface: "#121820",
} as const;

export const palette = {
  light: {
    bg: brand.ivory, surface: "#FDFCF9", surfaceRaised: "#FFFFFF", surfaceMuted: "#EFEBE1",
    border: "#DDD7C9", borderStrong: "#C2BAA7", fg: brand.midnightNavy, fgMuted: "#4A5A6A",
    brand: brand.trustTeal, brandText: "#066B61", gold: brand.mutedGold, goldText: "#75602F",
  },
  dark: {
    bg: brand.darkSurface, surface: "#171F29", surfaceRaised: "#1C2531", surfaceMuted: "#212B38",
    border: "#2B3644", borderStrong: "#3D4B5C", fg: "#ECE8DE", fgMuted: "#A7B1BC",
    brand: "#2BB3A3", brandText: "#52CBBB", gold: "#D2B77D", goldText: "#D8BF88",
  },
} as const;

export const typography = {
  display: '"Fraunces Variable", Georgia, serif',
  sans: '"Instrument Sans Variable", ui-sans-serif, system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", "Cascadia Mono", Menlo, Consolas, monospace',
  /** Utility → clamp(min, fluid, max) in rem */
  scale: {
    "display-xl": [2.6, 5.25],
    "display-lg": [2.1, 3.5],
    "display-md": [1.6, 2.25],
    xl: 1.25, lg: 1.125, base: 1, sm: 0.875, xs: 0.75,
  },
} as const;

/** 4px base spacing scale (Tailwind units). */
export const spacing = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96, 128] as const;

export const radius = { xs: 4, sm: 6, md: 8, lg: 12, xl: 16, "2xl": 20, pill: 9999 } as const;

export const shadow = ["xs", "sm", "md", "lg"] as const;

export const motion = {
  durations: { instant: 120, fast: 200, base: 260, slow: 420 },
  easeOut: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  easeInOut: "cubic-bezier(0.65, 0, 0.35, 1)",
  /** Rules: interaction feedback and state changes only; never gate content; off under reduced motion. */
} as const;

export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280, "2xl": 1536 } as const;
