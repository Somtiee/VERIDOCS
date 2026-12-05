import type { Metadata } from "next";
import { PageIntro, Prose } from "@/components/marketing/page-intro";
import { Container } from "@/components/ui/layout";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <>
      <PageIntro eyebrow="Privacy" title="Your data never leaves your browser.">
        VERIDOCS is designed so that there is nothing for us to collect.
      </PageIntro>
      <Container className="py-14">
        <Prose>
          <h2>What is stored, and where</h2>
          <p>
            Theme and layout preferences are stored in your browser&apos;s <code>localStorage</code>. In later phases,
            credentials, issuer directories and keys will be stored in your browser&apos;s IndexedDB. None of it is sent
            to a server, and you can export or erase all of it from Settings.
          </p>
          <h2>What is never collected</h2>
          <ul>
            <li>No accounts, email addresses or passwords.</li>
            <li>No analytics, advertising or third-party scripts.</li>
            <li>No uploads: files you fingerprint are read and hashed locally, then discarded.</li>
            <li>No real identity documents. VERIDOCS uses fictional, synthetic credentials only.</li>
          </ul>
          <h2>Fonts and assets</h2>
          <p>
            Fonts are self-hosted with the application (SIL Open Font License). The app makes no requests to font or
            CDN providers.
          </p>
          <h2>Shared devices</h2>
          <p>
            Because data lives in the browser, anyone using the same browser profile can see it. Use Settings → Erase
            local data when you finish on a shared computer.
          </p>
          <h2>Selective disclosure limits</h2>
          <p>
            PrivacyPass will hide claims you choose not to share, but presentations of the same credential can be
            linked to each other. It is not an anonymity tool.
          </p>
        </Prose>
      </Container>
    </>
  );
}
