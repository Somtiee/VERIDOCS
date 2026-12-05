import type { Metadata } from "next";
import Link from "next/link";
import { DOC_GROUPS, DOCS } from "@/content/docs";

export const metadata: Metadata = { title: "Documentation" };

export default function DocsIndexPage() {
  return (
    <div className="min-w-0">
      <p className="label-caps">Documentation</p>
      <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">Developer and operator guide</h1>
      <p className="mt-3 max-w-2xl text-lg text-fg-muted">
        How VERIDOCS issues, verifies and reasons about synthetic credentials — and exactly what each result does and does not prove. Only implemented behaviour is documented; anything not built is labelled as future work.
      </p>
      <div className="mt-8 space-y-8">
        {DOC_GROUPS.map((g) => (
          <section key={g} aria-labelledby={`g-${g}`}>
            <h2 id={`g-${g}`} className="font-display text-xl font-semibold">
              {g}
            </h2>
            <ul className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {DOCS.filter((d) => d.group === g).map((d) => (
                <li key={d.slug}>
                  <Link href={`/docs/${d.slug}`} className="flex h-full min-h-20 flex-col rounded-lg border border-border bg-surface-raised p-4 transition-colors hover:border-border-strong">
                    <span className="font-medium">{d.title}</span>
                    <span className="mt-1 text-sm text-fg-muted">{d.summary}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
