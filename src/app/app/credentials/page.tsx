import type { Metadata } from "next";
import { LocalCredentials } from "@/components/local/local-credentials";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { AppPageHeader } from "@/components/ui/layout";

export const metadata: Metadata = { title: "Credentials" };

export default function CredentialsPage() {
  return (
    <div className="space-y-6">
      <AppPageHeader
        title="Credentials"
        description="Signed credentials issued in this browser, with revocation, renewal, version history, packages and QR references."
        actions={
          <ButtonLink href="/app/issue">
            <Icon.Issue className="size-4" /> Issue credential
          </ButtonLink>
        }
      />
      <LocalCredentials />
    </div>
  );
}
