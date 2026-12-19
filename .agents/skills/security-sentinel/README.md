# Security Sentinel — Open-Source Antigravity Skill

Portable, zero-dependency security checker and Antigravity skill designed to monitor, triage, and patch vulnerabilities across **any** repository (`npm`/React/Vite PWAs, PHP/Composer, Python, Go, Rust, .NET, GitHub Actions CI).

## What It Checks

- **Live Package Advisories:** Queries **OSV.dev** across lockfiles (`package-lock.json`, `composer.lock`, `requirements.txt`, `go.mod`) and runs `npm audit`.
- **Live CISA KEV Feed:** Checks the last 90 days of **CISA Known Exploited Vulnerabilities**, performs stack reachability + patched-version triage (ignoring parenthetical acronyms such as Mitel MiCollab's `"NuPoint Unified Messaging (NPM)"` in `CVE-2026-155117`, while tracking `CVE-2026-140097` Vite RCE as mitigated on Vite `8.4.2`, alongside PHP/IIS checks), and explicitly separates applicable risks from non-applicable ones.
- **2026 Post-Quantum Cryptography (PQC) & CBOM:** Audits cryptography in source files (verifies `AES-256-GCM` Grover-safe symmetric encryption, checks `PBKDF2 >= 600,000`, flags MD5/SHA-1, and inventories classical RSA/ECC code needing NIST FIPS 203 ML-KEM / FIPS 204 ML-DSA migration).
- **CI/CD Supply-Chain Hardening:** Flags unpinned GitHub Actions (`uses:` without a 40-char immutable commit SHA), missing least-privilege `permissions:`, and EOL runtimes (`Node 18/20`).
- **Web Headers & Secret Scan:** Checks CSP (`object-src 'none'`, no `'unsafe-eval'`), HSTS, `nosniff`, `DENY`, and accidental private keys / API tokens.

## Use in Meridian (`iazni-sg/meridian-budget-pwa`)

```bash
npm run security:check -- --strict
```

Runs automatically on every push/PR and weekly via `.github/workflows/security.yml` (SHA-pinned Node 24) alongside `.github/dependabot.yml`.

## Use in Another Project

### Option A — Antigravity Global Skill (All Your Projects)

Copy this folder into `~/.gemini/config/skills/security-sentinel/` (or register it via Antigravity `save_skill`) so your AI coding assistant automatically offers `/security-sentinel` diagnostics in every repository.

### Option B — Standalone GitHub CI in Any Repo

Copy `scripts/security-check.mjs` into your repo and run:

```bash
node scripts/security-check.mjs --root . --strict --markdown security-report.md
```

Pair it with `.github/workflows/security.yml` and `.github/dependabot.yml` (see this repository's `.github/` directory for SHA-pinned Node 24 examples).
