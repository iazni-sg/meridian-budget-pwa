# CLAUDE.md — Claude Code entry point

@AGENTS.md

`AGENTS.md` is the canonical cross-harness guide for this repository. The import above loads it into every Claude Code session here.

## Claude Code notes

- Workspace skills live in `.agents/skills/` (`meridian-qa-verify`, `meridian-release-handoff`, `meridian-parser-tdd`, `security-sentinel`). Claude Code does not auto-discover that folder: read the relevant `SKILL.md` by path before running the gate.
- Playwright E2E: `e2e/run_qa.py` uses `/usr/bin/google-chrome` when present and otherwise falls back to Playwright's bundled Chromium. If the Python `playwright` package is missing, install Chromium once with `uvx --from playwright playwright install chromium`, start the preview with `npx vite preview --host 127.0.0.1 --port 4173 --strictPort`, then run `uv run --with playwright python3 -u e2e/run_qa.py`. Stop the preview server afterwards and confirm port `4173` is released.
- The E2E suite is cumulative and stateful (see `AGENTS.md` §3): scenarios share one browser session and earlier scenarios change the data later ones see. Assert contracts and invariants, not a specific month's demo content.
- Populated `.ics` exports are asserted in `e2e/run_qa.py` (Scenarios 5 and 16, after Scenario 13 resets onto Starter data); empty-calendar `VCALENDAR` validity is covered in unit tests. See `AGENTS.md` §3 and `docs/EXECUTION_LOG.md`.
