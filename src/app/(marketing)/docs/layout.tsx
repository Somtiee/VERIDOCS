import { DocsNav } from "@/components/docs/docs-nav";
import { Container } from "@/components/ui/layout";
import { DOC_GROUPS, DOCS, docText } from "@/content/docs";

const INDEX = DOCS.map((d) => ({ slug: d.slug, title: d.title, summary: d.summary, group: d.group, text: docText(d) }));

export default function DocsLayout({ children }: { children: React.ReactNode }) {
  return (
    <Container className="grid grid-cols-1 gap-6 py-10 sm:py-14 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <DocsNav index={INDEX} groups={DOC_GROUPS} />
      <div className="min-w-0">{children}</div>
    </Container>
  );
}
