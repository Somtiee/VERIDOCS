# Security policy

VERIDOCS is **educational software that has not been independently audited and holds no security certification**. The pre-release review in docs/AUDIT_REPORT.md was performed by the development assistant, not a third party. Use synthetic data only; never enter real identity documents, government identifiers or real personal data.

## Reporting a vulnerability

Please report suspected vulnerabilities privately through the repository host's private vulnerability reporting (for example GitHub "Report a vulnerability" under the Security tab) rather than in a public issue. Include steps to reproduce, the affected route or module, and the browser and version. There is no bug bounty.

## Scope

In scope: the code in this repository — signing and verification (`src/domain/credential`), canonicalisation and digests (`src/lib/crypto`), PrivacyPass (`src/domain/privacy`), the PolicyEngine (`src/domain/policy`), local persistence and backups (`src/repositories`, `src/services/backup.ts`), input validation, and the HTTP security headers in `next.config.ts` and `vercel.json` (static export).

Out of scope: denial of service against your own browser, issues that need an already-compromised browser profile or device, and the fictional organisations and data.

## Security model in brief

- All processing is local to the browser. There is no server-side storage, account or sync.
- Issuer and holder keys are ECDSA P-256 Web Crypto keys generated **non-extractable**. They are never exported, logged, put in backups or included in organisation/directory exports.
- Imported issuer keys and directories are **untrusted** until the user makes an explicit trust decision. Restoring a backup restores "trusted" decisions as untrusted unless the user explicitly opts in.
- Every file input is size-limited before it is read, then schema-validated.
- QR codes carry only an opaque reference in the URL fragment; decoded URLs are never opened automatically and camera frames are neither stored nor transmitted.
- Replay protection for holder-bound presentations is recorded **only in the verifying browser**; it is not global.
- Organisations are a view filter, not a multi-tenant security boundary.
- Content-Security-Policy pins all resources to the site's own origin, but `script-src` includes `'unsafe-inline'` (required by Next.js streaming without per-request nonces). See `docs/THREAT_MODEL.md` and `docs/KNOWN_LIMITATIONS.md`.

Full threat model: [docs/THREAT_MODEL.md](docs/THREAT_MODEL.md).
