# Demo guide

How to present VERIDOCS as a public educational demo: in about 5 minutes on the guided demo, or in about 20 minutes in the app. Everything runs in the visitor's own browser on synthetic data. Nothing is uploaded, and nobody needs an account.

## Before you start

- Use a current Chromium, Firefox or Safari. For camera QR scanning, use HTTPS or localhost.
- Use a **fresh browser profile** (or **Settings → Delete all local data**) so the audience sees empty states first.
- Say this out loud once: *"Every institution and person here is fictional. 'Verified' means a signature checks out against a key I chose to trust. It is not a statement that anything in the real world is true."*

## Hackathon path: TapeOut on X Layer (about 3 minutes)

1. Open `/app`: the wallet gate asks you to connect. Connect OKX Wallet or MetaMask; approve the switch to X Layer.
2. Open **Policies**, pick a template, and open it in the **Circuit explorer**.
3. In **TapeOut on X Layer**, show the processor, the costs read live from the chain and whether the circuit is already taped out. If not, get transistors and tape out (your wallet confirms each step).
4. Press **Evaluate on X Layer**: point out the on-chain outcome, the match with the local evaluator, the block number and the OKLink links.
5. Say: the chain checks the *policy logic*; it never sees or verifies the credential.

## 5-minute path: the guided demo (`/demo`)

**Start the guided demo** runs 11 steps on the real engines, in an isolated demo workspace that **Settings → Reset guided demo** clears.

| # | Step | What to point out |
| --- | --- | --- |
| 1 | Create a fictional institution | A non-extractable P-256 key is generated in the browser and starts **untrusted** until you trust it |
| 2 | Issue a credential | The PDF's SHA-256 goes into the claims, and the claims are signed. The signature covers the canonical (RFC 8785) JSON |
| 3 | Inspect the signature and fingerprints | Thumbprints (RFC 7638), the document digest and the signing input |
| 4 | Verify it | **VERIFIED**: every layer passes, each shown with icon, text and colour |
| 5 | Verify a tampered copy | One changed claim gives **INVALID**. A valid hash alone is never presented as authenticity |
| 6 | PrivacyPass selective disclosure | Three attributes revealed and the rest withheld. Not zero-knowledge, and presentations are linkable |
| 7 | Holder-bound challenge and replay | A second use of the same challenge is rejected **in this browser only**. There is no global replay register |
| 8 | Select a policy | A policy is a rule over verification results; it never changes the verification state |
| 9 | Compile and evaluate the circuit | The policy compiles to a NAND netlist (TAP-02 Draft, combinational subset). UNKNOWN never counts as a pass |
| 10 | Revoke and re-verify | A signed revocation record gives **REVOKED** |
| 11 | Export the evidence report | A PDF with a stable `urn:uuid`, input fingerprints and the standard limitations block |

## 20-minute path: the app (`/app`)

1. **Seed data.** **Settings → Seed synthetic demo data**: 4 fictional organisations, 4 issuer keys (one deliberately left untrusted) and 6 credentials, of which one is revoked, one expired and one renewed.
2. **Dashboard** (`/app`). Every number is computed from the records in this browser. Open a recent credential to see its re-verified report.
3. **Credentials.** Search, filter by state, then open a row menu: QR reference, version history, revoke, renew, download package.
4. **Verify** (`/verify` or `/app/verify`). Download a package from Credentials and verify it:
   - with its PDF, to show the fingerprint check;
   - after editing a value in the JSON, which gives INVALID;
   - with an unrelated PDF, which gives a document mismatch.
   Then scan the credential's QR code (camera or image). A QR code with someone else's link is shown as inert text and is never opened.
5. **Issuers.** Trust and untrust a key and watch the state move between VERIFIED and UNTRUSTED_ISSUER. Publish a signed status list.
6. **PrivacyPass.** Sign a commitment, disclose two attributes, optionally bind a holder key, then verify on `/app/privacy-pass/verify`. Show the "What PrivacyPass does not do" panel.
7. **Policies → Circuits.** Edit a template and set an input to Unknown: the outcome becomes UNRESOLVED, never SATISFIED. Step through the gates and download the netlist.
8. **Reports and Activity.** Export JSON and PDF reports and the activity CSV (formula-injection guarded).
9. **Settings → Security & Data Center.**
   - Show the key inventory: private keys are never displayed or exported.
   - Export a backup (no private keys), delete everything, then restore. Restored issuers come back **not trusted** unless you tick "my own backup".

## What to say when someone asks…

| Question | Honest answer |
| --- | --- |
| "Can I verify this on my phone?" | Only with the package file (and PDF). A QR code resolves only in the browser that holds the credential. There is no server. |
| "If I revoke it here, does everyone see it?" | **No.** Revocation is a signed record in this browser. Others learn of it only from a newer package or a signed status list they are given. There is no central or cross-device revocation. |
| "Is this zero-knowledge?" | No. It is salted Merkle selective disclosure. Disclosed values are seen in full, and presentations are linkable. |
| "Does holder binding prove who I am?" | No. It shows control of a key the issuer bound, not legal identity. |
| "Is it certified / audited / standards-conformant?" | No. It is educational software. No independent audit or certification, and no conformance claim to W3C VC Data Integrity, SD-JWT or Bitstring Status List. |
| "Is there a blockchain or a token?" | Only for policy circuits: they are taped out to TapeOut on X Layer and can be evaluated there. Credentials and personal data never go on chain, and VERIDOCS has no token. |

## Device-local caveat

Anything you create during the demo exists only in **that** browser profile. For the full table, see "Device-local data" in docs/KNOWN_LIMITATIONS.md. Clearing site data removes it, and private browsing loses it when the window closes.

## Resetting after a session

**Settings → Delete all local data**, then confirm. This clears every store, including non-extractable keys. Exported files you downloaded are not affected.
