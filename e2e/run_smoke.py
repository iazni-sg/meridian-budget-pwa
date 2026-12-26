"""Meridian Budget PWA — Fast Playwright Smoke Check (Tier T3 / CI).

Runs in <10s against the built production preview on http://127.0.0.1:4173/.
Uses ONLY stable navigation and shell IDs so it remains green across tab/card
reordering (including Track U2).
"""

import os
import sys
from playwright.sync_api import sync_playwright

BASE_URL = "http://127.0.0.1:4173/"
STABLE_NAV_IDS = [
    "#nav-home",
    "#nav-accounts",
    "#nav-overview",
    "#nav-budgets",
    "#nav-vault",
]


def launch_browser(p):
    for candidate in ("/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"):
        if os.path.exists(candidate):
            return p.chromium.launch(executable_path=candidate, headless=True)
    return p.chromium.launch(headless=True)


def assert_no_horizontal_overflow(page, label):
    overflow = page.evaluate(
        "() => document.documentElement.scrollWidth - window.innerWidth"
    )
    assert overflow <= 2, f"[{label}] Horizontal overflow detected: {overflow}px"


def run_theme_pass(browser, color_scheme):
    context = browser.new_context(
        viewport={"width": 390, "height": 844},
        device_scale_factor=2,
        color_scheme=color_scheme,
    )
    page = context.new_page()
    console_errors = []
    page_errors = []

    page.on(
        "console",
        lambda msg: console_errors.append(msg.text) if msg.type == "error" else None,
    )
    page.on("pageerror", lambda err: page_errors.append(str(err)))

    page.goto(BASE_URL, wait_until="domcontentloaded", timeout=15000)
    page.wait_for_selector("#nav-home", timeout=10000)
    page.wait_for_selector("#fab-quick-add", timeout=10000)

    if color_scheme == "light":
        # Toggle explicit light mode when theme toggle is present, fallback to attribute
        page.evaluate("() => { document.documentElement.dataset.theme = 'light'; }")

    for nav_id in STABLE_NAV_IDS:
        page.click(nav_id)
        page.wait_for_timeout(120)
        assert_no_horizontal_overflow(page, f"{color_scheme}:{nav_id}")
        fab = page.locator("#fab-quick-add")
        assert fab.is_visible(), f"[{color_scheme}:{nav_id}] #fab-quick-add not visible"

    context.close()
    assert not console_errors, f"[{color_scheme}] Console errors: {console_errors}"
    assert not page_errors, f"[{color_scheme}] Page errors: {page_errors}"


def main():
    with sync_playwright() as p:
        browser = launch_browser(p)
        try:
            run_theme_pass(browser, "dark")
            run_theme_pass(browser, "light")
        finally:
            browser.close()
    print("PASS e2e:smoke (dark + light, 5 tabs, 390x844, 0 errors, 0 overflow)")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(f"FAIL e2e:smoke: {exc}", file=sys.stderr)
        sys.exit(1)
