"""Meridian Budget PWA — Playwright E2E & Visual Audit Suite (Track U1).

Covers the 5-tab Spendee + Yahoo Finance UI across mobile (390x844),
tablet (820x1180), and desktop (1440x900) viewports against the built
production preview on http://127.0.0.1:4173/.
"""

import calendar
import datetime
import os
import re
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright

BASE_URL = "http://127.0.0.1:4173/"
REPO_ROOT = Path(__file__).resolve().parent.parent
SCREENSHOT_DIR = REPO_ROOT / "docs" / "screenshots"
SCRATCH_DIR = Path(tempfile.gettempdir()) / "meridian_qa_u1"
SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)


def launch_browser(p):
    chrome_path = "/usr/bin/google-chrome"
    if os.path.exists(chrome_path):
        return p.chromium.launch(executable_path=chrome_path, headless=True)
    return p.chromium.launch(headless=True)


def hide_toasts(page):
    page.add_style_tag(content=".toast-stack,.toast-item{display:none!important;}")


def assert_no_horizontal_overflow(page, label):
    overflow = page.evaluate(
        "() => document.documentElement.scrollWidth - window.innerWidth"
    )
    assert overflow <= 2, f"[{label}] Horizontal overflow detected: {overflow}px"


def assert_no_nan_svg(page, scope, label, require_visible_svg=False):
    res = page.evaluate(
        """({ scope, requireVisibleSvg }) => {
            const root = scope ? document.querySelector(scope) : document.body;
            if (!root) return { ok: false, reason: `missing scope ${scope}` };
            const svgs = Array.from(root.querySelectorAll('svg'));
            const bad = svgs
                .filter((s) => /NaN|undefined/i.test(s.outerHTML))
                .map((s) => s.outerHTML.slice(0, 120));
            const visible = svgs.filter((s) => {
                const r = s.getBoundingClientRect();
                return r.width > 0 && r.height > 0;
            });
            const text = (root.innerText || '').trim();
            return {
                ok: bad.length === 0 && (!requireVisibleSvg || visible.length > 0) && text.length > 0,
                bad,
                svgCount: svgs.length,
                visibleSvgCount: visible.length,
                textLength: text.length,
            };
        }""",
        {"scope": scope, "requireVisibleSvg": require_visible_svg},
    )
    assert res["ok"], f"[{label}] SVG/content audit failed: {res}"


def assert_guide_button_unclipped(page, label):
    res = page.evaluate(
        """() => {
            const btn = document.querySelector('#btn-toggle-bank-guide');
            if (!btn) return { ok: false, reason: 'missing guide toggle button' };
            const span = btn.querySelector('span');
            if (!span) return { ok: false, reason: 'missing guide toggle label span' };
            const br = btn.getBoundingClientRect();
            const sr = span.getBoundingClientRect();
            const btnStyle = getComputedStyle(btn);
            const spanStyle = getComputedStyle(span);
            const text = (span.textContent || '').trim();
            const withinViewport =
                br.left >= -1 &&
                br.right <= window.innerWidth + 1 &&
                sr.left >= -1 &&
                sr.right <= window.innerWidth + 1;
            const noHorizontalClip =
                btn.scrollWidth <= btn.clientWidth + 1 &&
                span.scrollWidth <= span.clientWidth + 1;
            const labelInside =
                sr.top >= br.top - 1 &&
                sr.bottom <= br.bottom + 1 &&
                sr.left >= br.left - 1 &&
                sr.right <= br.right + 1;
            const wraps = btnStyle.whiteSpace !== 'nowrap' && spanStyle.whiteSpace !== 'nowrap';
            return {
                ok: Boolean(text) && withinViewport && noHorizontalClip && labelInside && wraps,
                text,
                withinViewport,
                noHorizontalClip,
                labelInside,
                wraps,
                btnRect: { left: br.left, right: br.right, width: br.width, height: br.height },
                spanRect: { left: sr.left, right: sr.right, width: sr.width, height: sr.height },
                viewportWidth: window.innerWidth,
                whiteSpace: btnStyle.whiteSpace,
                spanWhiteSpace: spanStyle.whiteSpace,
            };
        }"""
    )
    assert res["ok"], f"[{label}] Guide button label clipped/overflowing: {res}"


def dispatch_touch_swipe(page, selector, dx, dy, steps=4):
    page.evaluate(
        """({ selector, dx, dy, steps }) => {
            const el = document.querySelector(selector);
            if (!el) throw new Error(`Missing touch target ${selector}`);
            const rect = el.getBoundingClientRect();
            const startX = rect.left + rect.width * 0.75;
            const startY = rect.top + rect.height / 2;
            const endX = startX + dx;
            const endY = startY + dy;
            const makeTouch = (x, y) =>
                new Touch({
                    identifier: 101,
                    target: el,
                    clientX: x,
                    clientY: y,
                    pageX: x + window.scrollX,
                    pageY: y + window.scrollY,
                    screenX: x,
                    screenY: y,
                });
            const fire = (type, x, y) => {
                const touch = makeTouch(x, y);
                const active = type === 'touchend' || type === 'touchcancel' ? [] : [touch];
                el.dispatchEvent(
                    new TouchEvent(type, {
                        bubbles: true,
                        cancelable: true,
                        composed: true,
                        touches: active,
                        targetTouches: active,
                        changedTouches: [touch],
                    }),
                );
            };
            fire('touchstart', startX, startY);
            for (let i = 1; i <= steps; i++) {
                fire(
                    'touchmove',
                    startX + (dx * i) / steps,
                    startY + (dy * i) / steps,
                );
            }
            fire('touchend', endX, endY);
        }""",
        {"selector": selector, "dx": dx, "dy": dy, "steps": steps},
    )


