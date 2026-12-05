import type { Metadata, Viewport } from "next";
// Two self-hosted families (OFL-1.1). Latin subsets load on demand via unicode-range.
import "@fontsource-variable/fraunces/wght.css";
import "@fontsource-variable/fraunces/wght-italic.css";
import "@fontsource-variable/instrument-sans/wght.css";
import "./globals.css";
import { HydrationMarker } from "@/components/hydration-marker";
import { ToastProvider } from "@/components/ui/toast";
import { appOrigin } from "@/lib/app-origin";

export const metadata: Metadata = {
  // Absolute URLs for the social image. Set NEXT_PUBLIC_APP_ORIGIN when deploying (see .env.example).
  metadataBase: new URL(appOrigin()),
  title: { default: "VERIDOCS — Credentials with proof you can check", template: "%s · VERIDOCS" },
  description:
    "Issue with confidence. Verify with evidence. Share with privacy. An educational, local-first credential platform using standard in-browser cryptography. Synthetic data only.",
  robots: { index: false, follow: false },
  openGraph: {
    title: "VERIDOCS — Trust the proof, not just the document.",
    description: "Educational, local-first credential issuance and verification. Synthetic data only.",
    type: "website",
  },
  twitter: { card: "summary_large_image" },
  appleWebApp: { title: "VERIDOCS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f4ee" },
    { media: "(prefers-color-scheme: dark)", color: "#121820" },
  ],
};

/**
 * Applies the stored theme ("light" | "dark" | "system") before first paint
 * to prevent a theme flash. Static string, no user input. To move behind a CSP
 * hash in the hardening phase (docs/THREAT_MODEL.md T-12).
 */
const themeBootstrap = `(function(){try{var t=localStorage.getItem("veridocs-theme")||"system";var d=t==="dark"||(t==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d);}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrap }} />
      </head>
      <body className="flex min-h-full flex-col bg-bg font-sans text-fg">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-md focus:bg-surface-raised focus:px-4 focus:py-2 focus:shadow-md"
        >
          Skip to main content
        </a>
        <ToastProvider>{children}</ToastProvider>
        <HydrationMarker />
      </body>
    </html>
  );
}
