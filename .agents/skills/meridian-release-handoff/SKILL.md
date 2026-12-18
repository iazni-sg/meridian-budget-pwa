---
name: meridian-release-handoff
description: Package quota-safe milestone commits for Meridian PWA (SHA-256 Git aware), update EXECUTION_LOG.md, ROADMAP.md, and QA_REPORT.md, verify GitHub Actions, and generate structured cross-harness continuation prompts.
---

# Meridian Release, Milestone Commits & Cross-Harness Handoff

Use this skill after completing any logical unit or milestone in Meridian PWA so work stays recoverable across model quota limits, session resets, and different AI harnesses.

## 1. Repository & Harness Rules

1. **SHA-256 Git Object Format:**
   - This repository uses `git init --object-format=sha256`. Ensure local Git `>= 2.40` and preserve SHA-256 checkout logic in `.github/workflows/*.yml`.
2. **Branch vs. Main Discipline:**
   - **Shell harness (local/cloud terminal or IDE):** Run the full `meridian-qa-verify` gate (`typecheck`, `lint`, `vitest`, `build`, `security:check --strict`, PII audit, and `e2e/run_qa.py` when UI/store changed) before every milestone commit to `main` (or feature branch).
   - **Shell-less GitHub MCP harness:** Always create a dedicated **feature branch** and open a **Pull Request** against `main` — never commit unverified edits directly to `main`. Wait for `CI` and `Security Sentinel` workflows on the PR to go green before merging.
3. **Quota-Safe Milestone Slicing:**
   - Commit at each cohesive milestone boundary (e.g., Bridge bootstrap -> Pure domain engine -> UI integration -> E2E/screenshots -> Docs) instead of leaving large uncommitted diffs across long sessions.
   - Never commit half-edited broken files before handing back or closing a turn.

## 2. Required Documentation Checkpoints

Before committing a completed feature or milestone:
1. **`docs/EXECUTION_LOG.md`:** Append a structured section containing:
   - ISO timestamp (`YYYY-MM-DDTHH:MM:SSZ`), Milestone/Track title, and Status (`COMPLETE` or `IN PROGRESS`).
   - Exact files created/modified and behavior summary.
   - Exact verification outputs (`tsc -b`, `oxlint` file/rule counts, `vitest` file/test counts, `vite build` status, `security:check --strict` summary, Playwright scenario counts, and screenshot audit notes).
   - Exact `Next Action` / resume anchor if more milestones follow.
2. **`docs/ROADMAP.md` & `docs/EXECUTION_PLAN.md`:**
   - Check off completed milestone items (`[x]`), mark completed tracks `(COMPLETE)` with implemented module references, and update the Ready-to-Paste Continuation Prompt so the next session targets the next unstarted track.
3. **`docs/QA_REPORT.md`:**
   - Add a verification subsection whenever unit counts, Playwright E2E scenarios, or `docs/screenshots/*.png` assets are updated.

## 3. Pre-Push & Post-Push Checklist

1. Confirm background processes/daemons (such as `vite preview` on port `4173`) are terminated cleanly.
2. Review `git status --short` and `git diff --stat` to confirm only intended files and zero unintended build artifacts or personal data are staged.
3. Commit with a clear conventional message (`feat(...)`, `fix(...)`, `docs(...)`, `chore(...)`), then push to `origin`.
4. Watch GitHub Actions until all triggered runs (`CI`, `Security Sentinel`, and `Deploy PWA to GitHub Pages`) complete `success`.

## 4. Standard Cross-Harness Handoff Block

Include a compact, scannable handoff summary at the end of a milestone session:

- **Completed Milestone & Commit SHA:** `<track/milestone>` at `<short-sha>`
- **Verified Gates:** exact pass counts (`tsc -b`, `oxlint`, `vitest`, `security:check`, Playwright E2E, CI workflow statuses)
- **Remaining Backlog:** ordered tracks from `docs/ROADMAP.md`
- **Ready-to-Paste Next Prompt:** self-contained prompt referencing `AGENTS.md`, `docs/EXECUTION_LOG.md`, `docs/EXECUTION_PLAN.md`, and `docs/ROADMAP.md`
