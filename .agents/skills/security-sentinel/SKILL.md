---
name: security-sentinel
description: Multi-ecosystem automated security checker, 2026 CVE/CISA KEV triage, Post-Quantum Cryptography (PQC) CBOM auditor, CI/Actions supply-chain hardener, and auto-patcher for all software projects (JS/TS, PHP, Python, Go, Rust, .NET, Web PWAs).
---

# Security Sentinel Skill

Use this skill to audit any repository against current CVEs, live threat feeds, runtime end-of-life schedules, CI/CD supply-chain risks, OWASP web headers, secrets, and Post-Quantum Cryptography (PQC) readiness — and automatically patch or harden what applies.

## Quick Execution Workflow

### Step 1: Run the Bundled Zero-Dependency Scanner

Locate or retrieve `scripts/security-check.mjs` (bundled in this skill directory; copy it into the target repo at `scripts/security-check.mjs` if adding ongoing CI checks):

```bash
node scripts/security-check.mjs --root . --strict
```

Flags:
- `--strict`: Exit code `1` on any `CRITICAL` or `HIGH` finding.
- `--markdown <path>`: Emit a Markdown report (for PR summaries, `SECURITY.md`, or GitHub Issues).
- `--json <path>`: Emit machine-readable JSON findings + CBOM.
- `--offline`: Skip OSV.dev, CISA KEV, and Node.js network checks in air-gapped environments.

### Step 2: Check Live Security News & Advisories (When Online)

Cross-check findings from `security-check.mjs` with recent ecosystem advisories via search/official feeds:
1. **CISA KEV & Package Registries:** Verify recent entries in CISA Known Exploited Vulnerabilities and OSV.dev / `npm audit` / `composer audit` / `pip-audit` / `govulncheck`.
2. **Ecosystem-Specific Critical 2026+ Advisories:**
   - **PHP:** Flag unpatched runtimes below `8.5.12` / `8.4.x` security releases against `CVE-2026-109618` / `CVE-2026-109619` (`php2shell` unauthenticated RCE), and audit `composer.lock` via Packagist/OSV.
   - **Node.js & Vite / npm:** Ensure runtime LTS lines match active security releases (`22.x`, `24.x`, `26.x`; retire EOL `18.x`/`20.x`) against October/November 2026 flaws (`CVE-2026-111497` Brotli, `llhttp`, `c-ares`), ensure `vite` is patched (`>=6.4.6 / >=7.3.8 / >=8.1.7 / >=8.2.5 / >=8.3.7` / `8.4.x`) against `CVE-2026-140097`, and never bind dev servers cleanly to public `--host` untrusted interfaces.
   - **GitHub Actions & IDE Extensions:** Mitigate tag-redirect supply-chain compromises (`CVE-2026-48027` / May 2026 CI credential theft) by pinning every external `uses:` to a full 40-character immutable commit SHA and declaring minimal top-level `permissions:`.
   - **.NET / IIS:** Ensure IIS / ASP.NET workloads apply December 2026 patches for `CVE-2026-142748` (`NemesIIS` RCE).
3. **Post-Quantum Cryptography (PQC) Posture & CBOM:**
   - **Symmetric & KDF:** `AES-256-GCM` retains ~128-bit post-quantum security against Grover's algorithm; verify PBKDF2 uses **>= 600,000 iterations** (HMAC-SHA256) or Argon2id, keeping backward compatibility when envelope `iter` is stored per-record.
   - **Transport:** Rely on TLS 1.3 hybrid `X25519MLKEM768` at modern CDNs/browsers where terminated.
   - **Asymmetric App Crypto:** Flag classical `RSA`, `ECDSA`, or `ECDH` in application code for hybrid migration toward NIST **FIPS 203 (ML-KEM)** and **FIPS 204 (ML-DSA)** (`chrome 151+` WebCrypto origin trial, iOS CryptoKit, OpenSSL 3.5+, Go 1.27+).

### Step 3: Triage Reachability Before Patching

Categorize every finding explicitly:
- **Applicable / Exploitable:** Present in production code, lockfiles, active runtimes, CI workflows, or exposed headers/endpoints. **Fix immediately.**
- **Transitive Dev-Only:** Patch via package bumps or `package.json` `overrides` (verify full build & tests don't break).
- **Not Applicable to Stack:** E.g., PHP `php2shell` or Windows IIS `NemesIIS` on a static JS PWA — explicitly document why it is N/A in `SECURITY.md` so users know it was verified rather than ignored.

### Step 4: Automate Continuous Protection in Every Repo

For any GitHub repository you audit, set up ongoing protection:
1. Add `"security:check": "node scripts/security-check.mjs"` to `package.json` (or run directly in CI).
2. Commit a SHA-pinned `.github/workflows/security.yml` running on `push`, `pull_request`, and a weekly `schedule` cron (opening/updating an Issue on scheduled failure via SHA-pinned `actions/github-script`).
3. Commit `.github/dependabot.yml` covering both the language package ecosystem (`npm`, `composer`, `pip`, `gomod`, `cargo`) and `github-actions` weekly.
4. Enable GitHub **Dependabot alerts**, **Dependabot security updates**, and **Secret scanning / push protection**.
5. Update `SECURITY.md` with the current Cryptographic Bill of Materials (CBOM) and audit summary.

### Step 5: Verify After Patching

Always re-run:
- Dependency audit (`npm audit`, etc.)
- `node scripts/security-check.mjs --root . --strict`
- Project build, typecheck, linter, unit tests, and E2E tests to ensure patches caused zero regressions.
