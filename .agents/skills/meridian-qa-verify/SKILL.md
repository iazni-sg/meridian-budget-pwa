---
name: meridian-qa-verify
description: Run Meridian PWA's complete verification pipeline — tsc -b typecheck, oxlint 0-warning React Compiler check, Vitest, Workbox build, security-sentinel strict scan, PII audit, Playwright mobile/desktop E2E on port 4173, 390x844 screenshot inspection, and GitHub Actions CI verification.
---

# Meridian QA & Verification Pipeline

Use this skill before committing, opening a PR, or reporting any Meridian PWA task as complete. Real tool output from the current workspace is mandatory — never mark a gate passed from memory or an earlier run.

## 1. Static, Unit, Build & Security Gates

Run from the repository root:

```bash
npm run typecheck
npm run lint
npm test
npm run build
npm run security:check -- --strict
```

Gate expectations:
- `npm run typecheck` (`tsc -b --noEmit`): `0` errors across `tsconfig.app.json` and `tsconfig.node.json` (plain `tsc --noEmit` skips project references and does not catch build blockers).
- `npm run lint` (`oxlint`): `0` warnings and `0` errors (enforces React Compiler / React Refresh rules: no synchronous `setState` in `useEffect`, no ref access inside hooks before declaration, no non-component exports mixed with React components in `.tsx` files).
- `npm test` (`vitest run`): `0` failures across all test suites.
- `npm run build` (`tsc -b && vite build`): clean `dist/` output including `dist/manifest.webmanifest` and `dist/sw.js` Workbox bundle.
- `npm run security:check -- --strict`: exit `0` with zero unmitigated `CRITICAL` or `HIGH` advisories.

## 2. Public-Repo PII & Secret Hygiene Audit

Before staging or pushing, scan code, fixtures, docs, scripts, and screenshots for accidental leakage of brokerage IDs, card numbers, emails, or real Google Sheet IDs:

```bash
# 1. Potential IBKR account IDs (U + 7 digits)
rg -n "\bU[0-9]{7}\b" src e2e docs README.md SETUP.md SECURITY.md AGENTS.md .agents || echo "IBKR_ID_CLEAN"

# 2. Potential 16-digit card numbers (space or dash separated)
rg -n "\b[0-9]{4}[- ][0-9]{4}[- ][0-9]{4}[- ][0-9]{4}\b" src e2e docs README.md SETUP.md SECURITY.md || echo "CARD_CLEAN"

# 3. Non-example emails or live spreadsheet URLs (inspect any matches manually)
rg -n "docs\.google\.com/spreadsheets/d/[A-Za-z0-9_-]{15,}" src e2e docs README.md SETUP.md
```

Verify that any matched spreadsheet URL in docs/tests uses a clearly synthetic placeholder ID (`mock-...`, `1AbC...`, `YOUR_SHEET_ID`) and that no personal email addresses or account excerpts appear.

## 3. Playwright E2E Gate (Port 4173)

Run against the **production build** (never dev HMR) whenever UI, routing, store, PWA config, or security screens change:

1. Start the preview server as a dedicated background process/daemon:
   ```bash
   npx vite preview --host 127.0.0.1 --port 4173 --strictPort
   ```
2. Wait until `http://127.0.0.1:4173/` responds `200`, then execute:
   ```bash
   python3 -u e2e/run_qa.py
   ```
3. Confirm all scenarios pass across mobile (`390×844`), tablet (`820×1180`), and desktop (`1440×900`) with `0` console errors, `0` uncaught page errors, and `0` horizontal overflow (`scrollWidth <= innerWidth`).
4. Stop the preview server cleanly once Playwright finishes and verify port `4173` is released (`lsof -i :4173` or equivalent returns empty).

## 4. Mobile Visual Inspection Checklist (`390×844`)

When inspecting mobile screenshots (or live Chrome DevTools mobile emulation):
- **Header clearance:** Title pill truncates cleanly; TopBar action buttons (`Stealth`, `Theme`, `Lock`, `Sync`) never overlap on `375px`–`390px` screens.
- **Hero bottom navigation & FAB clearance:** Raised centre `Overview` button sits in slot 3 without clipping adjacent icons; floating `#fab-quick-add` sits cleanly clear of bottom content cards and navigation bar.
- **Theme-safe SVG charts:** Chart lines, sankey links, and calendar bars use explicit theme-aware hex colors or defined CSS tokens from `src/styles/tokens.css` (never undefined `--accent-teal` or `--bg-card`, which collapse strokes to black).
- **Zero visual overlap & text wrapping:** Check action pill wrapping, sticky top-right date bar alignment, and Stealth Mode blur masking across cards.
- **Optional plugin integration:** When `chrome-devtools-plugin` and `modern-web-guidance-plugin` are connected, use them to audit Core Web Vitals (LCP/CLS), keyboard focus traps in modals, ARIA landmarks, and contrast in both Light and Dark modes.

## 5. Post-Push GitHub Actions Verification

After pushing to a branch or `main`, verify remote workflows pass green using `gh run list` / `gh run watch`:
- `CI` (`success`)
- `Security Sentinel` (`success`)
- `Deploy PWA to GitHub Pages` (`success`, on `main`)
