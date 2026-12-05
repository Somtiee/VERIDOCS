# PrivacyPass: selective disclosure profile `veridocs-sd/1`

PrivacyPass lets the holder of a synthetic VERIDOCS credential reveal **some** of its attributes to a verifier. The verifier can check that each revealed attribute was committed to by the issuer, without receiving the other attributes.

> **This is not zero-knowledge.** It is salted-hash selective disclosure with Merkle inclusion proofs. The verifier sees every disclosed value in full, and presentations from the same commitment are **linkable** (§8). Nothing here claims conformance to SD-JWT, BBS+, W3C Data Integrity or any other specification. It is an educational profile built only from standard parts.

Code: `src/domain/privacy/merkle.ts` (tree), `src/domain/privacy/disclosure.ts` (everything else), `src/services/privacy-pass.ts` (storage wiring), `src/services/disclosure-report.ts` (reports). Tests: `src/domain/privacy/*.test.ts`, `src/services/privacy-pass.test.ts`, `tests/e2e/privacy-pass.spec.ts`.

## 1. Building blocks (no new primitives)

| Part | Standard | Implementation |
|------|----------|----------------|
| Hash | SHA-256 (FIPS 180-4) | Web Crypto `subtle.digest` |
| Attribute encoding | RFC 8785 JSON Canonicalization Scheme | `canonicalize` package (already used for signatures) |
| Salts | 128-bit values from a CSPRNG | `crypto.getRandomValues`, base64url (RFC 4648 §5) |
| Tree, leaf/node separation, inclusion proofs | RFC 9162 (Certificate Transparency 2.0) §2.1.1–§2.1.3 | `merkle.ts`, written step for step from the RFC and cross-checked against an independent `node:crypto` implementation for every tree size from 1 to 20 |
| Root signature | ECDSA P-256 / SHA-256 over JCS, as for credentials (CREDENTIAL_SCHEMA §3) | `signDocument` / `verifyDocumentSignature` |

## 2. Canonical attribute representation

An attribute is a pair `(name, value)` of strings.

- **Names** come from a fixed registry, so the same fact always has the same name:

  | Name | Meaning | Source in the credential |
  |------|---------|--------------------------|
  | `holder.name` | Name | `credentialSubject.name` |
  | `holder.studentId` | Synthetic student identifier | `credentialSubject.id` (opaque `urn:uuid`, never a government ID) |
  | `institution` | Institution | `issuer.name` |
  | `qualification` | Qualification | `achievement.title` |
  | `qualification.kind` | Credential kind | `achievement.kind` |
  | `qualification.level` | Level | `achievement.level` (if present) |
  | `qualification.field` | Field of study | `achievement.fieldOfStudy` (if present) |
  | `graduation.year` | Graduation year | first 4 characters of `achievement.awardedOn` |
  | `graduation.date` | Award date | `achievement.awardedOn` |
  | `classification` | Academic classification | `achievement.grade` (if present) |
  | `detail:<label>` | Template detail row | `achievement.details[]` |

  Name grammar: `^(?:[a-z][a-zA-Z0-9]*(?:\.[a-zA-Z0-9]+)*|detail:[^\x00-\x1f\x7f]{1,60})$`, at most 80 characters.
- **Values** are non-empty strings of at most 300 characters, taken exactly as stored (no case folding or Unicode normalisation). Empty optional values are omitted rather than committed.

## 3. Duplicate attribute handling

Names inside one commitment **must be unique**.

1. The extractor disambiguates repeated detail labels before committing (`detail:Module`, `detail:Module #2`, …).
2. The commitment builder **rejects** a duplicate name (`DuplicateAttributeError`); it never picks one silently.
3. Verifiers **reject** a presentation that discloses the same leaf index twice (`DUPLICATE_DISCLOSURE`) or the same name twice (`DUPLICATE_ATTRIBUTE`). This also catches a misbehaving issuer that committed one name twice, as soon as both leaves are shown. That case is tested by building such a tree by hand.

## 4. Ordering, salts and leaves

