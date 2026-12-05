"use client";

import { useState } from "react";
import { Icon } from "@/components/ui/icons";

type Tok = { text: string; cls?: string };

const KEYWORDS = /^(?:const|let|var|function|return|export|import|from|async|await|if|else|for|of|new|type|interface|extends|true|false|null|undefined)\b/;

/** Tiny, dependency-free highlighter for the docs (JSON, TypeScript, shell). Colours are design tokens. */
function tokenize(code: string, lang: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const push = (text: string, cls?: string) => out.push({ text, cls });
  while (i < code.length) {
    const rest = code.slice(i);
    let m: RegExpMatchArray | null;
    if ((lang === "bash" || lang === "text") && (m = rest.match(/^#[^\n]*/))) push(m[0], "text-fg-subtle italic");
    else if (lang === "ts" && (m = rest.match(/^\/\/[^\n]*/))) push(m[0], "text-fg-subtle italic");
    else if ((m = rest.match(/^"(?:[^"\\\n]|\\.)*"/))) {
      const isKey = lang === "json" && /^\s*:/.test(code.slice(i + m[0].length));
      push(m[0], isKey ? "text-brand-text" : "text-gold-text");
    } else if (lang === "ts" && (m = rest.match(/^(?:'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)/))) push(m[0], "text-gold-text");
    else if (lang !== "text" && (m = rest.match(/^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?\b/i))) push(m[0], "text-state-verified");
    else if (lang === "ts" && (m = rest.match(KEYWORDS))) push(m[0], "text-brand-text font-semibold");
    else if (lang === "json" && (m = rest.match(/^(?:true|false|null)\b/))) push(m[0], "text-brand-text font-semibold");
    else if ((m = rest.match(/^[A-Za-z_$][\w$]*|^\s+|^./))) push(m[0]);
    else break;
    i += m[0].length;
  }
  return out;
}

export function CodeBlock({ code, lang, caption }: { code: string; lang: string; caption?: string }) {
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);
  return (
    <figure className="my-5 min-w-0 overflow-hidden rounded-lg border border-border bg-surface-sunken">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-1.5">
        <figcaption className="min-w-0 truncate text-xs text-fg-muted">{caption ?? lang.toUpperCase()}</figcaption>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied("ok");
            } catch {
              setCopied("fail");
            }
            setTimeout(() => setCopied(null), 2000);
          }}
          className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-fg-muted hover:bg-surface-muted hover:text-fg"
        >
          {copied === "ok" ? <Icon.Check className="size-4" /> : <Icon.Copy className="size-4" />}
          <span aria-live="polite">{copied === "ok" ? "Copied" : copied === "fail" ? "Copy unavailable" : "Copy"}</span>
        </button>
      </div>
      <pre tabIndex={0} aria-label={caption ? `Code: ${caption}` : `${lang} code`} className="relative overflow-x-auto p-4 font-mono text-[0.8rem] leading-relaxed text-fg">
        <code>
          {tokenize(code, lang).map((t, i) =>
            t.cls ? (
              <span key={i} className={t.cls}>
                {t.text}
              </span>
            ) : (
              t.text
            ),
          )}
        </code>
      </pre>
    </figure>
  );
}
