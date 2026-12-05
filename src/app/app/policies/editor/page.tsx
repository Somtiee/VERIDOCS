import type { Metadata } from "next";
import { Suspense } from "react";
import { PolicyEditorLoader } from "@/components/policy/policy-editor-loader";
import { AppPageHeader } from "@/components/ui/layout";
import { LoadingState } from "@/components/ui/states";

export const metadata: Metadata = { title: "Policy editor" };

export default function PolicyEditorPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader title="Policy editor" description="Build a policy from verification conditions and AND / OR / NOT gates. It is compiled to a NAND circuit as you edit." />
      <Suspense fallback={<LoadingState label="Opening policy" />}>
        <PolicyEditorLoader />
      </Suspense>
    </div>
  );
}