- **Ordering.** Attributes are sorted by name, comparing UTF-16 code units (the order JCS uses for object keys). Leaf *i* is the *i*-th attribute in that order. Verifiers check that disclosed names increase strictly with their leaf index (`ORDER_INCONSISTENT` otherwise).
- **Salts.** Each attribute gets a fresh 16-byte CSPRNG salt, encoded as 22 base64url characters. Two commitments to the same credential therefore have different roots.
- **Leaf data** (canonical, versioned):

  ```
  d_i = UTF-8( JCS( ["veridocs-sd/1", salt_i, name_i, value_i] ) )
  ```

  The version string inside the leaf binds every leaf to this profile.
- **Leaf hash** (RFC 9162 leaf domain separation): `LH_i = SHA-256(0x00 ‖ d_i)`.

## 5. Tree and proofs

- **Internal nodes** (RFC 9162 node domain separation): `SHA-256(0x01 ‖ left ‖ right)`.
- **Shape**: `MTH(D[n]) = SHA-256(0x01 ‖ MTH(D[0:k]) ‖ MTH(D[k:n]))`, where *k* is the largest power of two smaller than *n*. The last node is never duplicated, so `[a,b,c]` and `[a,b,c,c]` have different roots (tested).
- **Limits**: 1 to 64 leaves, so each proof has at most 6 hashes.
- **Inclusion proof** for leaf *m*: RFC 9162 §2.1.3.1 `PATH(m, D[n])`, the sibling hashes from the leaf upwards, as lowercase hex.
- **Verification**: RFC 9162 §2.1.3.2, applied literally. A path of the wrong length for `(index, treeSize)` fails as `MERKLE_PATH_INVALID`. A well-formed path that leads elsewhere fails as `ROOT_MISMATCH`.

## 6. Signed root envelope (`VeridocsDisclosureCommitment`)

```jsonc
{
  "type": "VeridocsDisclosureCommitment",
  "sdVersion": "veridocs-sd/1",          // schema version; any other value is rejected
  "id": "urn:uuid:…",
  "credentialId": "urn:uuid:…",          // binds status evidence; also a correlation handle (§8)
  "issuer": { "id": "https://….example/…", "name": "… (fictional)" },
  "validFrom": "…", "validUntil": "…",   // copied from the credential
  "digestAlgorithm": "SHA-256",
  "treeAlgorithm": "RFC9162-MTH",
  "leafCount": 10,
  "root": "<64 hex>",
  "createdAt": "…",
  "synthetic": true,
  "proof": { /* ECDSA P-256 over JCS of everything above, CREDENTIAL_SCHEMA §3 */ }
}
```

The issuer signs this envelope with the credential's issuing key. The signature covers the root, the tree size, the algorithms, the validity window and the schema version. Because the signing input includes `type`, a credential signature can never be replayed as an envelope signature, or the other way round (strict schemas on both sides).

**Status attestation** (`VeridocsStatusAttestation`): `{ type, id, credentialId, issuer, status: "not-revoked", asOf, synthetic, proof }`, signed the same way. It is a fresh issuer statement that the credential was not revoked at `asOf`. It is similar in purpose to an OCSP response, but no OCSP conformance is claimed.

## 7. Presentation (`veridocs-sd-presentation/1`) and test vector

```jsonc
{
  "format": "veridocs-sd-presentation/1",
  "id": "urn:uuid:…", "createdAt": "…",
  "commitment": { /* §6, exactly as signed */ },
  "issuerKey": { "jwk": {…}, "thumbprint": "…" },   // convenience copy; never trusted by itself
  "disclosures": [ { "index": 4, "name": "institution", "value": "…", "salt": "…", "path": ["<hex>", …] } ],
  "statusEvidence": { "revocations": [ /* signed lifecycle records */ ], "attestation": { /* optional */ } },
  "notice": "SYNTHETIC DEMO — NOT AN OFFICIAL DOCUMENT"
}
```

The schema is **strict**. There is no field in which an undisclosed value or salt could travel, and unknown members are rejected on import. Tests assert that no undisclosed salt appears anywhere in an exported presentation.

