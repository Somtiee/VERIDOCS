"use client";

import "./globals.css";

/**
 * Last-resort boundary for errors in the root layout. It renders its own
 * document with the global styles (light theme; the theme bootstrap does not
 * run here). No error details beyond the digest are shown.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col items-center justify-center bg-bg p-6 font-sans text-fg">
        <title>Something went wrong · VERIDOCS</title>
        <main id="main" className="w-full max-w-md space-y-4 rounded-lg border border-border bg-surface-raised p-6">
          <h1 className="font-display text-2xl font-semibold">VERIDOCS could not load this page</h1>
          <p className="text-fg-muted">An unexpected error stopped the page from rendering. Your local data has not been changed.</p>
          {digest ? <p className="font-mono text-xs text-fg-muted">Reference: {digest}</p> : null}
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={() => retry()} className="inline-flex min-h-11 items-center rounded-md bg-brand px-4 font-semibold text-brand-fg">
              Try again
            </button>
            {/* A full document load on purpose: the client router may be what failed. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/" className="inline-flex min-h-11 items-center rounded-md border border-border-strong px-4 font-semibold">
              Go to the home page
            </a>
          </div>
        </main>
      </body>
    </html>
  );
}
