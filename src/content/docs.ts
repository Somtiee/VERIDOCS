/**
 * Documentation portal content (/docs). Documents ONLY what is implemented;
 * anything not built is labelled `future` and says so. Pure data, no React.
 */

export type DocBlock =
  | { t: "p"; text: string }
  | { t: "h2"; id: string; text: string }
  | { t: "list"; items: string[] }
  | { t: "code"; lang: "json" | "ts" | "bash" | "text"; code: string; caption?: string }
  | { t: "callout"; tone: "info" | "warn" | "future"; text: string }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "playground"; kind: "jcs" | "qr" | "states" };

export interface DocArticle {
  slug: string;
  group: "Start" | "Core concepts" | "Credentials" | "Privacy" | "Policies" | "Operations" | "Reference";
  title: string;
  summary: string;
  blocks: DocBlock[];
}

export const DOC_GROUPS: DocArticle["group"][] = ["Start", "Core concepts", "Credentials", "Privacy", "Policies", "Operations", "Reference"];

export const DOCS: DocArticle[] = [
  {
    slug: "getting-started",
    group: "Start",
    title: "Getting started",
    summary: "What VERIDOCS is, what runs where, and how to try it in five minutes.",
    blocks: [
      { t: "p", text: "VERIDOCS issues and verifies synthetic educational credentials entirely in your browser. Keys are generated with the Web Crypto API, records live in IndexedDB, and nothing is uploaded. All institutions are fictional and use reserved .example domains." },
      { t: "h2", id: "try", text: "Try it" },
      { t: "list", items: ["Open the guided demo (/demo) — eleven steps run the real engines in an isolated workspace.", "Or open the app (/app), go to Settings and load the synthetic demo data.", "Issue a credential in Issue, then verify its package or scan its QR code in Verify."] },
      { t: "h2", id: "run-locally", text: "Run locally" },
      { t: "code", lang: "bash", code: "npm install\nnpm run dev        # http://localhost:3000\nnpm run validate   # typecheck + lint + unit tests + build" },
      { t: "callout", tone: "info", text: "There are no accounts, servers or paid services. Clearing site data in your browser deletes everything." },
    ],
  },
  {
    slug: "assurance",
    group: "Core concepts",
    title: "Integrity, authenticity, trust and validity",
    summary: "Why a valid hash is not proof of authenticity, and the six layers every verification reports.",
    blocks: [
      { t: "p", text: "VERIDOCS keeps separate questions separate. Each verification reports six layers, each pass, fail, unavailable or skipped, with a reason code." },
      { t: "table", head: ["Layer", "Question"], rows: [["structure", "Is it a well-formed veridocs-vc/1 credential (strict schema)?"], ["integrity", "Does the supplied PDF match the fingerprint inside the signed claims?"], ["authenticity", "Does the ECDSA P-256 signature verify over the canonical claims?"], ["trust", "Is the signing key in your directory and marked trusted by you?"], ["validity", "Is it inside its validFrom / validUntil window?"], ["status", "Is there signed evidence that it was revoked (lifecycle record or status list)?"]] },
      { t: "callout", tone: "warn", text: "A matching SHA-256 fingerprint shows the bytes are unchanged. It says nothing about who produced them. Only a valid signature under a key you trust does." },
      { t: "p", text: "Policy compliance (for example ‘must be a Bachelor degree’) is a seventh, separate question. It is reported next to the verification state and never changes it." },
    ],
  },
  {
    slug: "verification-states",
    group: "Core concepts",
    title: "The seven verification states",
    summary: "Exactly seven states, resolved from the layers by one function.",
    blocks: [
      { t: "p", text: "resolveOverallState() in src/domain/verification/status.ts is the only place a state is decided. Precedence:" },
      { t: "list", items: ["Any structure, integrity or authenticity failure → INVALID.", "Trust failure with ISSUER_NOT_IN_DIRECTORY → UNKNOWN; any other trust failure → UNTRUSTED_ISSUER.", "Status failure → REVOKED.", "Validity failure with code EXPIRED → EXPIRED; any other validity failure → INVALID.", "Any layer not passed (unavailable or skipped) → INDETERMINATE.", "Otherwise → VERIFIED."] },
      { t: "playground", kind: "states" },
      { t: "p", text: "States are always shown with an icon, a text label and a colour, never colour alone." },
    ],
  },
  {
    slug: "credential-schema",
    group: "Credentials",
    title: "Credential schema (veridocs-vc/1)",
    summary: "The strict credential structure, modelled on the W3C VC Data Model 2.0.",
    blocks: [
      { t: "p", text: "Credentials follow the structure of the W3C Verifiable Credentials Data Model 2.0. The proof is a VERIDOCS-local profile: no conformance to W3C Data Integrity, VC-JOSE-COSE or SD-JWT is claimed." },
      { t: "code", lang: "json", caption: "Shape of a signed credential (values shortened)", code: '{\n  "@context": ["https://www.w3.org/ns/credentials/v2", "https://veridocs.vercel.app/contexts/veridocs-v1"],\n  "id": "urn:uuid:…",\n  "type": ["VerifiableCredential", "VeridocsEducationalCredential"],\n  "profile": "veridocs-vc/1",\n  "issuer": { "id": "https://northbridge-institute.example/issuers/…", "name": "Northbridge Institute of Technology (fictional)" },\n  "validFrom": "2026-06-30T00:00:00Z",\n  "credentialSubject": { "id": "urn:uuid:…", "name": "Avery Quill (synthetic)", "achievement": { "kind": "degree", "title": "BSc Applied Computing" } },\n  "documentFingerprint": { "algorithm": "SHA-256", "digestHex": "…", "byteLength": 12345 },\n  "version": 1,\n  "synthetic": true,\n  "proof": { "type": "…", "created": "…", "verificationMethod": "https://…#<thumbprint>", "proofPurpose": "assertionMethod", "proofValue": "<86 chars>" }\n}' },
      { t: "list", items: ["Schemas are strict: unknown members are rejected.", "synthetic: true is required on every credential.", "There are no fields for real identity documents or government identifiers, by design."] },
    ],
  },
  {
    slug: "signing",
    group: "Credentials",
    title: "Signing and keys",
    summary: "ECDSA P-256 over RFC 8785 canonical JSON, non-extractable keys, RFC 7638 thumbprints.",
    blocks: [
      { t: "list", items: ["Algorithm: ECDSA P-256 with SHA-256 via crypto.subtle; signatures in IEEE P1363 form, base64url (86 characters).", "Signing input: JCS (RFC 8785) of the document with its proof minus proofValue.", "Keys are generated with extractable: false. They can sign inside the browser but can never be exported, shown or backed up.", "Keys are identified by their RFC 7638 JWK thumbprint, embedded in proof.verificationMethod.", "Verification is performed over the object exactly as received, never a re-serialised copy."] },
      { t: "code", lang: "ts", caption: "src/domain/credential/envelope.ts (simplified)", code: "export function signingInput(doc, proofOptions) {\n  const { proof: _ignored, ...rest } = doc;\n  return canonicalBytes({ ...rest, proof: proofOptions });\n}" },
      { t: "callout", tone: "info", text: "No key is trusted automatically — not even one generated in this browser. Trust is a separate, explicit decision in the trust registry." },
    ],
  },
  {
    slug: "canonicalization",
    group: "Credentials",
    title: "Canonical JSON (RFC 8785)",
    summary: "Deterministic bytes for hashing and signing. Try it live.",
    blocks: [
      { t: "p", text: "JSON Canonicalization Scheme sorts object members by UTF-16 code units, removes insignificant whitespace and serialises numbers in their shortest ECMAScript form. Two semantically identical objects produce identical bytes." },
      { t: "playground", kind: "jcs" },
      { t: "callout", tone: "info", text: "The playground uses the same canonicalize() and SHA-256 functions the app signs with." },
    ],
  },
  {
    slug: "packages-and-qr",
    group: "Credentials",
    title: "Packages and QR references",
    summary: "The veridocs-package/1 file, and why QR codes carry only an opaque reference.",
    blocks: [
      { t: "p", text: "A package bundles the signed credential, the issuer's public key (as a hint only), signed lifecycle records and, optionally, the PDF. Verifiers check the credential against their own directory; a key supplied inside a package proves nothing about who the issuer is." },
      { t: "p", text: "QR codes contain only https://…/verify#ref=<22-character reference>. The reference is in the URL fragment, which browsers never send to a server, and it contains no personal data. It resolves only in a browser that holds the package." },
      { t: "h2", id: "scanning", text: "Scanning" },
      { t: "list", items: ["Camera scanning uses the browser's BarcodeDetector where available, otherwise the open-source jsQR decoder, on this device.", "Frames are decoded in memory and discarded; they are never stored or transmitted.", "Only a VERIDOCS verification link or a bare reference is accepted. Any other content — including other links — is shown as inert text and never opened.", "Camera permission is optional: image upload and typed references always work."] },
      { t: "playground", kind: "qr" },
    ],
  },
  {
    slug: "issuing",
    group: "Credentials",
    title: "Issuing credentials",
    summary: "Templates, duplicate detection, PDFs and bulk issuance.",
    blocks: [
      { t: "list", items: ["Five templates: university degree, academic transcript, professional certification, course completion and employment verification.", "A certificate PDF (watermarked SYNTHETIC) is generated locally and its SHA-256 fingerprint is signed into the credential.", "Duplicates (same issuer, subject, template, title and date) are refused unless explicitly allowed.", "Bulk issuance accepts CSV through src/lib/csv.ts; formula-like cells are neutralised on export."] },
      { t: "callout", tone: "info", text: "Every issuance, revocation and renewal is recorded in the local activity log with precise references." },
    ],
  },
  {
    slug: "verifying",
    group: "Credentials",
    title: "Verifying",
    summary: "Package files, QR codes, pasted JSON, file fingerprints and bulk verification.",
    blocks: [
      { t: "list", items: ["Signed package: all six layers, optionally comparing a PDF you were given.", "QR: scan with the camera, scan an image, or type the reference.", "Paste credential JSON: structure and signature checks.", "Fingerprint a file: SHA-256 only (integrity, not authenticity).", "Bulk verify: many packages at once, with CSV and JSON exports."] },
      { t: "callout", tone: "warn", text: "The ‘Teaching scenarios’ tab assigns states to illustrate each outcome. It is labelled simulated and is not a verification." },
    ],
  },
  {
    slug: "trust-registry",
    group: "Core concepts",
    title: "Issuer directory and trust registry",
    summary: "Keys, explicit trust decisions, and directory import/export.",
    blocks: [
      { t: "p", text: "The directory holds public keys. The trust registry, stored separately, holds your decision for each key: trusted, not trusted or suspended. Display names never decide trust; thumbprints do." },
      { t: "h2", id: "directory-files", text: "Directory files (veridocs-issuer-directory/1)" },
      { t: "list", items: ["Export contains public keys only, plus each key's latest signed status list when held.", "Import validates the schema, every JWK (P-256 point, no private members), recomputes each RFC 7638 thumbprint, and requires https issuer ids on .example domains.", "Duplicates within a file, keys already present, and keys registered under a different issuer id (conflicts) are reported and skipped.", "Imported issuers are always added as not trusted.", "Files over 2 MB or 500 entries are refused before parsing further."] },
    ],
  },
  {
    slug: "lifecycle",
    group: "Credentials",
    title: "Revocation, renewal and status lists",
    summary: "Signed lifecycle records, signed status lists, freshness, and in-app expiry notices.",
    blocks: [
      { t: "p", text: "Revocations and renewals are separate signed lifecycle records. Renewal issues a new version linked to the previous one; the old version is marked superseded, not revoked." },
      { t: "h2", id: "status-lists", text: "Signed status lists (veridocs-status-list/1)" },
      { t: "list", items: ["A local issuer signs the full list of its revoked credential ids with a version number, issuedAt and nextUpdate (default 7 days).", "Imports must verify against a key already in your directory. Older versions (rollback), a different list with the same version, future-dated lists, duplicates and oversized lists are refused.", "Each verification re-verifies the stored list and reports its evidence class: current, stale, invalid or none."] },
      { t: "table", head: ["Evidence", "Status layer"], rows: [["Signed revocation record or listed on a list", "fail · REVOKED"], ["Not listed on a current list", "pass · NOT_ON_STATUS_LIST"], ["List past nextUpdate", "unavailable · STATUS_LIST_STALE → INDETERMINATE"], ["Stored list no longer verifies", "unavailable · STATUS_LIST_INVALID → INDETERMINATE"], ["No list and no record", "pass · NO_REVOCATION_RECORD (reported as ‘none’)"]] },
      { t: "callout", tone: "warn", text: "This format is VERIDOCS-specific. It is not the W3C Bitstring Status List and claims no conformance to it." },
      { t: "h2", id: "notifications", text: "Expiry notifications" },
      { t: "p", text: "When the app opens it checks for credentials that expire within your chosen window (7–90 days), expired credentials and stale status lists, and adds each notice once to the bell. There is no background, email or push delivery." },
    ],
  },
  {
    slug: "privacypass",
    group: "Privacy",
    title: "PrivacyPass selective disclosure",
    summary: "Salted Merkle commitments (veridocs-sd/1): reveal some attributes, prove they were issued.",
    blocks: [
      { t: "list", items: ["Each attribute becomes a leaf: JCS data with a 16-byte random salt; the tree follows RFC 9162 (0x00 leaf / 0x01 node prefixes).", "The issuer signs the root with the same signing envelope as credentials.", "A presentation carries only the disclosed values, their salts and inclusion proofs; withheld values and salts never leave the holder.", "Revocation evidence must be fresh or it is reported as unavailable (INDETERMINATE)."] },
      { t: "callout", tone: "warn", text: "This is not zero-knowledge and not unlinkable: the commitment root, issuer and disclosed values are visible and the same root appears in every presentation of a credential." },
    ],
  },
  {
    slug: "holder-binding",
    group: "Privacy",
    title: "Holder binding and replay protection",
    summary: "veridocs-sd-presentation/2: issuer-signed holder key, verifier challenges, one-time use.",
    blocks: [
      { t: "list", items: ["The holder creates a non-extractable P-256 holder key.", "The issuer signs a binding between the credential's commitment and the holder public key. The credential itself is never modified.", "The verifier issues a challenge: 128-bit random nonce, verifierId, issuedAt and a short expiry.", "The holder signs the commitment, disclosures, challenge, verifierId and the presentation's validity window.", "The verifier checks the binding signature, holder signature, verifierId, timestamps, and consumes the nonce once (atomic IndexedDB transaction)."] },
      { t: "table", head: ["Problem", "Result"], rows: [["Reused challenge", "INVALID · CHALLENGE_REUSED (replay detected)"], ["Expired challenge or presentation", "INVALID · CHALLENGE_EXPIRED / PRESENTATION_EXPIRED"], ["Made for another verifier", "INVALID · VERIFIER_MISMATCH"], ["Unknown challenge", "INVALID · CHALLENGE_UNKNOWN"], ["Wrong holder key or forged binding", "INVALID · HOLDER_KEY_MISMATCH / BINDING_SIGNATURE_INVALID"], ["Legacy /1 presentation", "Verified normally, reported as ‘not holder-bound’"]] },
      { t: "callout", tone: "warn", text: "Replay detection is local to the verifier's browser. Another verifier cannot see which challenges were used. Holder binding proves control of a key at presentation time — not a person's legal identity." },
    ],
  },
  {
    slug: "policies",
    group: "Policies",
    title: "Policies (veridocs-policy/1)",
    summary: "Verifier requirements as a small strict graph of conditions and AND/OR/NOT gates.",
    blocks: [
      { t: "p", text: "A policy is { format, id, name, description, nodes[], output, layout? }. Condition nodes read engine layers or signed claims; gate nodes combine them. Layout is editor-only and excluded from the fingerprint." },
      { t: "table", head: ["Condition", "Comes from"], rows: [["signature.valid", "authenticity layer"], ["issuer.trusted", "trust layer"], ["document.fingerprint.valid", "integrity layer (TRUE only if a PDF was compared)"], ["credential.notExpired", "validity layer"], ["credential.notRevoked", "status layer"], ["qualification.required", "signed claims (UNKNOWN unless the signature verified)"], ["attribute.disclosed", "signed claims / PrivacyPass inclusion proof"], ["credential.version", "signed claims"]] },
      { t: "p", text: "Outcomes are SATISFIED, NOT_SATISFIED or UNRESOLVED. Unavailable evidence is UNKNOWN, never TRUE. Policies never alter the verification state." },
    ],
  },
  {
    slug: "circuits",
    group: "Policies",
    title: "Policy circuits",
    summary: "Compilation to a NAND-only netlist with three-valued dual-rail inputs.",
    blocks: [
      { t: "p", text: "The pipeline is parser → normalise → compiler → tap02.load validation → simulate / truth table → evidence → explain → report. Circuits are NAND-only, with no state (nState = 0), and outputs last." },
      { t: "p", text: "Each condition is a dual-rail pair so UNKNOWN propagates by Kleene logic; complement laws are never applied during normalisation. The circuit's result is cross-checked against a direct evaluation." },
      { t: "callout", tone: "info", text: "Compatibility: TAP-02 netlist (Draft), combinational NAND subset; the decoder passes the official vectors at commit 527477ec. Full TAP-02 conformance is not claimed. With a wallet connected, a policy circuit can be taped out to a TapeOut processor on X Layer and evaluated with the on-chain evaluator; credential data never goes on chain." },
      { t: "table", head: ["Limit", "Value"], rows: [["Policy JSON", "256 KB"], ["Nodes", "128"], ["Distinct conditions", "12"], ["Fan-in / depth", "16 / 24"], ["NAND gates", "20,000"]] },
    ],
  },
  {
    slug: "organizations",
    group: "Operations",
    title: "Organisations",
    summary: "Several fictional institutions in one browser, with scoped views and safe deletion.",
    blocks: [
      { t: "list", items: ["Create, edit, switch and delete organisations from Organisations (or the switcher in the sidebar).", "Credentials belong to the organisation of the key that signed them; policies saved before organisations existed are shared by all.", "Deleting an organisation removes its keys (including private keys), credentials, lifecycle records, wallet copies, commitments, policies, status lists, notifications and activity in a single transaction, after a confirmation that lists the counts.", "Per-organisation export contains public data only."] },
      { t: "callout", tone: "warn", text: "Organisations are a view filter, not multi-tenancy. All data lives in one local database that anyone using this browser profile can read." },
    ],
  },
  {
    slug: "data-and-backup",
    group: "Operations",
    title: "Local data, backup and restore",
    summary: "IndexedDB schema versions, migrations, backups without private keys, and safe restore.",
    blocks: [
      { t: "list", items: ["Database version 5. Migrations only add stores and indexes; existing records are never rewritten.", "Every read is validated; corrupted records are reported separately and never shown as valid.", "Writes that exceed the browser's storage quota raise a clear ‘storage full’ error.", "Backups (veridocs-backup/1) include every store except private keys, with a SHA-256 digest over the canonical data.", "Restore validates every record and the digest first; if anything fails, nothing is written. Writes happen in one transaction, in merge or replace mode."] },
      { t: "callout", tone: "warn", text: "Backups are neither encrypted nor signed. The digest detects accidental damage, not deliberate edits by someone who recomputes it. Keep backup files private." },
    ],
  },
  {
    slug: "reports",
    group: "Operations",
    title: "Reports and exports",
    summary: "Verification, disclosure and policy reports (JSON + PDF) and CSV exports.",
    blocks: [
      { t: "list", items: ["Verification reports (veridocs-verification-report/1), disclosure reports and policy reports are generated on the device as JSON and PDF.", "Each report has a stable urn:uuid id, fingerprints of its inputs and a standard limitations block.", "CSV exports go through one encoder; cells starting with =, +, -, @, tab or carriage return are prefixed with an apostrophe to prevent formula injection."] },
    ],
  },
  {
    slug: "security",
    group: "Reference",
    title: "Security model",
    summary: "What VERIDOCS defends against, the headers it sends, and what it cannot do.",
    blocks: [
      { t: "list", items: ["All verification is local; there is no server that could be compromised to forge results.", "Untrusted input (files, QR codes, pasted JSON, imports) is size-limited and validated with strict schemas before use.", "Private keys are non-extractable and never logged, exported or backed up.", "A Content-Security-Policy limits scripts, styles, images, fonts, workers and network connections to this origin, and forbids framing, plugins, <base> rewrites and form posts elsewhere. Limitation: script-src includes 'unsafe-inline' because Next.js streams its page data as inline scripts and nonces would force every page to render dynamically. A strict script-src 'self' with SRI was tested and blocked hydration. There are no third-party scripts.", "QR content is never navigated to automatically."] },
      { t: "p", text: "The full threat model is in docs/THREAT_MODEL.md in the repository." },
    ],
  },
  {
    slug: "limitations",
    group: "Reference",
    title: "Known limitations and future work",
    summary: "What is deliberately out of scope or not built yet.",
    blocks: [
      { t: "list", items: ["Synthetic data only; not for real credentials or identities.", "No server, sync, accounts or cross-device sharing; QR references resolve only where the package is held.", "Signing works only in the browser that holds the issuer's non-extractable key; keys cannot be exported or backed up.", "Revocation is not synchronised: a verifier on another device learns of a revocation only from a newer package or a signed status list it is given. There is no central revocation service.", "Trust decisions, wallet, activity, saved policies and holder keys exist only in the browser where they were made.", "No background notifications.", "Replay detection is per browser.", "Organisations are not a security boundary.", "Restoring a backup does not restore “trusted” decisions unless you say it is your own backup (backups are not signed).", "Performance figures are lab measurements, not field data.", "Accessibility has automated checks (axe, keyboard tests); a manual screen-reader audit is still pending.", "Not independently audited or certified."] },
      { t: "callout", tone: "future", text: "Not implemented: conformance to W3C Data Integrity, VC-JOSE-COSE, SD-JWT or Bitstring Status List; online status distribution; hardware-backed keys. On chain: only TapeOut policy circuits on X Layer, signed by your own wallet. No credential data, tokens of our own, custody, trading or other chains." },
    ],
  },
];

export const docBySlug = (slug: string) => DOCS.find((d) => d.slug === slug);

/** Plain text of an article, for the client-side search index. */
export function docText(d: DocArticle): string {
  return [d.title, d.summary, ...d.blocks.map((b) => (b.t === "p" || b.t === "h2" || b.t === "callout" ? b.text : b.t === "list" ? b.items.join(" ") : b.t === "table" ? b.rows.flat().join(" ") : b.t === "code" ? (b.caption ?? "") : ""))].join(" ");
}