**Test vector** (computed independently with `node:crypto`, reproduced by `disclosure.test.ts`). Salts are deterministic for the vector only: the salt of sorted leaf *i* is 16 bytes of value *i + 1*.

| Leaf | Name | Salt | Leaf hash |
|------|------|------|-----------|
| 0 | classification | `AQEBAQEBAQEBAQEBAQEBAQ` | `e2bd2060…e7bb5c0f` |
| 1 | graduation.year | `AgICAgICAgICAgICAgICAg` | `5f23b8b9…3fa95bd5` |
| 2 | holder.name | `AwMDAwMDAwMDAwMDAwMDAw` | `9160de27…0cb3c9e6` |
| 3 | holder.studentId | `BAQEBAQEBAQEBAQEBAQEBA` | `14113bea…6677d928` |
| 4 | institution | `BQUFBQUFBQUFBQUFBQUFBQ` | `6d725327…8db19cbb` |
| 5 | qualification | `BgYGBgYGBgYGBgYGBgYGBg` | `1ab9a0cf…1f27368f` |

Values: "First Class", "2026", "Avery Quill (synthetic)", `urn:uuid:00000000-0000-4000-8000-000000000001`, "Northbridge Institute of Technology (fictional)", "Bachelor of Science in Applied Computing".
Leaf 4 data: `["veridocs-sd/1","BQUFBQUFBQUFBQUFBQUFBQ","institution","Northbridge Institute of Technology (fictional)"]`.
Root: `5550de65da561bcbefaecd28c6f52152c647ad59808fe879bea8bc8843fd2d8e`.
PATH(4) = [`1ab9a0cf…1f27368f` (leaf 5), `78c1a5b56b9ae25b91ec9e592cd3e1e6dcc386cac13dc6319846fec349f346cc` (MTH of leaves 0–3)].

## 8. Verification

Each of the six standard layers is computed independently. The overall state comes only from `resolveOverallState`.

| Layer | PrivacyPass check | Failure |
|-------|-------------------|---------|
| Structure | strict schema; ≤ 512 KB; no repeated index or name; indexes < `leafCount`; names in committed order | INVALID (`SCHEMA`, `NOT_JSON`, `TOO_LARGE`, `DUPLICATE_*`, `INDEX_OUT_OF_RANGE`, `ORDER_INCONSISTENT`) |
| Integrity | RFC 9162 inclusion of every disclosed leaf under `root` | INVALID (`ROOT_MISMATCH`, `MERKLE_PATH_INVALID`) |
| Authenticity | `verificationMethod` belongs to `issuer.id`; ECDSA verify over the envelope **as received** | INVALID (`SIGNATURE_MISMATCH`); no key → unavailable |
| Trust | key thumbprint trusted in the local registry (the key in the presentation is never trusted by itself) | UNKNOWN / UNTRUSTED_ISSUER |
| Validity | `validFrom ≤ now ≤ validUntil` | EXPIRED / INVALID |
| Status | see below | REVOKED, or **unavailable** → INDETERMINATE |

**Revocation evidence is never assumed clear:**

1. A valid issuer-signed revocation record (in the presentation or held locally) → **fail, REVOKED**.
2. Otherwise, a valid status attestation no older than the verifier's limit (default 24 h, selectable: 1 h, 24 h, 7 days) → pass `STATUS_CURRENT`.
3. Otherwise, if this browser holds the issuer's own records and signing key for this credential, and that key signed the root → pass `ISSUER_RECORDS_LOCAL`.
4. Otherwise, an attestation that exists but is too old → **unavailable, `STATUS_STALE`** (its age is shown).
5. Otherwise → **unavailable, `STATUS_UNKNOWN`**.

Forged, unrelated (other credential), wrong-key or future-dated (beyond 5 min clock skew) evidence is ignored and counted.

**Policy** (required attributes) is reported separately as `policy.missing`. It never changes the state.

## 9. What a verifier always learns, and what this cannot prove

