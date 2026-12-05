# VERIDOCS

**Trust the proof, not just the document.**

An educational, local-first platform for issuing and verifying digital credentials with standard in-browser cryptography. All institutions, people and credentials are synthetic. No accounts, payments, blockchain or external services.

> Status: **pre-release audit complete (2026-12-05): GO for a public educational demo** with documented limitations. See [docs/AUDIT_REPORT.md](docs/AUDIT_REPORT.md).
>
> Everything runs in one browser profile on one device. There is no server, sync, or central or cross-device revocation: see "Device-local data" in [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md). The audit is not independent, and there is no security certification. A manual accessibility audit is still pending.

## Quick start

Requires Node.js ≥ 20.9.

```bash
npm install
npm run dev          # http://localhost:3000
npm run validate     # typecheck, lint, unit tests, build
npm run test:e2e     # Playwright (after build)
npm run build:static # static export to out/ for file-only hosting (see docs/DEPLOYMENT.md)
```

Nothing deploys automatically. To present it, follow [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md).

No accounts or API keys are needed. The only optional variable is the public `NEXT_PUBLIC_APP_ORIGIN` used in QR codes (see `.env.example`). The in-app docs live at `/docs`, and a guided walkthrough at `/demo`.

## Documentation

| Doc | Contents |
|-----|----------|
| [PRODUCT_SPEC](docs/PRODUCT_SPEC.md) | Purpose, modules, verification states |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Decisions, layering, flows |
| [THREAT_MODEL](docs/THREAT_MODEL.md) | Assets, threats, mitigations, assumptions |
| [CREDENTIAL_SCHEMA](docs/CREDENTIAL_SCHEMA.md) | `veridocs-vc/1` profile |
| [CRYPTOGRAPHY](docs/CRYPTOGRAPHY.md) | Primitives and what results prove |
| [CIRCUIT_SPEC](docs/CIRCUIT_SPEC.md) | PolicyEngine: policy format, dual-rail Kleene → TAP-02 NAND netlists, limits, compatibility evidence |
| [DESIGN_SYSTEM](docs/DESIGN_SYSTEM.md) | Tokens, states, copy rules |
| [TEST_PLAN](docs/TEST_PLAN.md) | Test levels and categories |
| [RESEARCH_MANIFEST](docs/RESEARCH_MANIFEST.md) | Sources, versions, limitations |
| [ACCEPTANCE_CRITERIA](docs/ACCEPTANCE_CRITERIA.md) | Pass criteria |
| [TRACEABILITY_MATRIX](docs/TRACEABILITY_MATRIX.md) | Feature → phase → tests |
| [FEATURE_MATRIX](docs/FEATURE_MATRIX.md) | What is real, labelled or out of scope |
| [KNOWN_LIMITATIONS](docs/KNOWN_LIMITATIONS.md) | Honest limits |
| [PRIVACY_PASS](docs/PRIVACY_PASS.md) | Selective disclosure and holder binding |
| [DEPLOYMENT](docs/DEPLOYMENT.md) | Build, headers, CSP decision, release checklist |
| [TEST_EVIDENCE](docs/TEST_EVIDENCE.md) | Commands run and their results |
| [AUDIT_REPORT](docs/AUDIT_REPORT.md) | Pre-release audit findings, PASS/FAIL/BLOCKED, GO/NO-GO |
| [DEMO_GUIDE](docs/DEMO_GUIDE.md) | How to present the demo honestly |
| [SECURITY](SECURITY.md) | Reporting vulnerabilities, security model |

## Disclaimer

Educational software, not independently audited or certified. A VERIDOCS "Verified" result means a signature checked out against a key *you* chose to trust; it does not establish that any real-world claim is true.
