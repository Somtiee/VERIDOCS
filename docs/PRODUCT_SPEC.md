# VERIDOCS Product Specification

**Tagline:** Trust the proof, not just the document.
**Target URL:** https://veridocs.vercel.app/ — availability **unverified**; nothing depends on it.

## 1. Purpose

VERIDOCS is an **educational** platform that demonstrates how digital credentials can be issued, held, selectively disclosed and verified using standard cryptography in the browser. It teaches the difference between *a document is unchanged*, *a known issuer signed it*, *we trust that issuer*, *it is currently valid*, and *it satisfies my policy*.

## 2. Non-negotiable constraints

1. Zero spending; no paid APIs; no paid tiers of any library.
2. Synthetic credentials and fictional institutions only (`.example` domains, "(fictional)" / "(synthetic)" labels, `synthetic: true` in every credential).
3. Never request, accept prompts for, or store real identity documents or government identifiers.
4. Blockchain scope is TapeOut on X Layer only (owner decision 2026-12-05, docs/TAPEOUT_INTEGRATION.md): policy circuits are taped out and evaluated on X Layer, signed only by the user's own wallet after an in-app confirmation. No credential or personal data goes on chain; no swaps, custody or other chains. "Credential wallet" still means the local store of credentials; the `/app` section requires a connected browser wallet on X Layer.
5. No mandatory external accounts; all core functionality works offline on localhost.
6. No fabricated integrations or verification evidence; every displayed result is computed locally from inputs the user can inspect.
7. Responsive (≥ 320 px), light and dark modes, WCAG 2.2 AA.

## 3. Personas

| Persona | Goal |
|---------|------|
| Registrar (issuer) at a fictional institution | Issue, version and revoke credentials |
| Learner (holder) | Keep credentials, share only what is needed |
| Admissions/HR officer (verifier) | Verify single or bulk credentials against a policy and keep evidence |
| Developer / student | Understand the data model, crypto and circuit evaluation |

## 4. Verification model

Each check is an independent **layer**; the overall **state** is derived by fixed precedence (implemented in `src/domain/verification/status.ts`).

| Layer | Question answered | Fails as |
|-------|-------------------|----------|
| structure | Is it well-formed per schema? | INVALID |
| integrity | Do the bytes match the fingerprint/canonical form? | INVALID |
| authenticity | Does the signature verify under the referenced key? | INVALID |
| trust | Is that key in the local trusted issuer directory, and trusted? | UNKNOWN / UNTRUSTED_ISSUER |
| status | Is it revoked per the latest imported status list? | REVOKED |
| validity | Is "now" within `validFrom`..`validUntil`? | EXPIRED / INVALID (not yet valid) |

| State | Meaning shown to users |
|-------|------------------------|
| VERIFIED | All layers pass. Does **not** prove claims are true or a paper document genuine. |
| INVALID | Malformed, altered, bad signature, or not yet valid. |
| UNKNOWN | Signature cannot be attributed: issuer key not in directory. |
| EXPIRED | Authentic and trusted, past `validUntil`. |
| REVOKED | Authentic and trusted, revoked by the issuer. |
| UNTRUSTED_ISSUER | Issuer present in directory but marked untrusted/suspended. |
| INDETERMINATE | A layer could not be completed (e.g. no status list, crypto unsupported). |

**Policy compliance** (PolicyEngine) is reported **separately** as PASS / FAIL / NOT_EVALUATED and never changes the verification state.

**Copy rule:** A matching hash is presented as "the file is byte-for-byte identical to the one fingerprinted", never as "authentic".

## 5. Modules

| # | Module | Summary |
|---|--------|---------|
| M1 | Credential issuance | Form → validated `veridocs-vc/1` credential → JCS → ECDSA P-256 signature |
| M2 | Issuer signature verification | Resolve key by thumbprint, verify P1363 signature |
| M3 | Document fingerprinting | SHA-256 of an uploaded file (processed locally; never uploaded) bound into the credential |
| M4 | QR verification | QR encodes credential/presentation in URL **fragment**; scan via camera (BarcodeDetector where available) or image upload |
| M5 | Credential wallet | Local IndexedDB holder store; import/export JSON |
| M6 | Expiry and revocation | Validity window; issuer-signed local status lists |
| M7 | Version history | `version` + `previousVersion` chain; superseded versions flagged |
| M8 | PrivacyPass selective disclosure | Salted SHA-256 claim commitments; holder reveals a subset |
| M9 | PolicyEngine visual builder | React Flow canvas of predicates and AND/OR/NOT gates |
| M10 | Local circuit compilation & simulation | Compile policies to a TAP-02-inspired NAND/LATCH netlist; step-by-step simulation |
| M11 | Organization dashboard | Local issuance/verification metrics for a fictional org |
| M12 | Bulk verification | Batch of credential JSON files → per-item states, CSV/JSON export |
| M13 | Evidence reports | PDF (pdf-lib) + JSON of all layer results, inputs' digests, timestamps, tool version |
| M14 | Trusted issuer directory | Add/trust/suspend issuers and keys; import/export |
| M15 | Developer documentation | In-app docs of schema, crypto, states, APIs |
| M16 | Guided interactive demo | Scripted walk-through with seeded synthetic data |
| M17 | Security & data management center | Key inventory, storage usage, export, wipe-all, threat-model summary |

## 6. Out of scope

Real institutional onboarding; server-side storage of personal data; DID resolution over the network; blockchain anchoring; payments; legal attestations; claims of standards conformance without passing official test suites.