Always revealed: issuer identity and key thumbprint; **credential id**; **commitment root**; validity dates (which can narrow undisclosed attributes such as the graduation year); the number of committed attributes; leaf positions of the disclosed attributes (positions follow name order, so they hint at which names exist); the status-evidence time.

- **Correlation.** The credential id, root and issuer signature are identical in every presentation from one commitment. Verifiers who compare notes can link them. A mitigation would be several commitments per credential (batch issuance), each used once. That is not implemented.
- **Holder binding (06B, optional).** A `/1` presentation is a bearer artefact: anyone holding the file can present it, and it can be replayed. Verifiers see it labelled "Not holder-bound". A `/2` presentation (§9.1) shows that the presenter controlled the holder key the issuer bound to this commitment and answered *this* verifier's challenge. It does **not** prove the presenter's legal identity.
- **Replay detection is local.** A consumed challenge is recorded only in the verifying browser's IndexedDB. Another verifier, browser or device cannot detect a replay made to it. VERIDOCS makes no global replay-prevention claim.
- **Not zero-knowledge.** Disclosed values are shown in full. Predicates such as "graduated after 2020" without revealing the year are not supported.

### 9.1 Holder-bound presentations (`veridocs-sd-presentation/2`)

The construction uses standard primitives only: Web Crypto ECDSA P-256 / SHA-256, RFC 8785 JCS and RFC 7638 thumbprints. Normative code: `src/domain/privacy/holder.ts`.

1. **Holder key.** The holder's browser generates a P-256 key pair, with the private key non-extractable (store `holderKeys`). Storage refuses extractable keys.
2. **Binding.** The issuer signs a new document, `VeridocsHolderBinding`, with `signDocument`. It links one commitment (`commitmentId`, `root`) to one holder public JWK and its thumbprint. Credentials and commitments are never modified (store `holderBindings`).
3. **Challenge.** The verifier creates a `veridocs-challenge/1` challenge: a 16-byte CSPRNG nonce (base64url, 22 chars), a `verifierId` (an https URL), `issuedAt`, and `expiresAt` (default 10 minutes). The verifier records it in store `challenges`.
4. **Holder proof.** The holder signs the JCS of the following with the holder key:
   - the commitment id and root;
   - the exact disclosures (name, value, salt index, proof);
   - the full challenge;
   - the verifier id;
   - the binding id;
   - the presentation's `validFrom` and `validUntil`.
5. **Verification.** The layers of §8 run first, unchanged. Then the verifier:
   - checks the binding signature against the issuer key that signed the commitment (`BINDING_SIGNATURE_INVALID`, `BINDING_MISMATCH`);
   - checks that the holder key matches the binding (`HOLDER_KEY_MISMATCH`);
   - checks the holder signature (`HOLDER_SIGNATURE_INVALID`);
   - checks the verifier id (`VERIFIER_MISMATCH`);
   - checks the challenge timestamps (`CHALLENGE_EXPIRED`) and the presentation window (`PRESENTATION_EXPIRED`, `PRESENTATION_NOT_YET_VALID`);
   - finally **consumes** the challenge atomically in one IndexedDB transaction (`CHALLENGE_UNKNOWN`, `CHALLENGE_ALTERED`, `CHALLENGE_REUSED`).

   Success is `HOLDER_BOUND`. A `/1` file reports `NOT_HOLDER_BOUND`.
6. **Policy, not state.** "Require a holder-bound presentation" is a verifier policy. It is reported separately and never changes the seven-state result. A binding failure is reported in the binding summary and the evidence list.

Tests: `src/domain/privacy/holder.test.ts` (unit, including tamper, wrong verifier, expiry, reuse and legacy cases), `src/services/guided-demo.test.ts`, and E2E `tests/e2e/journey.spec.ts` (holder-bound VERIFIED, then the same file is rejected as a replay) and `guided-demo.spec.ts`.

## 10. Storage

The holder's salts and values live only in IndexedDB store `commitments` (DB v3; key = credential id; Zod-validated on read). They are never exported as a whole. The activity log records attribute **names** for presentations, never values.
