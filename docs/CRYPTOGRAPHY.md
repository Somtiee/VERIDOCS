# Cryptography

**Rule:** standard primitives through the browser's native Web Crypto API only. No custom algorithms and no hand-written curve or bigint code. Compositions are limited to the documented signing input (CREDENTIAL_SCHEMA §3).

## 1. Primitive inventory (Phase 03 status)

| Purpose | Primitive | Implementation | Status |
|---------|-----------|----------------|--------|
| Document fingerprint | SHA-256 (FIPS 180-4) | `subtle.digest` | ✅ FIPS vectors |
| Canonicalisation | JCS (RFC 8785) | `canonicalize` | ✅ RFC example |
| Encoding | base64url (RFC 4648 §5), hex | `lib/crypto/encoding.ts` | ✅ |
| Issuer key generation | ECDSA P-256 | `subtle.generateKey`, **non-extractable** private key | ✅ |
| Signatures | ECDSA P-256 + SHA-256, P1363 `r‖s` | `subtle.sign` / `verify` | ✅ valid, invalid, corrupted and cross-key tests |
| Key identifier | JWK thumbprint (RFC 7638) | SHA-256 over JCS of `{crv,kty,x,y}` | ✅ recomputed independently in tests |
| Public-key import | JWK, strict | Zod + `subtle.importKey` (curve-point check) | ✅ rejects wrong curve/type, missing or short coordinates, private `d`, off-curve points |
| Identifiers | UUID v4 | `crypto.randomUUID()` | ✅ |
| QR reference | 128-bit random | `crypto.getRandomValues` | ✅ |
| Lifecycle records | same signature as credentials | `signDocument` | ✅ forged and tampered records ignored |
| SD salts | 128-bit CSPRNG, base64url | `crypto.getRandomValues` | ✅ uniqueness and fresh-root tests |
| SD commitment tree | RFC 9162 Merkle tree (0x00 leaf / 0x01 node), SHA-256 | `domain/privacy/merkle.ts` | ✅ matches an independent `node:crypto` implementation for 1–20 leaves; every inclusion proof verifies; short/long/altered paths rejected |
| SD attribute encoding | JCS of `["veridocs-sd/1", salt, name, value]` | `domain/privacy/disclosure.ts` | ✅ independent test vector (docs/PRIVACY_PASS.md §7) |
| SD root envelope, status attestation | same ECDSA P-256 / JCS signature as credentials | `signDocument` | ✅ forged roots, wrong-key and corrupted signatures rejected |

Selective disclosure (PrivacyPass) is specified in **docs/PRIVACY_PASS.md**. It is salted-hash selective disclosure with Merkle proofs: **not zero-knowledge, and linkable**.

## 2. Algorithm choices

- **ECDSA P-256** rather than Ed25519, because MDN notes Ed25519 is not universally supported. P-256 is supported in Chromium, Firefox and WebKit (all three are exercised by the E2E suite).
- **P1363 encoding** (what Web Crypto produces), not DER. A signature must be exactly 64 bytes; anything else fails.
- **No HMAC** for issuer proofs, and **SHA-1** is never used.

## 3. Key management

- `generateKey(…, extractable: false, ["sign","verify"])`. The private `CryptoKey` is stored in IndexedDB by structured clone. Its bytes cannot be exported, logged or packaged; `putIssuer` refuses extractable keys, and tests assert `exportKey` rejects.
- Public keys travel as JWK. `exportIssuerPublicKey` returns the public key only, and no code path exports a private key.
- **No silent trust.** Generating or importing a key registers it as **untrusted** in a separate `trust` store. A key becomes trusted only through an explicit user action ("Trust"), and can be marked untrusted or suspended again.
- Losing browser storage loses the private key, which is permanent by design. Issued packages remain verifiable wherever the public key is trusted.

## 4. Verification layers (all computed)

| Layer | Check | Failure → state |
|-------|-------|-----------------|
| Structure | Strict Zod schema | INVALID |
| Integrity | SHA-256 of the supplied PDF = `documentFingerprint` (and byte length) | INVALID (`DOCUMENT_MISMATCH`) |
| Authenticity | `verificationMethod` belongs to `issuer.id`; ECDSA verify over the §3 bytes | INVALID (`SIGNATURE_MISMATCH`). If no key is available: *unavailable* |
| Trust | Thumbprint in directory and marked trusted | UNKNOWN (not in directory) / UNTRUSTED_ISSUER |
| Status | Valid signed lifecycle records (local ∪ package) | REVOKED; renewal → SUPERSEDED (still valid) |
| Validity | `validFrom ≤ now ≤ validUntil` | EXPIRED / INVALID (`NOT_YET_VALID`) |

## 5. What a pass proves

| Check passes | Proves | Does NOT prove |
|--------------|--------|----------------|
| Fingerprint match | The PDF bytes are identical to those signed | That the content is true |
| Signature valid | The holder of key K signed exactly these canonical claims | That K belongs to a real institution |
| Key trusted | *You* chose to trust K | That your trust is warranted |
| Not revoked | No valid revocation is known **here** | That none exists elsewhere |

## 6. Known limitations

- Code running on this origin (for example via XSS) can **use** stored keys while it runs, though it cannot extract them. A strict CSP is planned for Phase 10.
- Web Crypto has no streaming digest, so PDFs are hashed in memory (packages are capped at 15MB).
- Timing side channels are out of scope; this is educational software with no audit.
- Revocation is only as complete as the records this browser holds or the package carries.
