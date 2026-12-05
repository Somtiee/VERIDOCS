"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Container } from "@/components/ui/layout";
import { ErrorState } from "@/components/ui/states";

export default function MarketingError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <Container className="py-16">
      <ErrorState
        title="This page could not be shown"
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => retry()}>
              Try again
            </Button>
            <Link href="/" className="inline-flex min-h-11 items-center rounded-md px-3 text-sm font-semibold text-brand-text hover:underline">
              Home
            </Link>
          </div>
        }
      >
        <p>An unexpected error occurred while rendering. Nothing was sent anywhere and your local data has not been changed.</p>
        {digest ? <p className="mt-1 font-mono text-xs">Reference: {digest}</p> : null}
      </ErrorState>
    </Container>
  );
}
