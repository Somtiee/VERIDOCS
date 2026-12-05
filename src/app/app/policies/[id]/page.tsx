import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PolicyWorkbench } from "@/components/policy/policy-workbench";
import { AppPageHeader } from "@/components/ui/layout";
import { POLICY_TEMPLATES, templateById } from "@/domain/policy/templates";

export function generateStaticParams() {
  return POLICY_TEMPLATES.map((p) => ({ id: p.id }));
}

// Static metadata: the wallet gate renders no page content on the server, so a params read in
// generateMetadata would be the route's only URL data and block prerendering (Partial
// Prefetching). The page heading still shows the template name.
export const metadata: Metadata = { title: "Policy template" };

export default async function PolicyTemplatePage({ params }: PageProps<"/app/policies/[id]">) {
  const { id } = await params;
  const policy = templateById(id);
  if (!policy) notFound();
  return (
    <div className="space-y-6">
      <AppPageHeader title={policy.name} description="Policy template. Edit freely to explore; choose “Save a copy” to keep your version in this browser." />
      <PolicyWorkbench initial={policy} source="template" />
    </div>
  );
}
