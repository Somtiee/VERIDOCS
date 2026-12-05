# Credential Schema and Envelope — `veridocs-vc/1`

Source of truth: `src/domain/credential/schema.ts`, `src/domain/credential/envelope.ts`, `src/domain/credential/templates.ts` (Zod, strict).

## 0. Compliance statement

VERIDOCS credentials are **structurally aligned** with the W3C Verifiable Credentials Data Model 2.0 (W3C Recommendation, 15 May 2025):
- the first `@context` entry is `https://www.w3.org/ns/credentials/v2`;
- `type`, `issuer`, `credentialSubject`, `validFrom` and `validUntil` are used as defined.

They are **not claimed to be W3C-compliant**:
- the proof type `VeridocsEcdsaP256JcsSignature` is a VERIDOCS-local profile, not a Data Integrity cryptosuite or VC-JOSE-COSE;
- the second context URL is not dereferenced, and JSON-LD processing is not performed;
- `profile`, `template`, `reference`, `documentFingerprint`, `version`, `previousVersion` and `synthetic` are VERIDOCS extensions;
- no official VC test suite has been run.

## 1. Signed credential (envelope)

| Field | Req | Meaning |
|-------|-----|---------|
| `@context` | ✓ | `[VC v2, VERIDOCS v1]`, in that order |
| `id` | ✓ | `urn:uuid:` v4 from `crypto.randomUUID()` (CSPRNG) |
| `type` | ✓ | `["VerifiableCredential","VeridocsEducationalCredential"]` |
| `profile` | ✓ | **Schema version** `veridocs-vc/1` |
| `template` | – | One of the 5 issuance templates (§5) |
| `issuer` | ✓ | `{ id: URL on a .example domain, name }`. **Issuer identifier** |
| `validFrom` | ✓ | Issuance instant (same as `proof.created`) |
| `validUntil` | – | End of the **validity period** |
| `credentialSubject` | ✓ | `{ id: opaque urn:uuid, name: "… (synthetic)", achievement }` |
| `achievement` | ✓ | `kind, title, level?, fieldOfStudy?, awardedOn, grade?, details?[]` |
| `documentFingerprint` | – | `{ algorithm: "SHA-256", digestHex, mediaType: "application/pdf", byteLength }`. **Document fingerprint** |
| `reference` | – | Opaque 16-byte base64url QR reference (22 chars), inside the signed claims |
| `version`, `previousVersion` | ✓ / – | **Version linkage** |
| `synthetic` | ✓ | Literal `true` |
| `proof` | ✓ | `{ type, created, verificationMethod, proofPurpose: "assertionMethod", proofValue }` |

`proof.created` is the **issuance timestamp**. `verificationMethod` = `issuer.id + "#" + RFC 7638 thumbprint`. `proofValue` is the **signature**.

All objects are **strict**: unknown members make the credential INVALID, so nothing can ride along unsigned.

## 2. Canonical serialisation (stable, explicit)

RFC 8785 JSON Canonicalization Scheme: lexicographic UTF-16 key order, no whitespace, ECMAScript number serialisation, and minimal JSON string escaping. `undefined`, `NaN` and `Infinity` are rejected rather than dropped. Implementation: the `canonicalize` package, wrapped by `src/lib/crypto/canonical.ts`; tested against the RFC 8785 §3.2.2 example.

## 3. Signing input (normative)

```
bytes     = UTF-8( JCS( credential  with  proof := proof minus proofValue ) )
signature = ECDSA(P-256, SHA-256, bytes) → IEEE P1363 r‖s (64 bytes) → base64url (86 chars)
```

The proof metadata (`type`, `created`, `verificationMethod`, `proofPurpose`) is covered by the signature, so it cannot be swapped. A unit test asserts the exact bytes. Verification always canonicalises the object **as received**, never a re-parsed or normalised copy.

## 4. Signed lifecycle records (revocation and renewal)

```json
{ "type": "VeridocsLifecycleRecord", "id": "urn:uuid:…", "recordType": "revocation" | "renewal",
  "credentialId": "urn:uuid:…", "issuer": "<issuer.id>", "createdAt": "…", "reason": "…",
  "successorId": "urn:uuid:… (renewal only)", "synthetic": true, "proof": { … same rule as §3 … } }
```

A record counts only if:
- it passes the schema;
- its `credentialId` and `issuer` match the credential;
- it is signed by **the same key thumbprint** that signed the credential, and the signature verifies.

Anything else is ignored and counted. A revocation gives REVOKED. A renewal keeps the old version valid but marks it SUPERSEDED, and links it to `successorId` (which has `previousVersion` pointing back).

## 5. Issuance templates

