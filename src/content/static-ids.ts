/**
 * Ids of statically generated dynamic routes, kept dependency-free so the
 * request proxy can answer unknown ids with a real HTTP 404 (with Cache
 * Components the not-found UI otherwise streams with status 200).
 * `static-ids.test.ts` keeps these in sync with DOCS and POLICY_TEMPLATES.
 */
export const DOC_SLUGS: readonly string[] = ["getting-started", "assurance", "verification-states", "credential-schema", "signing", "canonicalization", "packages-and-qr", "issuing", "verifying", "trust-registry", "lifecycle", "privacypass", "holder-binding", "policies", "circuits", "organizations", "data-and-backup", "reports", "security", "limitations"];

export const POLICY_TEMPLATE_IDS: readonly string[] = ["academic-qualification", "professional-certification", "employment-credential", "privacypass-attributes", "document-integrity"];

/** Sibling static routes that the `/app/policies/:id` matcher also sees. */
export const POLICY_STATIC_SEGMENTS: readonly string[] = ["editor", "demo"];
