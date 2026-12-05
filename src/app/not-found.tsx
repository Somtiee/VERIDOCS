import { ButtonLink } from "@/components/ui/button";
import { BrandMark } from "@/components/brand/logo";

export default function NotFound() {
  return (
    <main id="main" className="flex flex-1 flex-col items-center justify-center px-6 py-24 text-center">
      <BrandMark className="size-12" />
      <p className="eyebrow mt-6">404 · Not found</p>
      <h1 className="mt-3 font-display text-4xl font-semibold">This page could not be verified.</h1>
      <p className="mt-3 max-w-md text-fg-muted">The address does not match any page or demo record.</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <ButtonLink href="/">Go home</ButtonLink>
        <ButtonLink href="/app" variant="secondary">
          Open the app
        </ButtonLink>
      </div>
    </main>
  );
}
