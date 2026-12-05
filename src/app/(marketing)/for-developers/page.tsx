import type { Metadata } from "next";
import { AudiencePage } from "@/components/marketing/audience-page";
import { Icon } from "@/components/ui/icons";

export const metadata: Metadata = { title: "For developers" };

export default function ForDevelopersPage() {
  return (
    <AudiencePage
      eyebrow="For developers"
      title={<>Every byte, <span className="italic text-brand-text">inspectable</span>.</>}
      intro="VERIDOCS is a reference for building credential systems carefully: typed schemas, standard primitives, a fixed state model and circuits you can step through."
      features={[
        { title: "Typed credential schema", body: "Zod schemas for veridocs-vc/1, aligned with the W3C VC Data Model 2.0 structure.", phase: "Phase 01 ✓", icon: <Icon.Code className="size-6" /> },
        { title: "Canonical JSON + SHA-256", body: "RFC 8785 and FIPS 180-4, tested against published vectors.", phase: "Phase 01 ✓", icon: <Icon.Credential className="size-6" /> },
        { title: "State resolver", body: "One pure function maps six layer results to seven states by fixed precedence.", phase: "Phase 01 ✓", icon: <Icon.Verify className="size-6" /> },
        { title: "Sign and verify API", body: "Web Crypto ECDSA P-256 wrappers with committed test vectors.", phase: "Phase 03 ✓", icon: <Icon.Lock className="size-6" /> },
        { title: "Netlist compiler", body: "Policies compile to a NAND-only netlist (TAP-02 draft, combinational subset) with bounded evaluation.", phase: "Phase 07 ✓", icon: <Icon.Circuit className="size-6" /> },
        { title: "Developer docs", body: "Searchable reference for schemas, states, primitives, PrivacyPass and circuits, with live playgrounds.", phase: "Phase 09 ✓", icon: <Icon.Book className="size-6" /> },
      ]}
      workflowTitle="Build on solid ground."
      workflow={[
        "Read the credential schema and state model in the docs.",
        "Canonicalise and hash a credential with the crypto helpers.",
        "Resolve a verification state from layer results.",
        "Compile a policy and step through its circuit.",
      ]}
      cta={{ href: "/docs", label: "Read the documentation" }}
    />
  );
}