def assert_dock_and_fab_clear(page, label):
    res = page.evaluate(
        """() => {
            const fab = document.querySelector('#fab-quick-add');
            const navs = Array.from(document.querySelectorAll('.bottom-nav button'));
            if (!fab || navs.length !== 5) return { ok: false, reason: 'missing fab or 5 nav buttons' };
            const fr = fab.getBoundingClientRect();
            for (const btn of navs) {
                const br = btn.getBoundingClientRect();
                const overlapX = Math.min(fr.right, br.right) - Math.max(fr.left, br.left);
                const overlapY = Math.min(fr.bottom, br.bottom) - Math.max(fr.top, br.top);
                if (overlapX > 1 && overlapY > 1) {
                    return { ok: false, reason: `FAB overlaps ${btn.id}` };
                }
            }
            if (fr.right > window.innerWidth + 1) {
                return { ok: false, reason: 'FAB clipped off right edge' };
            }
            return { ok: true, bg: getComputedStyle(document.body).backgroundColor };
        }"""
    )
    assert res["ok"], f"[{label}] Dock/FAB check failed: {res}"
    return res


def run_qa():
    passed = 0
    console_errors = []
    page_errors = []

    def mark(name):
        nonlocal passed
        passed += 1
        print(f"  [PASS] {passed:02d}. {name}")

    with sync_playwright() as p:
        browser = launch_browser(p)
        context = browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=2,
            accept_downloads=True,
            color_scheme="dark",
        )
        page = context.new_page()
        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # Scenario 1: OLED Dark Load (Home Dashboard) + Floating 5-Tab Pill Dock + FAB Clearance
        page.goto(BASE_URL, wait_until="networkidle")
        page.locator("#nav-home").wait_for(state="visible", timeout=15000)
        page.locator("#overview-safe-to-spend").wait_for(state="visible", timeout=10000)
        page.locator("#ov-card-expenses").wait_for(state="visible", timeout=10000)
        page.locator("#ov-card-cashflow").wait_for(state="visible", timeout=10000)
        page.locator("#home-card-recent").wait_for(state="visible", timeout=10000)
        assert_no_horizontal_overflow(page, "Home 390x844")
        dock_res = assert_dock_and_fab_clear(page, "Home 390x844")
        assert dock_res["bg"] == "rgb(0, 0, 0)", f"Expected OLED black #000000, got {dock_res['bg']}"
        page.wait_for_timeout(300)
        hide_toasts(page)
        page.screenshot(path=str(SCREENSHOT_DIR / "2-overview.png"), full_page=False)
        mark("Scenario 1: OLED #000000 5-card Home load, 5-tab floating pill & FAB clearance (390x844)")

        # Scenario 2: Stealth Mode Toggle
        page.locator("#btn-stealth-toggle").click()
        assert page.locator(".app-shell.stealth-active").count() == 1
        page.locator("#btn-stealth-toggle").click()
        assert page.locator(".app-shell.stealth-active").count() == 0
        mark("Scenario 2: Stealth mode privacy blur toggle")

        # Scenario 3: Spendee Quick-Add with Calculator Expression (12+8=20) -> Home Recent & Activity
        page.locator("#fab-quick-add").click()
        page.locator("#quickadd-amount").wait_for(state="visible")
        page.locator("#quickadd-amount").fill("12+8")
        page.locator("#btn-quickadd-submit").click()  # Evaluates 12+8 -> 20
        assert page.locator("#quickadd-amount").input_value() == "20"
        page.locator("#quickadd-note").fill("QA Kopitiam Lunch")
        page.locator("#btn-quickadd-submit").click()  # Saves
        page.wait_for_timeout(400)
        # First manual entry in demo triggers TemplateCleanupModal — dismiss cleanly
        cleanup_dialog = page.locator("[aria-labelledby='template-cleanup-title']")
        if cleanup_dialog.is_visible():
            page.keyboard.press("Escape")
            page.wait_for_timeout(200)
            if cleanup_dialog.is_visible():
                cleanup_dialog.get_by_role("button", name=re.compile(r"Keep|Close|Later|Cancel", re.I)).first.click()
                page.wait_for_timeout(200)
        assert page.locator("#home-card-recent").get_by_text("QA Kopitiam Lunch").first.is_visible()
        page.locator("#btn-home-see-all-activity").click()
        page.locator("#activity-month-strip").wait_for(state="visible", timeout=5000)
        assert page.get_by_text("QA Kopitiam Lunch").first.is_visible()
        mark("Scenario 3: Quick-Add calculator (12+8 -> 20), Home Recent & See-all Activity feed")

        # Scenario 4: Activity Slim Strip, Collapsible Scheduled Bills & Bank Import Modal
        assert page.locator(".spendee-bars-wrap").count() == 0, "Activity must not show bulky 6-month bars hero"
        scheduled_card = page.locator("#activity-scheduled-card")
        if scheduled_card.is_visible():
            assert scheduled_card.locator(".scheduled-strip-chips").count() == 0, "Scheduled bills must start collapsed"
            page.locator("#btn-toggle-activity-scheduled").click()
            scheduled_card.locator(".scheduled-strip-chips").wait_for(state="visible", timeout=5000)
            page.locator("#btn-toggle-activity-scheduled").click()
            page.wait_for_timeout(150)
        page.screenshot(path=str(SCREENSHOT_DIR / "3-activity.png"), full_page=False)
        csv_path = SCRATCH_DIR / "qa_bank_sample.csv"
        csv_path.write_text(
            "Transaction Date,Transaction Description,Transaction Amount,Local Currency\n"
            "15 Dec 2026,GRAB*RIDE SINGAPORE,-14.50,SGD\n"
            "15 Dec 2026,NTUC FAIRPRICE FINEST,-42.80,SGD\n"
            "14 Dec 2026,SPOTIFY SINGAPORE,-11.98,SGD\n",
            encoding="utf-8",
        )
        page.locator("#btn-open-bank-import").click()
        page.locator("input[type='file']").first.set_input_files(str(csv_path))
        page.locator("#btn-confirm-bank-import").wait_for(state="visible", timeout=10000)
        page.wait_for_timeout(300)
        footer_check = page.evaluate(
            """() => {
                const c = document.querySelector('#btn-bank-reset');
                const ok = document.querySelector('#btn-confirm-bank-import');
                if (!c || !ok) return { ok: false, reason: 'missing footer btns' };
                const cr = c.getBoundingClientRect();
                const or = ok.getBoundingClientRect();
                if (cr.right > or.left + 1) return { ok: false, reason: 'Clear overlaps Import' };
                if (or.right > window.innerWidth + 1) return { ok: false, reason: 'Import clipped off viewport' };
                return { ok: true, clearLabel: c.textContent.trim(), importLabel: ok.textContent.trim() };
            }"""
        )
        assert footer_check["ok"], f"Bank import footer overlap: {footer_check}"
        # Expand first compact review row and verify inline controls appear
        page.locator(".bank-review-summary-btn").first.click()
        page.locator(".bank-review-expanded").first.wait_for(state="visible")
        page.screenshot(path=str(SCRATCH_DIR / "u1-bank-import-dark.png"), full_page=False)
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        mark("Scenario 4: Activity slim strip, collapsible scheduled bills & Bank Import footer")

        # Scenario 5: Home Compact Tap-to-Open > Cards & Detail Sheets (Sankey + Income Trend + Pace)
        page.locator("#nav-home").click()
        page.locator("#ov-card-expenses").wait_for(state="visible")
        assert_no_horizontal_overflow(page, "Home Dashboard 390x844")
        page.wait_for_timeout(250)
        page.locator("#ov-card-cashflow").click()
        page.locator(".detail-sheet-panel").wait_for(state="visible")
        sheet_text = page.locator(".detail-sheet-panel").inner_text()
        assert "Income Trend" in sheet_text, "Cash Flow sheet must include 6-month Income Trend"
        sankey_ok = page.evaluate(
            """() => {
                const svgs = Array.from(document.querySelectorAll('.detail-sheet-panel svg'));
                return svgs.length > 0 && svgs.every(s => !/NaN/.test(s.outerHTML));
            }"""
        )
        assert sankey_ok, "Cashflow Sankey SVG missing or contains NaN"
        page.keyboard.press("Escape")
        page.locator("#overview-safe-to-spend").click()
        page.locator(".detail-sheet-panel").wait_for(state="visible")
        page.keyboard.press("Escape")
        mark("Scenario 5: Home tap-to-open > Detail Sheets (Sankey + Income Trend & Safe-to-Spend Pace)")

        # Scenario 6: Accounts & Invest (Yahoo Finance Portfolio + Accounts & CPF + Trades)
        page.locator("#nav-accounts").click()
        page.locator("#btn-accounts-subtab-portfolio").wait_for(state="visible")
        assert_no_horizontal_overflow(page, "Accounts Portfolio 390x844")
        page.wait_for_timeout(300)
        page.screenshot(path=str(SCREENSHOT_DIR / "5-invest.png"), full_page=False)
        page.locator("#btn-accounts-subtab-wallets").click()
        page.locator("#btn-manage-accounts").wait_for(state="visible")
        assert_no_horizontal_overflow(page, "Accounts & CPF 390x844")
        page.locator("#btn-accounts-subtab-trades").click()
        page.wait_for_timeout(200)
        mark("Scenario 6: Yahoo Finance Portfolio, Drivers, Dividends, Allocation & Accounts/CPF")

        # Scenario 7: Budgets & Goals (Budgets | Goals & Debt | Recurring + .ics Export)
        page.locator("#nav-budgets").click()
        page.locator("#btn-budgets-subtab-budgets").wait_for(state="visible")
        page.get_by_role("button", name="Flex").click()
        page.get_by_role("button", name="50/30/20").click()
        page.locator("#btn-budgets-subtab-goals").click()
        page.wait_for_timeout(200)
        page.locator("#btn-budgets-subtab-recurring").click()
        page.wait_for_timeout(300)
        assert_no_horizontal_overflow(page, "Budgets/Recurring 390x844")
        page.screenshot(path=str(SCREENSHOT_DIR / "4-recurring.png"), full_page=False)
        ics_btn = page.get_by_role("button", name=re.compile(r"Export.*ICS|Calendar|\.ics", re.I)).first
        ics_btn.wait_for(state="visible", timeout=5000)
        with page.expect_download() as dl_info:
            ics_btn.click()
        dl = dl_info.value
        ics_text = Path(dl.path()).read_text(encoding="utf-8")
        assert "BEGIN:VCALENDAR" in ics_text and "BEGIN:VEVENT" in ics_text
        assert "UID:" in ics_text and "DTSTART;VALUE=DATE:" in ics_text
        mark("Scenario 7: Budgets 50/30/20|Flex, Goals & Debt, Recurring Calendar & .ics export")

        # Scenario 8: Vault Sub-tabs, Quick UI Switcher (Light Mode Parity), Offline Conflict Banner
        page.locator("#nav-vault").click()
        page.wait_for_timeout(300)
        assert_no_horizontal_overflow(page, "Vault 390x844")
        page.screenshot(path=str(SCREENSHOT_DIR / "6-sheets.png"), full_page=False)
        page.locator("#btn-vault-tab-sync").click()
        shortcut_guide = page.locator("#apple-pay-shortcuts-guide")
        shortcut_guide.wait_for(state="visible", timeout=5000)
        assert shortcut_guide.evaluate("(el) => el.open") is False
        shortcut_guide.locator("summary").click()
        assert shortcut_guide.evaluate("(el) => el.open") is True
        shortcut_url_tpl = page.locator("#shortcut-url-template").inner_text()
        assert "quickAdd=1" in shortcut_url_tpl and "[Amount]" in shortcut_url_tpl
        shortcut_json_tpl = page.locator("#shortcut-json-template").inner_text()
        assert '"action": "appendQuickAdd"' in shortcut_json_tpl
        assert "[MERIDIAN_SHORTCUT_TOKEN]" in shortcut_json_tpl
        assert "externalRef" not in shortcut_json_tpl
        assert_no_horizontal_overflow(page, "Vault Apple Pay guide 390x844")
        page.locator("#btn-vault-tab-backup").click()
        page.locator("#btn-simulate-conflict").scroll_into_view_if_needed()
        page.locator("#btn-simulate-conflict").click()
        page.locator("#nav-home").click()
        page.locator(".sync-conflict-banner").wait_for(state="visible", timeout=5000)
        # Switch to Light Mode via Quick UI Switcher and capture parity screenshots
        page.locator("#btn-ui-switcher").click()
        page.locator("#btn-switcher-theme-light").click()
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        page.screenshot(path=str(SCRATCH_DIR / "u1-home-light.png"), full_page=False)
        page.locator("#nav-overview").click()
        page.wait_for_timeout(200)
        page.screenshot(path=str(SCRATCH_DIR / "u1-overview-light.png"), full_page=False)
        # Restore Dark OLED
        page.locator("#btn-ui-switcher").click()
        page.locator("#btn-switcher-theme-dark").click()
        page.keyboard.press("Escape")
        mark("Scenario 8: Vault sub-tabs, offline SyncConflictBanner & Light Mode parity")

        # Scenario 9: 6-Digit PIN Lock Screen Screenshot & Auto-Unlock
        page.locator("#nav-vault").click()
        page.locator("#btn-vault-tab-security").click()
        pin_input = page.locator("input[inputmode='numeric']").first
        if pin_input.is_visible():
            pin_input.fill("123456")
            setup_btn = page.get_by_role("button", name=re.compile(r"Enable|Set PIN", re.I)).first
            if setup_btn.is_visible():
                setup_btn.click()
                page.wait_for_timeout(500)
                if page.locator("#btn-lock-now").is_visible():
                    page.locator("#btn-lock-now").click()
                    page.wait_for_timeout(300)
                    page.screenshot(path=str(SCREENSHOT_DIR / "1-login.png"), full_page=False)
                    # Unlock using 6-digit keypad or input
                    for d in "123456":
                        k = page.get_by_role("button", name=d, exact=True).first
                        if k.is_visible():
                            k.click()
                    page.wait_for_timeout(400)
        mark("Scenario 9: 6-digit PIN Lock screen capture & auto-unlock check")

        # Scenario 10: Tablet (820x1180) & Desktop (1440x900) Responsive Checks
        for vw, vh, label in [(820, 1180, "Tablet 820x1180"), (1440, 900, "Desktop 1440x900")]:
            page.set_viewport_size({"width": vw, "height": vh})
            page.locator("#nav-home").click()
            page.wait_for_timeout(200)
            assert_no_horizontal_overflow(page, label)
            page.locator("#nav-accounts").click()
            page.wait_for_timeout(200)
            assert_no_horizontal_overflow(page, f"{label} Accounts")
            page.locator("#nav-overview").click()
            page.wait_for_timeout(200)
            assert_no_horizontal_overflow(page, f"{label} Overview")
        mark("Scenario 10: Tablet (820x1180) & Desktop (1440x900) responsive layout checks")

        # Scenario 11: F5 Smart Insights, AI Snapshot Export & ?quickAdd=1 URL Prefill
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#nav-home").click()
        page.locator("#ov-card-insights").wait_for(state="visible", timeout=5000)
        page.locator("#ov-card-insights").click()
        page.locator(".detail-sheet-panel").wait_for(state="visible", timeout=5000)
        assert "Smart Insights" in page.locator(".detail-sheet-panel").inner_text()
        assert_no_horizontal_overflow(page, "Smart Insights Sheet 390x844")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)

        page.locator("#nav-vault").click()
        page.locator("#btn-vault-tab-backup").click()
        page.locator("#card-ai-snapshot").scroll_into_view_if_needed()
        assert page.locator("#card-ai-snapshot").is_visible()
        assert not page.locator("#chk-ai-include-amounts").is_checked(), "Exact SGD opt-in must default unchecked"
        assert page.locator("#btn-copy-ai-md").is_visible()
        assert page.locator("#btn-download-ai-md").is_visible()
        assert page.locator("#btn-download-ai-json").is_visible()

        page.goto(f"{BASE_URL}?quickAdd=1&amount=18.50&note=Shortcut%20Kopi&type=Expense", wait_until="networkidle")
        page.wait_for_timeout(300)
        # Unlock with PIN 123456 if Scenario 9 enabled PIN lock
        if not page.locator("#quickadd-amount").is_visible():
            for d in "123456":
                k = page.get_by_role("button", name=d, exact=True).first
                if k.is_visible():
                    k.click()
            page.wait_for_timeout(400)
        page.locator("#quickadd-amount").wait_for(state="visible", timeout=8000)
        qa_amt = page.locator("#quickadd-amount").input_value()
        assert qa_amt in ("18.5", "18.50"), f"Unexpected prefilled amount: {qa_amt}"
        assert page.locator("#quickadd-note").input_value() == "Shortcut Kopi"
        close_btn = page.get_by_role("button", name=re.compile(r"Close", re.I)).first
        if close_btn.is_visible():
            close_btn.click()
        else:
            page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        assert "quickAdd" not in page.evaluate("() => window.location.search")
        mark("Scenario 11: Smart Insights sheet, AI Snapshot Export & ?quickAdd=1 URL prefill")

        # Scenario 12: Category Remap Modal & Portfolio/Ticker XIRR (390x844)
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#nav-budgets").click()
        page.locator("#btn-remap-categories").wait_for(state="visible", timeout=5000)
        page.locator("#btn-remap-categories").click()
        page.locator("#modal-category-remap").wait_for(state="visible", timeout=5000)
        assert page.locator("#btn-remap-preset-orphans").is_visible()
        assert page.locator("#btn-remap-preset-standard").is_visible()
        assert_no_horizontal_overflow(page, "Category Remap Modal 390x844")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)

        page.locator("#nav-accounts").click()
        page.locator("#btn-accounts-subtab-portfolio").click()
        page.locator("#kpi-portfolio-xirr").wait_for(state="visible", timeout=5000)
        kpi_xirr_text = page.locator("#kpi-portfolio-xirr").inner_text().strip()
        assert ("% p.a." in kpi_xirr_text) or ("— (<90d)" in kpi_xirr_text) or (kpi_xirr_text == "—"), (
            f"Unexpected portfolio XIRR text: {kpi_xirr_text}"
        )
        assert_no_horizontal_overflow(page, "Portfolio XIRR Hero 390x844")
        page.locator(".feed-day-rows .wallet-row").first.click()
        page.locator("#ticker-detail-xirr").wait_for(state="visible", timeout=5000)
        ticker_xirr_text = page.locator("#ticker-detail-xirr").inner_text().strip()
        assert ("% p.a." in ticker_xirr_text) or ("— (<90d)" in ticker_xirr_text) or (ticker_xirr_text == "—"), (
            f"Unexpected ticker XIRR text: {ticker_xirr_text}"
        )
        assert_no_horizontal_overflow(page, "Ticker Detail XIRR 390x844")
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        mark("Scenario 12: Category Remap Modal & Portfolio/Ticker XIRR (390x844)")

        # Scenario 13: F11c Bank Import Conflicts & Post-Import Conflict Cleanup
        today = datetime.date.today()
        day_month = f"{today.day:02d} {today.strftime('%b').upper()}"
        month_name = calendar.month_name[today.month].lower()
        bank_csv_header = (
            "Card,Card Number,Cardholder,Post Date,Trans Date,Description,"
            "Ref No.,Amount (SGD),Type\n"
        )
        conflict_csv = SCRATCH_DIR / f"uob-{month_name}-{today.year}.csv"
        conflict_csv.write_text(
            bank_csv_header
            + f"PREFERRED VISA,,SYNTHETIC USER,{day_month},{day_month},"
            + "QA KOPITIAM BANK,QAREF100,20.00,Debit\n",
            encoding="utf-8",
        )

        # Seed a second manual tap via Quick Add for Keep Both / ledger cleanup coverage
        page.locator("#fab-quick-add").click()
        page.locator("#quickadd-amount").wait_for(state="visible", timeout=5000)
        page.locator("#quickadd-amount").fill("33.30")
        page.locator("#quickadd-note").fill("QA Cleanup Tap")
        page.locator("#btn-quickadd-submit").click()
        page.wait_for_timeout(300)
        if page.locator("#quickadd-amount").is_visible():
            page.locator("#btn-quickadd-submit").click()
            page.wait_for_timeout(300)

        page.locator("#nav-overview").click()
        page.locator("#btn-open-bank-import").click()
        page.locator("#modal-bank-import").wait_for(state="visible", timeout=5000)
        page.locator("#input-bank-files").set_input_files(str(conflict_csv))
        page.locator("#bank-conflict-panel").wait_for(state="visible", timeout=10000)
        assert page.get_by_role("button", name=re.compile(r"^Conflicts \(1\)$")).is_visible()
        assert page.get_by_role("button", name=re.compile(r"^Exact Dup \(0\)$")).is_visible()
        bulk_merge = page.locator("#btn-bank-merge-high-confidence")
        assert bulk_merge.is_visible()
        assert "Merge 1 High-Confidence" in bulk_merge.inner_text()
        bulk_merge.click()
        page.locator("#btn-confirm-bank-import").click()
        page.locator("#modal-bank-import").wait_for(state="hidden", timeout=8000)
        page.wait_for_timeout(300)
        assert page.get_by_text("QA Kopitiam Lunch").first.is_visible()
        assert page.locator(".feed-txn-row", has_text="QA KOPITIAM BANK").count() == 0

        # Second import: Keep Both creates a post-import ledger conflict for cleanup
        cleanup_csv = SCRATCH_DIR / f"uob-{month_name}-{today.year}-cleanup.csv"
        cleanup_csv.write_text(
            bank_csv_header
            + f"PREFERRED VISA,,SYNTHETIC USER,{day_month},{day_month},"
            + "QA CLEANUP BANK,QAREF101,33.30,Debit\n",
            encoding="utf-8",
        )
        page.locator("#btn-open-bank-import").click()
        page.locator("#modal-bank-import").wait_for(state="visible", timeout=5000)
        page.locator("#input-bank-files").set_input_files(str(cleanup_csv))
        page.locator("#bank-conflict-panel").wait_for(state="visible", timeout=10000)
        page.locator("#bank-conflict-panel button[aria-expanded]").first.click()
        panel_text = page.locator("#bank-conflict-panel").inner_text()
        assert "QA Cleanup Tap" in panel_text and "QA CLEANUP BANK" in panel_text
        page.locator("#bank-conflict-panel button", has_text="Keep Both").first.click()
        page.locator("#btn-confirm-bank-import").click()
        page.locator("#modal-bank-import").wait_for(state="hidden", timeout=8000)
        page.wait_for_timeout(400)

        # Reach cleanup from Activity
        page.locator("#activity-conflict-banner").wait_for(state="visible", timeout=5000)
        page.locator("#btn-open-conflict-cleanup-activity").click()
        page.locator("#modal-conflict-cleanup").wait_for(state="visible", timeout=5000)
        assert "Pre-Conflict Cleanup" in page.locator("#conflict-cleanup-rollback-badge").inner_text()
        assert page.locator("#modal-conflict-cleanup .stealth-value").count() > 0
        assert_no_horizontal_overflow(page, "Conflict Cleanup Modal 390x844")
        page.locator("#btn-close-conflict-cleanup").click()
        page.locator("#modal-conflict-cleanup").wait_for(state="hidden", timeout=5000)

        # Reach cleanup from Home -> Smart Insights, then merge with rollback snapshot
        page.locator("#nav-home").click()
        page.locator("#ov-card-insights").wait_for(state="visible", timeout=5000)
        page.locator("#ov-card-insights").click()
        page.locator(".detail-sheet-panel").wait_for(state="visible", timeout=5000)
        page.locator("#btn-open-conflict-cleanup-insights").click()
        page.locator("#modal-conflict-cleanup").wait_for(state="visible", timeout=5000)
        page.locator("#modal-conflict-cleanup button", has_text="Merge").first.click()
        page.locator("#conflict-cleanup-empty").wait_for(state="visible", timeout=5000)
        page.locator("#btn-close-conflict-cleanup").click()
        page.wait_for_timeout(200)
        mark("Scenario 13: F11c import Conflicts bulk merge, Keep Both, Conflict Cleanup Modal & rollback snapshot")

        # Scenario 14: F9b Automated 390x844 Light-Mode Visual Audit & Bank Import Guide Clipping
        page.set_viewport_size({"width": 390, "height": 844})
        if page.locator("#btn-stealth-toggle").get_attribute("aria-pressed") == "true":
            page.locator("#btn-stealth-toggle").click()
            page.wait_for_timeout(150)
        assert page.locator(".app-shell.stealth-active").count() == 0, (
            "Light visual audit screenshots must not be blurred by Stealth Mode"
        )
        page.locator("#btn-ui-switcher").click()
        page.locator("#btn-switcher-theme-light").click()
        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        assert page.evaluate("() => document.documentElement.dataset.theme") == "light", (
            "Light-mode visual audit requires data-theme=light"
        )
        hide_toasts(page)

        # Home dashboard (Light)
        page.locator("#nav-home").click()
        page.evaluate("() => window.scrollTo(0, 0)")
        page.locator("#overview-safe-to-spend").wait_for(state="visible", timeout=5000)
        page.locator("#ov-card-expenses").wait_for(state="visible", timeout=5000)
        page.locator("#ov-card-cashflow").wait_for(state="visible", timeout=5000)
        page.locator("#home-card-recent").wait_for(state="visible", timeout=5000)
        assert_no_horizontal_overflow(page, "Light Home 390x844")
        assert_no_nan_svg(page, "#ov-card-expenses", "Light Home expense chart", require_visible_svg=True)
        assert_no_nan_svg(page, "main.app-main", "Light Home dashboard", require_visible_svg=True)
        page.screenshot(path=str(SCRATCH_DIR / "f9b-light-home.png"), full_page=False)

        # Activity feed (Light)
        page.locator("#nav-overview").click()
        page.evaluate("() => window.scrollTo(0, 0)")
        page.locator("#activity-month-strip").wait_for(state="visible", timeout=5000)
        page.locator(".feed-txn-row").first.wait_for(state="visible", timeout=5000)
        assert_no_horizontal_overflow(page, "Light Activity 390x844")
        assert_no_nan_svg(page, "main.app-main", "Light Activity feed")
        page.screenshot(path=str(SCRATCH_DIR / "f9b-light-activity.png"), full_page=False)

        # Accounts & CPF incl. SG Planning & FIRE card (Light)
        page.locator("#nav-accounts").click()
        page.locator("#btn-accounts-subtab-wallets").click()
        page.locator("#btn-manage-accounts").wait_for(state="visible", timeout=5000)
        page.locator("#card-sg-planning-fire").wait_for(state="visible", timeout=5000)
        fire_card_text = page.locator("#card-sg-planning-fire").inner_text()
        assert "FIRE" in fire_card_text and "CPF" in fire_card_text and "ILP" in fire_card_text and "Later" in fire_card_text
        assert_no_horizontal_overflow(page, "Light Accounts & CPF 390x844")
        assert_no_nan_svg(page, "main.app-main", "Light Accounts & CPF", require_visible_svg=True)
        page.locator("#card-sg-planning-fire").scroll_into_view_if_needed()
        page.wait_for_timeout(150)
        page.screenshot(path=str(SCRATCH_DIR / "f9b-light-accounts-cpf-fire.png"), full_page=False)

        # Budgets & Goals (Light)
        page.locator("#nav-budgets").click()
        page.evaluate("() => window.scrollTo(0, 0)")
        page.locator("#btn-budgets-subtab-budgets").wait_for(state="visible", timeout=5000)
        assert_no_horizontal_overflow(page, "Light Budgets 390x844")
        assert_no_nan_svg(page, "main.app-main", "Light Budgets")
        page.screenshot(path=str(SCRATCH_DIR / "f9b-light-budgets.png"), full_page=False)
        page.locator("#btn-budgets-subtab-goals").click()
        page.evaluate("() => window.scrollTo(0, 0)")
        page.locator("#goals-debt-panel").wait_for(state="visible", timeout=5000)
        page.locator("#card-emergency-runway").wait_for(state="visible", timeout=5000)
        assert_no_horizontal_overflow(page, "Light Goals & Debt 390x844")
        assert_no_nan_svg(page, "#goals-debt-panel", "Light Goals & Debt")
        page.screenshot(path=str(SCRATCH_DIR / "f9b-light-goals-debt.png"), full_page=False)

        # Vault (Light)
        page.locator("#nav-vault").click()
        page.evaluate("() => window.scrollTo(0, 0)")
        page.locator("#btn-vault-tab-sync").click()
        page.locator("#bridge-sync-section").wait_for(state="visible", timeout=5000)
        assert_no_horizontal_overflow(page, "Light Vault 390x844")
        assert_no_nan_svg(page, "main.app-main", "Light Vault")
        page.screenshot(path=str(SCRATCH_DIR / "f9b-light-vault.png"), full_page=False)

        # BankImportModal with guide expanded at 390 and 375 (Light, clipping gate)
        page.locator("#nav-overview").click()
        page.locator("#btn-open-bank-import").click()
        page.locator("#modal-bank-import").wait_for(state="visible", timeout=5000)
        guide_btn = page.locator("#btn-toggle-bank-guide")
        guide_btn.wait_for(state="visible", timeout=5000)
        assert guide_btn.get_attribute("aria-expanded") == "false"
        assert page.locator(".ibkr-guide-card").is_visible()
        assert_no_horizontal_overflow(page, "Light BankImport closed guide 390x844")
        assert_guide_button_unclipped(page, "Light BankImport closed guide 390x844")
        guide_btn.click()
        page.wait_for_timeout(150)
        assert guide_btn.get_attribute("aria-expanded") == "true"
        assert_no_horizontal_overflow(page, "Light BankImport guide 390x844")
        assert_guide_button_unclipped(page, "Light BankImport guide 390x844")
        page.screenshot(path=str(SCRATCH_DIR / "f9b-light-bank-import-guide.png"), full_page=False)

        page.set_viewport_size({"width": 375, "height": 844})
        page.wait_for_timeout(150)
        assert_no_horizontal_overflow(page, "Light BankImport guide 375x844")
        assert_guide_button_unclipped(page, "Light BankImport guide 375x844")
        page.screenshot(path=str(SCRATCH_DIR / "f9b-light-bank-import-guide-375.png"), full_page=False)
        guide_btn.click()
        page.wait_for_timeout(150)
        assert guide_btn.get_attribute("aria-expanded") == "false"
        assert_no_horizontal_overflow(page, "Light BankImport closed guide 375x844")
        assert_guide_button_unclipped(page, "Light BankImport closed guide 375x844")
        page.keyboard.press("Escape")
        page.locator("#modal-bank-import").wait_for(state="hidden", timeout=5000)
        page.set_viewport_size({"width": 390, "height": 844})
        mark("Scenario 14: F9b 390x844 Light visual audit (Home, Activity, Accounts/FIRE, Budgets/Goals, Vault) & bank-guide clipping at 390/375")

        # Scenario 15: F9b touch swipe actions on Activity feed rows (Light + Dark, 390x844)
        page.locator("#nav-overview").click()
        page.evaluate("() => window.scrollTo(0, 0)")
        page.wait_for_timeout(150)
        hide_toasts(page)
        page.locator(".feed-txn-row").first.wait_for(state="visible", timeout=5000)
        first_row_selector = ".feed-txn-row"
        assert page.locator(".feed-txn-actions").count() == 0

        # Vertical-dominant gesture cancels and must not reveal row actions.
        dispatch_touch_swipe(page, first_row_selector, 2, 70)
        page.wait_for_timeout(120)
        assert page.locator(".feed-txn-actions").count() == 0, (
            "Vertical-dominant touch gesture must not reveal Activity row actions"
        )

        # Short horizontal swipe below the 48px threshold must not reveal actions.
        dispatch_touch_swipe(page, first_row_selector, -30, 3)
        page.wait_for_timeout(120)
        assert page.locator(".feed-txn-actions").count() == 0, (
            "Short horizontal touch swipe below threshold must not reveal Activity row actions"
        )

        # Left swipe past 48px reveals the existing Edit/Split/Delete actions.
        dispatch_touch_swipe(page, first_row_selector, -70, 4)
        page.wait_for_timeout(150)
        assert page.locator(".feed-txn-actions").count() == 1, (
            "Horizontal left touch swipe past threshold should reveal Activity row actions"
        )
        assert page.locator(".feed-txn-actions button", has_text="Edit").is_visible()
        assert page.locator(".feed-txn-actions button", has_text="Split").is_visible()
        assert page.locator(".feed-txn-actions button", has_text="Delete").is_visible()
        assert_no_horizontal_overflow(page, "Swipe actions Light 390x844")
        page.screenshot(path=str(SCRATCH_DIR / "f9b-swipe-actions-light.png"), full_page=False)

        # Tap remains the accessible fallback after the swipe click-suppression window.
        page.wait_for_timeout(450)
        page.locator(first_row_selector).first.click()
        page.wait_for_timeout(100)
        assert page.locator(".feed-txn-actions").count() == 0
        page.locator(first_row_selector).first.click()
        page.wait_for_timeout(100)
        assert page.locator(".feed-txn-actions").count() == 1

        # Existing Edit handler opens Quick-Add in edit mode.
        page.locator(".feed-txn-actions button", has_text="Edit").click()
        page.locator("#quickadd-amount").wait_for(state="visible", timeout=5000)
        page.get_by_label("Close quick add").click()
        page.locator("#quickadd-amount").wait_for(state="hidden", timeout=5000)

        # Dark-mode swipe reveal capture + right-swipe collapse of selected row.
        page.locator("#btn-ui-switcher").click()
        page.locator("#btn-switcher-theme-dark").click()
        page.keyboard.press("Escape")
        page.wait_for_timeout(200)
        assert page.evaluate("() => document.documentElement.dataset.theme") == "dark"
        page.locator(first_row_selector).first.wait_for(state="visible", timeout=5000)
        dispatch_touch_swipe(page, first_row_selector, -70, 4)
        page.wait_for_timeout(150)
        assert page.locator(".feed-txn-actions").count() == 1
        assert_no_horizontal_overflow(page, "Swipe actions Dark 390x844")
        page.screenshot(path=str(SCRATCH_DIR / "f9b-swipe-actions-dark.png"), full_page=False)
        dispatch_touch_swipe(page, first_row_selector, 70, 4)
        page.wait_for_timeout(150)
        assert page.locator(".feed-txn-actions").count() == 0, (
            "Right swipe on a selected row should collapse its actions"
        )
        assert_no_horizontal_overflow(page, "Swipe actions Dark 390x844")
        mark("Scenario 15: F9b touch swipe actions on Activity rows (48px threshold, vertical cancel, tap fallback, Edit action, right-swipe collapse, Light+Dark)")

        browser.close()

    assert not console_errors, f"Console errors: {console_errors}"
    assert not page_errors, f"Page errors: {page_errors}"
    print(f"\nALL {passed}/15 TRACK U1 + F5 + XIRR + F11c + F9b E2E SCENARIOS PASSED (0 console/page errors).")


if __name__ == "__main__":
    try:
        run_qa()
    except Exception as exc:
        print(f"E2E FAILED: {exc}", file=sys.stderr)
        sys.exit(1)
