# Known limitations

Honest limits of VERIDOCS as of the pre-release audit (2026-12-05, docs/AUDIT_REPORT.md). The in-app version is `/docs/limitations`.

## Scope and assurance

- Educational software. **No independent security audit or certification.** The 2026-12-05 audit was performed by the development assistant against the code, and it is recorded in docs/AUDIT_REPORT.md. It is not a third-party audit.
- No conformance is claimed to W3C Data Integrity, VC-JOSE-COSE, SD-JWT, Bitstring Status List or full TAP-02.
- "VERIFIED" means a valid signature from a key **you** chose to trust, plus passing status and validity checks. It does not establish that a real-world claim is true.
- All data is synthetic. Fictional institutions on `.example` domains only.

## Device-local data: what works only where the data exists

VERIDOCS has no server, no account and no sync. Every record lives in **one browser profile on one device** (IndexedDB + localStorage). As a result:

| Feature | Works only in the browser that holds… | Elsewhere |
| --- | --- | --- |
| Signing (issue, bulk issue, revoke, renew, publish status lists, bind holder keys, sign PrivacyPass commitments) | the issuer's non-extractable private key | Impossible: keys cannot be exported or backed up |
| QR / `#ref=` reference lookup | the credential (issuer's browser) or its package (a wallet in that browser) | "Not found here": the QR code carries only an opaque reference, never data |
| Revocation known to a verifier | the issuer's signed revocation record, or a package, status list or attestation that carries it | **Not propagated.** A verifier on another device sees a revocation only if it is given a newer package or a signed status list. There is **no central or cross-device revocation service**, and none is implied. |
| Status list freshness | the lists imported into that browser | Another device has only what it imported. Stale or missing lists give INDETERMINATE |
| Trust decisions | that browser's trust registry | Every browser starts with nothing trusted |
| PrivacyPass holder keys and salts | the holder's browser | Presentations cannot be made elsewhere |
| Replay detection for holder-bound presentations | the verifier browser that issued the challenge | Another verifier cannot see that a challenge was used |
| Wallet, activity log, dashboard, reports index, notifications, saved policies, organisations | that browser | Empty |

What *does* work anywhere: verifying a **signed package file** (with its PDF) or a **PrivacyPass presentation file**. Trust is still decided locally: on a fresh device the issuer is UNKNOWN until you trust its key.

## Storage and organisations

- There is no sync or server copy. Clearing site data, private browsing or storage eviction loses everything.
- Organisations are a **view filter**, not tenants. Anyone with the browser profile sees all of them.
- Backups are **neither encrypted nor signed**. The SHA-256 digest detects accidental damage, not deliberate edits by someone who recomputes it. For that reason, restoring a backup restores "trusted" decisions as **not trusted** unless you explicitly tick "this is my own backup" (audit A-04).
- Backups contain **no private keys**. A restored local issuer can still verify its credentials, but it cannot sign new ones unless its key is still in this browser.
- Storage usage figures are the browser's own estimate (`navigator.storage.estimate()`).
- "Delete all local data" clears every object store in one transaction, which no other tab can block. The empty database schema remains. Another VERIDOCS tab that is already open keeps what it holds in memory until it is reloaded.

## Keys

- Keys are non-extractable P-256 keys, so they cannot be backed up. Losing the profile loses the ability to sign.
- An XSS bug could still *use* a key while the page is open. It cannot read the key out.

## Lifecycle

- Status lists are signed files you publish and import by hand. There is no hosted endpoint and no automatic fetching.
- A list older than the freshness window, or one that is missing or invalid, makes status INDETERMINATE. It never counts as a pass.
- Expiry and status notifications are checked **only while the app is open**. There are no background, push or e-mail notifications.
- Rollback protection compares versions only against lists this browser has already seen.

## QR scanning

- Camera scanning needs a secure context (HTTPS or localhost) and a camera permission.
- `BarcodeDetector` is used where available (Chromium). Elsewhere it falls back to jsQR, which is slower on large frames.
- Automated tests used generated images and Chromium's fake camera device; **no physical camera was tested**.
- QR codes point to the deployment's own origin (`NEXT_PUBLIC_APP_ORIGIN`, or the origin the app runs on). A QR code printed by one deployment is meaningful only to browsers on that deployment that hold the credential.

## Credential format

- The `@context` of `veridocs-vc/1` contains `https://veridocs.vercel.app/contexts/veridocs-v1`. It is an identifier that is never fetched, but the domain is not controlled by this project. Changing it requires a new profile version (audit A-09).

## PrivacyPass and holder binding

- PrivacyPass is selective disclosure with salted Merkle commitments. It is **not zero-knowledge and not unlinkable**: the signed root and the issuer signature correlate presentations.
- Holder binding proves control of a holder key bound by the issuer. It does **not** prove legal identity.
- Challenge consumption, which gives replay detection, is recorded **only in the verifying browser**. Another verifier, browser or device cannot detect a replay made to it.
- Legacy `veridocs-sd-presentation/1` files are not holder-bound and are labelled as such.

## PolicyEngine

- Policy circuits are a combinational NAND subset of the TAP-02 Draft netlist format. The decoder passes the official vectors at commit `527477ec`; full conformance is not claimed.
- Policies never change the verification state.

## Security headers

- `script-src` includes `'unsafe-inline'`. Next.js streams inline scripts, and nonces would force per-request rendering. A strict `script-src 'self'` with experimental SRI was measured to break hydration. See DEPLOYMENT.md.
- In the static export, headers come from `vercel.json` (or your host's equivalent). A host that ignores that file serves **no** security headers.

## Accessibility and performance

- Automated checks are run locally with Playwright: axe in light and dark mode, the 12-width overflow sweep, and the 6-width × 2-theme capture of the audit. **There is no CI configured in this repository.**
- A **manual screen-reader and keyboard audit has not been done.** It is pending; see docs/ACCESSIBILITY.md.
- Performance figures are **lab** measurements on one machine (Lighthouse / Playwright), not field data.
- **E2E stability.** On the 4-core development machine, the Firefox and WebKit suites time out intermittently under parallel load. Every such failure passed on re-run. Playwright's Windows WebKit build measured 25–200× slower than Chromium at IndexedDB and Web Crypto. See docs/TEST_EVIDENCE.md.

## TapeOut on X Layer

- Taping out and creating a processor cost real OKB/BEM, paid by the user's wallet after an in-app confirmation. Tapeout is permanent and the netlist is public.
- The on-chain evaluator cross-check (56/56 identical) samples real circuits; it is not the full TAP-02 conformance procedure.
- The TapeOut factory reports `isSealed() = false`; behaviour could change. Results record the block number.
- `eval` sends a policy's input bits to the public X Layer RPC operator (read-only `eth_call`).
- Chain results are evidence about the policy circuit only. They never verify a credential or alter its verification state.
- E2E tests use a mock wallet and a stubbed RPC: real signing is not covered by automated tests.
- The `/app` section requires a browser wallet on X Layer; visitors without one can still use `/verify`, `/docs` and the landing page.

## Not implemented (out of scope)

- Any chain other than X Layer, any contract other than TapeOut, swaps, trading, bridging, custody of funds, and putting credential or personal data on chain.
- Server-side issuance, hosted status endpoints, central or cross-device revocation, multi-device sync, real identity proofing.