| Template | `kind` | Extra fields | Default validity |
|----------|--------|--------------|------------------|
| `university-degree` | degree | level, field, classification | none |
| `academic-transcript` | transcript | modules → `details[]` (max 20 rows) | none |
| `professional-certification` | professional-certification | level | 3 years |
| `course-completion` | course-completion | hours → `details[]` | none |
| `employment-verification` | employment-verification | department, start/end → `details[]` | 1 year |

## 6. Package (`veridocs-package/1`, `.veridocs.json`)

```json
{ "format": "veridocs-package/1",
  "credential": { …signed credential… },
  "issuerKey": { "jwk": { "kty":"EC","crv":"P-256","x":"…","y":"…" }, "thumbprint": "…" },
  "document": { "mediaType": "application/pdf", "filename": "…", "base64": "<base64url PDF>" },
  "lifecycle": [ …signed lifecycle records… ],
  "exportedAt": "…",
  "notice": "SYNTHETIC DEMO — NOT AN OFFICIAL DOCUMENT" }
```

- `issuerKey` is a **convenience copy of the public key and is never trusted by itself**. It is used only if its recomputed thumbprint equals the proof's, and even then the result is UNKNOWN unless the key is in the local trust registry as *trusted*.
- Private key material is impossible to include: keys are non-extractable, and the JWK schema rejects `d`.
- Strict schema, at most 15MB. Malformed packages fail with `MalformedPackageError` and a precise path.

## 7. QR references

- **Payload:** `https://veridocs.vercel.app/verify#ref=<22-char reference>`. It contains no names, grades, credential IDs or other personal data. The reference sits in the URL **fragment**, so a browser never sends it to a server.
- **Resolution:** the verify page looks the reference up in **this browser's** IndexedDB (issuer records or wallet). **It resolves only where the credential package is available.** Anywhere else, the page says so and asks for the package. There is no central lookup service.
- The hosting domain is unverified; the reference works the same way on localhost.

## 8. PDF fingerprinting without circular dependencies

1. Generate `id` (UUID v4) and `reference` (16 random bytes).
2. Build the **unsigned draft** (no `documentFingerprint`, no `proof`).
3. Render the PDF from the draft. It shows the reference QR, the ID and the dates, plus the watermark "DEMO / NOT AN OFFICIAL DOCUMENT". It **never** contains its own hash or the signature.
4. `documentFingerprint = SHA-256(PDF bytes)` is added to the credential.
5. The credential is signed.

Rendering is deterministic (fixed metadata dates, no random IDs), so the same draft reproduces byte-identical PDFs; this is unit-tested. A verifier checks the supplied PDF against `documentFingerprint`. Any change to the PDF gives INVALID (`DOCUMENT_MISMATCH`).

## 9. Local storage (IndexedDB `veridocs-local` v4)

`organizations`, `issuers` (public JWK + profile), `keys` (non-extractable private `CryptoKey`, keyed by thumbprint), `trust` (**separate** registry: trusted / untrusted / suspended), `credentials` (with PDF bytes; unique `reference` index; `dedupeKey` index), `lifecycle` (by `credentialId`), `wallet`, `activity` (v2, index `at`), `commitments` (v3, PrivacyPass holder salts + signed root, keyed by credential id), `policies` (v4, `{policy: veridocs-policy/1, createdAt, updatedAt, fromTemplate?}` keyed by policy id; built-in templates are never stored). Activity kinds added in v4: `policy-saved`, `policy-deleted`, `policy-evaluated` (refs `policyId`; evaluations log the unchanged verification state, never attribute values). Upgrades are additive and tested (v2 → v3 and v3 → v4 keep existing records). Every read is validated: invalid records are reported as corrupted and never trusted. **Delete all local data** removes the database and the preferences.

## 10. Selective disclosure formats (Phase 06)

`VeridocsDisclosureCommitment` (signed root envelope, `sdVersion: "veridocs-sd/1"`), `VeridocsStatusAttestation` (signed "not revoked as of") and the presentation `veridocs-sd-presentation/1` are specified normatively in **docs/PRIVACY_PASS.md**. All three are strict schemas in `src/domain/privacy/disclosure.ts`, and all carry `synthetic: true` (directly, or through the signed envelope).

## 11. Policy and circuit formats (Phase 07)

`veridocs-policy/1` (policy document), `veridocs-circuit/1` (downloaded circuit with the TAP-02 netlist) and `veridocs-policy-report/1` (policy evaluation report) are specified in **docs/CIRCUIT_SPEC.md**. Policies are strict Zod schemas in `src/domain/policy/schema.ts`; adding a condition type or field requires a new `format` version, updated docs and tests.
