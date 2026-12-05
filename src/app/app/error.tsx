"use client";

import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/ui/states";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const message = error instanceof Error ? error.message : "An unexpected error occurred.";
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <ErrorState
      title="Something went wrong on this screen"
      action={
        <Button variant="secondary" onClick={() => retry()}>
          Try again
        </Button>
      }
    >
      <p>{message}</p>
      {digest ? <p className="mt-1 font-mono text-xs">Reference: {digest}</p> : null}
      <p className="mt-2">Your local data has not been changed.</p>
    </ErrorState>
  );
}
