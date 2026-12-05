import Link from "next/link";
import { Icon } from "@/components/ui/icons";
import type { DocArticle, DocBlock } from "@/content/docs";
import { CodeBlock } from "./code-block";
import { Playground } from "./playgrounds";

const CALLOUT = {
  info: { icon: Icon.Info, cls: "border-brand/40", label: "Note" },
  warn: { icon: Icon.Alert, cls: "border-state-unknown/50", label: "Important" },
  future: { icon: Icon.Clock, cls: "border-border-strong", label: "Not implemented (future)" },
} as const;

function Block({ b }: { b: DocBlock }) {
  switch (b.t) {
    case "p":
      return <p className="my-4 leading-relaxed text-fg">{b.text}</p>;
    case "h2":
      return (
        <h2 id={b.id} className="mt-10 scroll-mt-24 font-display text-xl font-semibold">
          <a href={`#${b.id}`} className="hover:underline">
            {b.text}
          </a>
        </h2>
      );
    case "list":
      return (
        <ul className="my-4 list-disc space-y-1.5 pl-5 leading-relaxed">
          {b.items.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      );
    case "code":
      return <CodeBlock code={b.code} lang={b.lang} caption={b.caption} />;
    case "callout": {
      const c = CALLOUT[b.tone];
      return (
        <div className={`my-5 flex gap-3 rounded-lg border bg-surface-raised p-4 text-sm ${c.cls}`} data-callout={b.tone}>
          <c.icon className="mt-0.5 size-5 shrink-0 text-fg-muted" />
          <p>
            <strong className="block">{c.label}</strong>
            {b.text}
          </p>
        </div>
      );
    }
    case "table":
      return (
        <div className="my-5 relative overflow-x-auto rounded-lg border border-border" role="region" aria-label="Table" tabIndex={0}>
          <table className="w-full min-w-[28rem] text-left text-sm">
            <thead className="bg-surface-muted">
              <tr>
                {b.head.map((h) => (
                  <th key={h} scope="col" className="px-3 py-2 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {b.rows.map((r) => (
                <tr key={r.join("|")}>
                  {r.map((c, i) => (
                    <td key={i} className={`px-3 py-2 align-top ${i === 0 ? "font-mono text-xs" : ""}`}>
                      {c}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "playground":
      return <Playground kind={b.kind} />;
  }
}

export function DocArticleView({ doc, prev, next }: { doc: DocArticle; prev?: DocArticle; next?: DocArticle }) {
  const toc = doc.blocks.filter((b): b is Extract<DocBlock, { t: "h2" }> => b.t === "h2");
  return (
    <div className="grid min-w-0 grid-cols-1 gap-8 xl:grid-cols-[minmax(0,1fr)_12rem]">
      <article className="min-w-0 max-w-3xl">
        <p className="label-caps">{doc.group}</p>
        <h1 className="mt-2 font-display text-3xl font-semibold sm:text-4xl">{doc.title}</h1>
        <p className="mt-3 text-lg text-fg-muted">{doc.summary}</p>
        {toc.length ? (
          <nav aria-label="On this page" className="mt-6 rounded-lg border border-border p-3 xl:hidden">
            <p className="label-caps">On this page</p>
            <ul className="mt-2 space-y-1 text-sm">
              {toc.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className="text-brand-text hover:underline">
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
        <div className="mt-6">
          {doc.blocks.map((b, i) => (
            <Block key={i} b={b} />
          ))}
        </div>
        <nav aria-label="Previous and next" className="mt-12 grid grid-cols-1 gap-3 border-t border-border pt-6 sm:grid-cols-2">
          {prev ? (
            <Link href={`/docs/${prev.slug}`} className="flex min-h-16 flex-col justify-center rounded-lg border border-border p-3 hover:border-border-strong">
              <span className="flex items-center gap-1 text-xs text-fg-muted">
                <Icon.ChevronLeft className="size-3.5" /> Previous
              </span>
              <span className="font-medium">{prev.title}</span>
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link href={`/docs/${next.slug}`} className="flex min-h-16 flex-col justify-center rounded-lg border border-border p-3 text-right hover:border-border-strong">
              <span className="flex items-center justify-end gap-1 text-xs text-fg-muted">
                Next <Icon.ChevronRight className="size-3.5" />
              </span>
              <span className="font-medium">{next.title}</span>
            </Link>
          ) : null}
        </nav>
      </article>
      {toc.length ? (
        <nav aria-label="On this page (sidebar)" className="hidden xl:block">
          <div className="sticky top-20">
            <p className="label-caps">On this page</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {toc.map((h) => (
                <li key={h.id}>
                  <a href={`#${h.id}`} className="text-fg-muted hover:text-fg">
                    {h.text}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
