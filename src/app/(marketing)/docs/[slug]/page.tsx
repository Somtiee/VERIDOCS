import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DocArticleView } from "@/components/docs/article";
import { DOCS, docBySlug } from "@/content/docs";

export function generateStaticParams() {
  return DOCS.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({ params }: PageProps<"/docs/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const d = docBySlug(slug);
  return d ? { title: `${d.title} · Docs`, description: d.summary } : { title: "Not found" };
}

export default async function DocPage({ params }: PageProps<"/docs/[slug]">) {
  const { slug } = await params;
  const i = DOCS.findIndex((d) => d.slug === slug);
  // Unknown slugs are a real 404 (dynamicParams is unavailable with Cache Components).
  if (i < 0) notFound();
  return <DocArticleView doc={DOCS[i]} prev={DOCS[i - 1]} next={DOCS[i + 1]} />;
}
