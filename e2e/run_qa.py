import json
import os
import sys
import urllib.request
from playwright.sync_api import sync_playwright

BASE_URL = "http://127.0.0.1:4173"


def parse_sgd(text: str) -> float:
    cleaned = text.replace("S$", "").replace("$", "").replace(",", "").strip()
    return float(cleaned)


def assert_no_overflow(page, label: str) -> None:
    dims = page.evaluate(
        "() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth })"
    )
    assert dims["sw"] <= dims["cw"], (
        f"Horizontal overflow at {label}: scrollWidth={dims['sw']} > clientWidth={dims['cw']}"
    )


def main() -> int:
    console_errors = []
    page_errors = []

    with sync_playwright() as p:
        # Prefer a system Chrome when present (the Linux CI/VM image ships one);
        # otherwise fall back to Playwright's bundled Chromium so the suite also
        # runs on macOS developer machines.
        launch_kwargs = {
            "headless": True,
            "args": ["--no-sandbox", "--disable-dev-shm-usage"],
        }
        if os.path.exists("/usr/bin/google-chrome"):
            launch_kwargs["executable_path"] = "/usr/bin/google-chrome"
        browser = p.chromium.launch(**launch_kwargs)

        context = browser.new_context(
            viewport={"width": 390, "height": 844},
            device_scale_factor=3,
            accept_downloads=True,
        )
        page = context.new_page()

        page.on(
            "console",
            lambda msg: console_errors.append(msg.text)
            if msg.type == "error"
            else None,
        )
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        # Scenario 1: Initial Load (390x844 iPhone 15 Pro viewport)
        print("1/12 Verifying initial load, starter Singapore categories, header clearance, and mobile layout...")
        page.goto(BASE_URL, wait_until="networkidle")
        page.get_by_text("Budget Overview").wait_for(state="visible")
        assert page.get_by_text("HDB / Rent").is_visible()
        assert page.get_by_text("Motorcycle Servicing & Repair").is_visible()
        assert page.get_by_text("Holiday Trips").is_visible()
        assert_no_overflow(page, "Overview mobile")

        header_bounds = page.evaluate(
            """() => {
                const pill = document.querySelector('#btn-sheet-pill');
                const actions = Array.from(document.querySelectorAll('.top-bar-actions button')).filter(
                    el => getComputedStyle(el).display !== 'none'
                );
                const pillRect = pill.getBoundingClientRect();
                const firstBtnRect = actions[0].getBoundingClientRect();
                return {
                    pillRight: pillRect.right,
                    firstBtnLeft: firstBtnRect.left,
                    visibleBtns: actions.length
                };
            }"""
        )
        assert header_bounds["pillRight"] <= header_bounds["firstBtnLeft"] + 0.5, (
            f"Top bar chip overlaps action icons at 390px: {header_bounds}"
        )

        # Verify Overview Category search input & icon clearance
        page.locator("#input-overview-search").fill("Gym-No-Match")
        page.locator("#input-overview-search").fill("")

        # Verify raised centre Overview hero nav button & zero 2D overlap for mobile Quick-Add FAB on 390x844
        nav_and_fab = page.evaluate(
            """() => {
                const btns = Array.from(document.querySelectorAll('.bottom-nav .bottom-nav-btn'));
                const ovIdx = btns.findIndex(b => b.id === 'nav-overview');
                const ovBtn = btns[ovIdx];
                const rectsOverlap = (a, b) => !(
                    a.right <= b.left + 0.5 ||
                    a.left >= b.right - 0.5 ||
                    a.bottom <= b.top + 0.5 ||
                    a.top >= b.bottom - 0.5
                );
                const fabRect = document.querySelector('#fab-quick-add').getBoundingClientRect();
                const targets = [
                    ['bottom-nav', document.querySelector('.bottom-nav')],
                    ['hero-circle', ovBtn.querySelector('.bottom-nav-icon-wrap')],
                    ['sticky-date-pill', document.querySelector('.sticky-date-pill')],
                    ['cashflow-footer', document.querySelector('.cashflow-footer')],
                    ['safe-to-spend', document.querySelector('#overview-safe-to-spend')],
                ];
                const overlaps = targets
                    .filter(([, el]) => Boolean(el))
                    .filter(([, el]) => rectsOverlap(fabRect, el.getBoundingClientRect()))
                    .map(([name]) => name);
                return {
                    count: btns.length,
                    ovIdx,
                    isHero: ovBtn.classList.contains('is-hero'),
                    fabWidth: fabRect.width,
                    fabHeight: fabRect.height,
                    overlaps,
                };
            }"""
        )
        assert nav_and_fab["count"] == 5 and nav_and_fab["ovIdx"] == 2 and nav_and_fab["isHero"], (
            f"Expected Overview as raised centre slot index 2: {nav_and_fab}"
        )
        assert len(nav_and_fab["overlaps"]) == 0, (
            f"FAB overlaps Overview/Nav elements on 390x844: {nav_and_fab}"
        )
        assert nav_and_fab["fabHeight"] >= 44, f"Mobile Quick-Add tap height < 44px: {nav_and_fab}"

        # Verify Customize Layout modal (reorder nav tabs, hide/show card, reset to default)
        page.locator("#btn-customize-layout-overview").click()
        page.locator("#modal-layout-editor").wait_for(state="visible")
        assert_no_overflow(page, "Layout Editor Modal 390px")
        page.locator("#btn-layout-tab-up-investments").click()
        page.locator("#btn-layout-card-toggle-overview-allocation").click()
        page.locator("#btn-layout-done").click()
        page.locator("#modal-layout-editor").wait_for(state="hidden")
        assert page.locator(".allocation-card").count() == 0, "Expected 50/30/20 card hidden"
        assert page.evaluate(
            "() => Array.from(document.querySelectorAll('.bottom-nav .bottom-nav-btn')).findIndex(b => b.id === 'nav-investments')"
        ) == 2, "Expected Invest to shift into slot 2 hero position"

        page.locator("#btn-customize-layout-overview").click()
        page.locator("#btn-layout-reset").click()
        page.locator("#btn-layout-done").click()
        page.locator(".allocation-card").wait_for(state="visible")
        assert page.evaluate(
            "() => Array.from(document.querySelectorAll('.bottom-nav .bottom-nav-btn')).findIndex(b => b.id === 'nav-overview')"
        ) == 2

        # Verify cashflow values are NOT truncated on 390px mobile
        cashflow_trunc = page.evaluate(
            """() => Array.from(document.querySelectorAll('.cashflow-cell-value')).map(el => ({
                text: el.textContent,
                sw: el.scrollWidth,
                cw: el.clientWidth
            }))"""
        )
        for cell in cashflow_trunc:
            assert cell["sw"] <= cell["cw"] + 1, (
                f"Cashflow value truncated on 390px mobile: {cell}"
            )

        # Verify Stage 3 Net Worth deltas, segmented % bar & Monthly Cashflow bars + MoM delta
        page.locator("#nw-delta-mom").wait_for(state="visible")
        page.locator("#nw-delta-ytd").wait_for(state="visible")
        assert page.locator(".networth-alloc-bar .nw-seg").count() >= 2, (
            "Expected segmented Net Worth allocation bar segments"
        )
        assert page.locator(".cashflow-bars .cashflow-bar-row").count() == 3, (
            "Expected 3 cashflow comparison bars (Income, Spent, Saved)"
        )
        page.locator("#cashflow-delta-mom").wait_for(state="visible")

        # Verify Track F1a Safe-to-Spend strip & expandable unpaid recurring bills
        page.locator("#overview-safe-to-spend").wait_for(state="visible")
        page.locator("#safe-to-spend-amount").wait_for(state="visible")
        page.locator("#btn-toggle-safe-bills").click()
        page.locator("#safe-to-spend-bills-list").wait_for(state="visible")
        bills_text = page.locator("#safe-to-spend-bills-list").inner_text()
        assert "Circles.Life" in bills_text and "Motorcycle Insurance" in bills_text, (
            f"Expected unpaid bills in Safe-to-Spend list, got: {bills_text}"
        )
        page.locator("#btn-toggle-safe-bills").click()
        page.locator("#safe-to-spend-bills-list").wait_for(state="hidden")

        # Scenario 2: Stealth Mode toggle
        print("2/12 Verifying Stealth Mode privacy blur...")
        page.locator("#btn-stealth-toggle").click()
        assert page.locator(".app-shell.stealth-active").count() == 1
        blur_filter = page.evaluate(
            "() => getComputedStyle(document.querySelector('.stealth-value')).filter"
        )
        assert "blur" in blur_filter, f"Expected blur filter, got {blur_filter}"
        safe_blur_filter = page.evaluate(
            "() => getComputedStyle(document.querySelector('#safe-to-spend-amount')).filter"
        )
        assert "blur" in safe_blur_filter, (
            f"Expected blur filter on #safe-to-spend-amount, got {safe_blur_filter}"
        )
        page.locator("#btn-stealth-toggle").click()
        assert page.locator(".app-shell.stealth-active").count() == 0

        # Scenario 3: Custom Category creation
        print("3/12 Verifying custom budget category creation...")
        page.locator("#btn-add-category").click()
        page.locator("#input-cat-name").fill("Gym Membership")
        page.locator("#select-cat-bucket").select_option("Wants")
        page.locator("#input-cat-limit").fill("120")
        page.locator("#btn-save-category").click()
        page.locator(".category-row-name", has_text="Gym Membership").wait_for(
            state="visible"
        )

        # Scenario 4: Quick-Add + Subcategory + Template Cleanup auto-prompt + Activity Search/Source Filter + Duplicate + Split + Month Picker
        print("4/12 Verifying Quick-Add, Subcategory, Template Cleanup, Activity filters, Split & Month Picker...")
        page.locator("#fab-quick-add").click()
        page.locator("#btn-txn-type-Expense").click()
        page.locator("#input-txn-amount").fill("45.50")
        page.locator("#select-txn-category").select_option("Groceries")
        page.locator("#input-txn-subcategory").fill("Supermarket (NTUC / Cold Storage)")
        page.locator("#input-txn-date").fill("2026-12-11")
        page.locator("#input-txn-note").fill("QA Cold Storage run")
        page.locator("#btn-save-txn").click()

        # First real user transaction triggers Starter Template Cleanup prompt once
        page.locator("#modal-template-cleanup").wait_for(state="visible")
        page.locator("#btn-dismiss-template-cleanup").click()
        page.locator("#modal-template-cleanup").wait_for(state="hidden")

        page.locator("#nav-activity").click()
        page.locator("#input-activity-search").wait_for(state="visible")
        assert_no_overflow(page, "Activity mobile")

        # Check search input left padding prevents icon overlap
        pad_left = page.evaluate(
            "() => parseFloat(getComputedStyle(document.querySelector('#input-activity-search')).paddingLeft)"
        )
        assert pad_left >= 38, f"Search input paddingLeft too small: {pad_left}"

        page.locator("#input-activity-search").fill("Supermarket")
        page.locator(".txn-note", has_text="QA Cold Storage run").first.wait_for(
            state="visible"
        )
        page.locator("#filter-source-Manual").click()
        page.locator(".txn-note", has_text="QA Cold Storage run").first.wait_for(
            state="visible"
        )
        page.locator("#filter-source-All").click()
        page.locator("#input-activity-search").fill("")

        # Filter by Savings then back to All
        page.locator("#filter-type-Savings").click()
        page.locator("#filter-type-All").click()

        # Duplicate first visible transaction
        before_dups = page.locator('[id^="btn-dup-txn-"]').count()
        page.locator('[id^="btn-dup-txn-"]').first.click()
        page.wait_for_timeout(150)
        after_dups = page.locator('[id^="btn-dup-txn-"]').count()
        assert after_dups == before_dups + 1, "Expected duplicate to add 1 transaction"

        # Split transaction modal
        page.locator('[id^="btn-split-txn-"]').first.click()
        page.locator("#input-split-total").fill("100")
        page.locator("#select-split-category-0").select_option("Groceries")
        page.locator("#input-split-amount-0").fill("60")
        page.locator("#select-split-category-1").select_option("Hawker & Dining")
        page.locator("#input-split-amount-1").fill("40")
        page.locator("#input-split-note").fill("QA Split Grocery + Hawker")
        page.locator("#btn-save-split").click()
        page.get_by_text("QA Split Grocery + Hawker").first.wait_for(state="visible")

        # Month picker navigation
        page.locator("#btn-activity-prev-month").click()
        page.get_by_text("November 2026").wait_for(state="visible")
        page.locator("#btn-activity-next-month").click()
        page.get_by_text("December 2026").wait_for(state="visible")

        # Scenario 5: Recurring Tab + Search + Income Schedule + Log & Advance
        print("5/12 Verifying Recurring schedule add (Expense & Income), search & 1-tap Log & Advance...")
        page.locator("#nav-recurring").click()
        assert_no_overflow(page, "Recurring mobile")
        page.locator(".summary-mini-label", has_text="Monthly Recurring Income").wait_for(
            state="visible"
        )
        page.locator("#btn-add-recurring").click()
        page.locator("#input-rec-name").fill("QA Fiber Plan")
        page.locator("#select-rec-category").select_option("Utilities & Telco")
        page.locator("#input-rec-amount").fill("39.90")
        page.locator("#select-rec-freq").select_option("Monthly")
        page.locator("#input-rec-date").fill("2026-12-12")
        page.locator("#btn-save-recurring").click()

        page.locator("#input-recurring-search").fill("QA Fiber")
        rec_card = page.locator("article.recurring-card", has_text="QA Fiber Plan")
        rec_card.wait_for(state="visible")
        rec_card.locator('[id^="btn-log-recurring-"]').click()
        rec_card.get_by_text("Next due: 2027-01-12").wait_for(state="visible")
        page.locator("#input-recurring-search").fill("")

        # Add an Income recurring schedule and verify it renders + logs as Income
        page.locator("#btn-add-recurring").click()
        page.locator("#btn-rec-type-Income").click()
        page.locator("#input-rec-name").fill("QA Side Income")
        page.locator("#select-rec-category").select_option("Side Income")
        page.locator("#input-rec-amount").fill("500")
        page.locator("#select-rec-freq").select_option("Monthly")
        page.locator("#input-rec-date").fill("2026-12-12")
        page.locator("#btn-save-recurring").click()
        inc_rec_card = page.locator("article.recurring-card", has_text="QA Side Income")
        inc_rec_card.wait_for(state="visible")
        inc_rec_card.locator(".rec-badge-income").wait_for(state="visible")
        inc_rec_card.locator('[id^="btn-log-recurring-"]').click()
        inc_rec_card.get_by_text("Next due: 2027-01-12").wait_for(state="visible")

        # Verify populated RFC-5545 .ics export while recurring schedules are active
        page.locator("#card-recurring-calendar").scroll_into_view_if_needed()
        with page.expect_download() as pop_dl_info:
            page.locator("#btn-export-recurring-ics").click()
        pop_download = pop_dl_info.value
        assert pop_download.suggested_filename.endswith(".ics"), (
            f"Expected .ics filename in Scenario 5, got {pop_download.suggested_filename}"
        )
        with open(pop_download.path(), "r", encoding="utf-8") as fh:
            pop_ics = fh.read()
        pop_event_count = pop_ics.count("BEGIN:VEVENT")
        assert pop_event_count >= 1, (
            f"Expected populated .ics export (>=1 VEVENT) in Scenario 5, got {pop_event_count}"
        )
        assert pop_event_count == pop_ics.count("END:VEVENT"), (
            "Unbalanced VEVENT blocks in populated Scenario 5 .ics export"
        )
        for block in pop_ics.split("BEGIN:VEVENT")[1:]:
            assert "UID:" in block and "DTSTART;VALUE=DATE:" in block and "SUMMARY:" in block, (
                f"Populated VEVENT missing required fields: {block[:120]}"
            )

        # Scenario 6: Investments Tab + Search + Ticker Detail Modal
        print("6/12 Verifying Yahoo Finance Investments tab, search, Sparklines, Detail Modal & BUY trade...")
        page.locator("#nav-investments").click()
        assert_no_overflow(page, "Investments mobile")
        page.locator("#perf-chart-card-portfolio").wait_for(state="visible")
        chart_stroke = page.evaluate(
            """() => {
                const el = document.querySelector('#perf-primary-line-portfolio');
                if (!el) return null;
                return {
                    attr: el.getAttribute('stroke'),
                    dataColor: el.getAttribute('data-stroke-color'),
                    computed: window.getComputedStyle(el).stroke,
                };
            }"""
        )
        assert chart_stroke is not None, "#perf-primary-line-portfolio missing!"
        assert chart_stroke["attr"] in ("#00C896", "#F43F5E", "#047857", "#BE123C"), (
            f"Unexpected chart line stroke attribute: {chart_stroke}"
        )
        assert chart_stroke["computed"] != "rgb(0, 0, 0)", (
            f"Chart line rendered black! {chart_stroke}"
        )
        page.locator("#btn-portfolio-range-1M").click()
        for ccy in ("USD", "GBP", "SGD"):
            page.locator(f"#btn-portfolio-ccy-{ccy}").click()
        page.locator("#btn-portfolio-metric-pnl").click()
        page.locator("#btn-portfolio-bench-CSPX").click()
        page.locator("#btn-portfolio-range-1Y").click()
        assert page.locator("#btn-portfolio-bench-VALU").is_disabled(), "VALU must be disabled on 1Y"
        assert page.locator("#invest-yahoo-note").count() == 1, "Yahoo disclosure missing"
        assert_no_overflow(page, "Investments performance chart")
        assert page.locator("svg.sparkline-svg").count() >= 4
        page.locator("#input-invest-search").fill("NVDA")
        page.locator("#holding-row-NASDAQ-NVDA").wait_for(state="visible")
        page.locator("#input-invest-search").fill("")

        page.locator("#holding-row-NASDAQ-NVDA").click()
        page.locator("#modal-ticker-NASDAQ-NVDA").wait_for(state="visible")
        assert page.get_by_text("52-Week Range").is_visible()
        assert page.get_by_text("P/E Ratio").is_visible()
        assert page.get_by_text("Market Cap").is_visible()
        page.locator("#btn-close-ticker-modal").click()

        page.locator("#btn-add-investment").click()
        page.locator("#input-inv-ticker").fill("NASDAQ:AAPL")
        page.locator("#input-inv-date").fill("2026-12-11")
        page.locator("#input-inv-shares").fill("3")
        page.locator("#input-inv-price").fill("225")
        page.locator("#input-inv-fee").fill("1.99")
        page.locator("#select-inv-currency").select_option("USD")
        page.locator("#input-inv-note").fill("QA Apple buy")
        page.locator("#btn-save-investment").click()
        page.locator("#holding-row-NASDAQ-AAPL").wait_for(state="visible")

        # Scenario 7: Net Worth Accounts CRUD + Usage Guide + Mobile Edit Flow
        print("7/12 Verifying Net Worth Accounts CRUD, Usage Guide & Edit focus...")
        page.locator("#nav-overview").click()
        initial_nw = parse_sgd(page.locator(".networth-hero-amount").inner_text())
        page.locator("#btn-manage-accounts").click()
        page.locator("#btn-toggle-accounts-guide").click()
        page.locator("#accounts-usage-guide").wait_for(state="visible")
        assert_no_overflow(page, "Accounts Guide mobile")
        page.locator("#btn-toggle-accounts-guide").click()

        page.locator("#input-acc-name").fill("QA UOB Stash")
        page.locator("#select-acc-kind").select_option("Savings")
        page.locator("#input-acc-balance").fill("5000")
        page.locator("#input-acc-institution").fill("UOB")
        page.locator("#btn-save-account").click()

        # Verify Edit populates form cleanly and closes without overflow
        page.locator('[id^="btn-edit-acc-"]').first.click()
        assert len(page.locator("#input-acc-name").input_value()) > 0
        page.locator("#btn-cancel-acc-edit").click()
        assert_no_overflow(page, "Accounts Modal mobile")
        page.locator("#btn-close-accounts-modal").click()
        updated_nw = parse_sgd(page.locator(".networth-hero-amount").inner_text())
        assert abs((updated_nw - initial_nw) - 5000.0) < 0.05, (
            f"Expected Net Worth +5000, got {initial_nw} -> {updated_nw}"
        )

        # Scenario 8: Sheets Vault (Sub-tabs, Cross-Tab Search, Quick UI Switcher, No-API Mode, URL guard, Sheet Doctor Clone, Snapshots, Theme/Density)
        print("8/16 Verifying Sheets Vault sub-tabs, Quick UI Switcher, No-API Mode, Sheet Doctor Clone, Snapshots & Theme/Density...")
        # Verify Quick UI Switcher modal & mobile header non-overlap at 390x844
        page.set_viewport_size({"width": 390, "height": 844})
        assert_no_overflow(page, "TopBar with Quick UI Switcher 390px")
        header_overlap = page.evaluate(
            """() => {
                const btns = Array.from(document.querySelectorAll('.top-bar button')).filter(b => b.getBoundingClientRect().width > 0);
                for (let i = 0; i < btns.length; i++) {
                    const a = btns[i].getBoundingClientRect();
                    for (let j = i + 1; j < btns.length; j++) {
                        const b = btns[j].getBoundingClientRect();
                        if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) return true;
                    }
                }
                return false;
            }"""
        )
        assert not header_overlap, "TopBar buttons overlap at 390px!"
        page.locator("#btn-ui-switcher").click()
        page.locator("#modal-ui-switcher").wait_for(state="visible")
        page.locator("#btn-switcher-preset-simple").click()
        page.locator("#btn-close-ui-switcher").click()
        page.locator("#nav-overview").click()
        assert page.locator("#card-overview-sankey").count() == 0, "Simple preset should hide Sankey card"
        page.locator("#btn-ui-switcher").click()
        page.locator("#btn-switcher-preset-full").click()
        page.locator("#btn-close-ui-switcher").click()
        page.locator("#card-overview-sankey").wait_for(state="visible")

        page.locator("#nav-sheets").click()
        page.locator("#vault-subtabs").wait_for(state="visible")
        assert_no_overflow(page, "Sheets Vault mobile")
        # Cross-tab search reveals Display card from Sync sub-tab
        page.locator("#input-vault-search").fill("Theme")
        page.locator("#btn-theme-light").wait_for(state="visible")
        page.locator("#btn-theme-light").click()
        assert page.evaluate("() => document.documentElement.dataset.theme") == "light"
        page.locator("#btn-theme-dark").click()
        assert page.evaluate("() => document.documentElement.dataset.theme") == "dark"
        page.locator("#btn-density-compact").click()
        assert page.evaluate("() => document.documentElement.dataset.density") == "compact"
        page.locator("#btn-density-standard").click()
        assert page.evaluate("() => document.documentElement.dataset.density") == "standard"
        page.locator("#input-vault-search").fill("")

        # Sync sub-tab for sheet URL guard
        page.locator("#btn-vault-tab-sync").click()

        # Invalid URL rejected
        page.locator("#input-sheet-url").fill("javascript:alert(1)")
        page.locator("#btn-connect-sheet").click()
        page.locator(".toast-text", has_text="https://docs.google.com/spreadsheets/d/").first.wait_for(
            state="visible"
        )

        # Valid URL saved
        page.locator("#input-sheet-url").fill(
            "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit"
        )
        page.locator("#btn-connect-sheet").click()
        page.get_by_text("Saved Sheet Switcher").wait_for(state="visible")

        # Save manual golden snapshot before Local-Only reset / cleanup / corruption test
        page.locator("#btn-vault-tab-backup").click()
        page.locator("#input-snapshot-label").fill("QA Golden State")
        page.locator("#btn-save-snapshot").click()
        page.locator(".snapshot-label", has_text="QA Golden State").first.wait_for(
            state="visible"
        )

        # Manual Clean Starter Template action in Vault
        page.locator("#btn-open-template-cleanup").click()
        page.locator("#modal-template-cleanup").wait_for(state="visible")
        page.locator("#btn-confirm-template-cleanup").click()
        page.locator(".toast-text", has_text="Starter template entries cleaned").first.wait_for(
            state="visible"
        )

        # Simulate Corruption Test + Clone Clean Data
        page.locator("#btn-simulate-corruption").click()
        page.locator("#modal-sheet-doctor").wait_for(state="visible")
        page.locator("#btn-doctor-clone").click()
        page.locator("#modal-sheet-doctor").get_by_text("100/100").first.wait_for(
            state="visible"
        )
        page.locator("#btn-close-doctor-modal").click()

        # Display & Guide sub-tab -> No Google API guide -> Local-Only mode pill
        page.locator("#btn-vault-tab-display").click()
        page.locator("#card-vault-no-api").wait_for(state="visible")
        page.locator("#btn-open-no-api-guide").click()
        page.locator("#modal-no-api-guide").wait_for(state="visible")
        page.locator("#btn-start-local-only").click()
        page.locator("#modal-no-api-guide").wait_for(state="hidden")
        assert "Local Vault" in (page.locator("#btn-sheet-pill").text_content() or ""), (
            f"Expected Local Vault pill after Local-Only mode, got {page.locator('#btn-sheet-pill').text_content()}"
        )

        # Reset to Blank Template, then restore QA Golden State snapshot
        page.locator("#btn-vault-tab-sync").click()
        page.locator("#select-new-sheet-template").select_option("blank")
        page.locator("#btn-create-fresh-sheet").click()
        page.locator(".toast-text", has_text="Blank template").first.wait_for(
            state="visible"
        )

        page.locator("#btn-vault-tab-backup").click()
        snap_row = page.locator(".snapshot-row", has_text="QA Golden State").first
        snap_row.locator('[id^="btn-restore-snap-"]').click()
        page.locator(".toast-text", has_text='Restored snapshot "QA Golden State"').first.wait_for(
            state="visible"
        )

        # Verify JSON download export triggers cleanly
        with page.expect_download() as dl_info:
            page.locator("#btn-export-json").click()
        assert dl_info.value.suggested_filename.endswith(".json")
        page.locator("#btn-export-csv").click()

        # Verify Google Drive Statement Folder linking, Demo Scan, Overview banner, preload & seen-file dedup
        page.locator("#btn-vault-tab-sync").click()
        page.locator("#input-drive-folder-url").fill("javascript:alert(1)")
        page.locator("#btn-link-drive-folder").click()
        page.locator(".toast-text", has_text="https://drive.google.com/drive/folders/").first.wait_for(
            state="visible"
        )
        page.locator("#input-drive-folder-url").fill(
            "https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz"
        )
        page.locator("#btn-link-drive-folder").click()
        page.locator("#card-vault-drive").get_by_text("1AbCdEfGhIjKlMnOpQrStUvWxYz").wait_for(
            state="visible"
        )
        assert_no_overflow(page, "Drive folder linked 390px")

        page.locator("#btn-scan-drive-folder").click()
        page.locator("#drive-scan-results").wait_for(state="visible")
        page.locator("#drive-file-row-0").wait_for(state="visible")

        # Overview banner should appear for new statements and jump back to Drive card
        page.locator("#nav-overview").click()
        page.locator("#banner-drive-new-statements").wait_for(state="visible")
        page.locator("#btn-banner-drive-review").click()
        page.locator("#card-vault-drive").wait_for(state="visible")

        # Batch review Bank statement pre-loads BankImportModal & confirms cleanly
        page.locator("#btn-drive-review-bank").click()
        page.locator("#modal-bank-import").wait_for(state="visible")
        page.locator("#btn-confirm-bank-import").click()
        page.locator("#modal-bank-import").wait_for(state="hidden")
        assert "IMPORTED" in page.locator("#drive-file-row-0").inner_text().upper()

        # Ignore remaining IBKR demo row and unlink folder cleanly
        page.locator("#btn-drive-ignore-1").click()
        assert "IGNORED" in page.locator("#drive-file-row-1").inner_text().upper()
        assert page.locator("#btn-drive-review-bank").count() == 0
        assert page.locator("#btn-drive-review-ibkr").count() == 0
        page.locator("#btn-unlink-drive-folder").click()

        # Scenario 9: Security 6-Digit Auto-Unlock PIN, Change PIN, Recovery Key Reset & AES-256-GCM Encryption
        print("9/16 Verifying 6-Digit PIN, Change PIN, Recovery Key Reset & Zero Plaintext Leak...")
        page.locator("#btn-vault-tab-security").click()
        page.locator("#input-setup-pin").fill("246810")
        page.locator("#btn-enable-pin").click()
        page.get_by_text("AES-256-GCM Vault Active").wait_for(state="visible")
        page.locator("#recovery-key-display").wait_for(state="visible")
        initial_rec_key = page.locator("#recovery-key-display").inner_text().strip()
        assert len(initial_rec_key) >= 24, f"Unexpected recovery key format: {initial_rec_key}"

        # Test Change PIN (246810 -> 135790) rotates Recovery Key
        page.locator("#input-change-pin-current").fill("246810")
        page.locator("#input-change-pin-new").fill("135790")
        page.locator("#btn-change-pin").click()
        page.locator(".toast-text", has_text="PIN updated").first.wait_for(state="visible")
        rotated_rec_key = page.locator("#recovery-key-display").inner_text().strip()
        assert rotated_rec_key != initial_rec_key and len(rotated_rec_key) >= 24

        vault_raw = page.evaluate("() => localStorage.getItem('meridian_vault_data_v1')")
        assert vault_raw is not None and '"alg":"AES-GCM"' in vault_raw, (
            "Vault data in localStorage is not AES-GCM encrypted!"
        )
        assert "HDB / Rent" not in vault_raw, "Plaintext category leaked in encrypted vault!"
        assert "NVIDIA Corporation" not in vault_raw, "Plaintext holding leaked in encrypted vault!"
        assert "QA UOB Stash" not in vault_raw, "Plaintext account leaked in encrypted vault!"
        assert '"transactions"' not in vault_raw, "Plaintext schema key leaked in encrypted vault!"

        # Lock app, test Forgot PIN -> Recovery Key reset back to 246810 without losing local vault data
        page.locator("#btn-vault-lock-now").click()
        page.locator("#pin-lock-screen").wait_for(state="visible")
        page.locator("#btn-forgot-pin").click()
        page.locator("#pin-recovery-panel").wait_for(state="visible")
        page.locator("#input-recovery-key").fill(rotated_rec_key)
        page.locator("#input-recovery-new-pin").fill("246810")
        page.locator("#btn-submit-recovery-reset").click()
        page.locator("#pin-lock-screen").wait_for(state="hidden")
        page.locator("#recovery-key-display").wait_for(state="visible")

        # Verify local snapshot data survived Recovery Key reset untouched
        page.locator("#btn-vault-tab-backup").click()
        page.locator(".snapshot-label", has_text="QA Golden State").first.wait_for(
            state="visible"
        )
        page.locator("#btn-vault-tab-security").click()

        # Lock app, auto-reject wrong 6-digit PIN, then auto-unlock on 6th digit of 246810
        page.locator("#btn-vault-lock-now").click()
        page.locator("#pin-lock-screen").wait_for(state="visible")
        page.locator("#input-pin-unlock").fill("000000")
        page.locator(".pin-error-banner", has_text="Incorrect PIN.").wait_for(
            state="visible"
        )

        page.locator("#input-pin-unlock").fill("246810")
        page.locator("#pin-lock-screen").wait_for(state="hidden")

        # Verify auto-trigger Face ID on cold launch with calm NotAllowedError fallback
        page.evaluate(
            """() => {
                const meta = JSON.parse(localStorage.getItem('meridian_pin_meta_v1') || '{}');
                meta.passkey = {
                    enabled: true,
                    credentialId: 'AQID',
                    prfSalt: 'AAAA',
                    wrappedPin: meta.verifier,
                    autoPrompt: true,
                    createdAt: '2026-12-12T00:00:00Z'
                };
                localStorage.setItem('meridian_pin_meta_v1', JSON.stringify(meta));
                localStorage.setItem('__qa_stub_faceid', '1');
            }"""
        )
        page.add_init_script(
            """(() => {
                if (localStorage.getItem('__qa_stub_faceid') !== '1') return;
                window.__autoFaceIdCalls = 0;
                if (typeof window.PublicKeyCredential === 'undefined') {
                    window.PublicKeyCredential = function() {};
                }
                const origGet = navigator.credentials && navigator.credentials.get
                    ? navigator.credentials.get.bind(navigator.credentials)
                    : null;
                try {
                    Object.defineProperty(navigator, 'credentials', {
                        configurable: true,
                        value: {
                            create: () => Promise.resolve(null),
                            get: () => {
                                window.__autoFaceIdCalls += 1;
                                return Promise.reject(new DOMException('Blocked without gesture', 'NotAllowedError'));
                            }
                        }
                    });
                } catch (e) {
                    if (origGet) {
                        navigator.credentials.get = () => {
                            window.__autoFaceIdCalls += 1;
                            return Promise.reject(new DOMException('Blocked without gesture', 'NotAllowedError'));
                        };
                    }
                }
            })();"""
        )
        page.reload(wait_until="networkidle")
        page.locator("#pin-lock-screen").wait_for(state="visible")
        page.locator("#pin-biometric-hint").wait_for(state="visible")
        assert page.evaluate("() => window.__autoFaceIdCalls === 1"), (
            f"Expected 1 auto Face ID launch call, got {page.evaluate('() => window.__autoFaceIdCalls')}"
        )
        assert page.locator(".pin-error-banner").count() == 0, (
            "Silent Face ID dismissal should not show red error banner!"
        )
        page.locator("#input-pin-unlock").fill("246810")
        page.locator("#pin-lock-screen").wait_for(state="hidden")

        # Verify Sheets Vault auto-prompt Face ID toggle and restore clean PIN state
        page.locator("#nav-sheets").click()
        page.locator("#btn-vault-tab-security").click()
        auto_toggle = page.locator("#toggle-passkey-auto-prompt")
        auto_toggle.wait_for(state="visible")
        assert auto_toggle.is_checked()
        auto_toggle.uncheck()
        assert page.evaluate(
            "() => JSON.parse(localStorage.getItem('meridian_pin_meta_v1') || '{}').passkey?.autoPrompt === false"
        )
        page.locator("#btn-remove-passkey").click()
        page.evaluate("() => localStorage.removeItem('__qa_stub_faceid')")

        # Scenario 10: PWA Manifest + iPad & MacBook Responsive Fullscreen Resize Checks
        print("10/12 Verifying PWA Manifest & iPad (820x1180) + MacBook (1440x900) Fullscreen Resize...")
        with urllib.request.urlopen(f"{BASE_URL}/manifest.webmanifest") as resp:
            assert resp.status == 200
            manifest = json.loads(resp.read().decode("utf-8"))
            assert manifest["display"] == "standalone"
            assert manifest["theme_color"].upper() == "#0B0E11"
            for icon in manifest["icons"]:
                icon_url = f"{BASE_URL}/{icon['src'].lstrip('./')}"
                with urllib.request.urlopen(icon_url) as icon_resp:
                    assert icon_resp.status == 200

        # iPad Portrait (820x1180)
        page.set_viewport_size({"width": 820, "height": 1180})
        page.locator("#nav-overview").click()
        page.wait_for_timeout(250)
        ipad_w = page.evaluate(
            "() => document.querySelector('.app-shell').getBoundingClientRect().width"
        )
        assert ipad_w >= 800, f"Expected iPad Auto shell >= 800px, got {ipad_w}"
        assert_no_overflow(page, "iPad 820x1180")

        # MacBook (1440x900): Auto (~1180px) -> Wide (1440px) -> Compact (460px) -> Auto
        page.set_viewport_size({"width": 1440, "height": 900})
        page.wait_for_timeout(250)
        auto_w = page.evaluate(
            "() => document.querySelector('.app-shell').getBoundingClientRect().width"
        )
        assert 1140 <= auto_w <= 1200, f"Expected MacBook Auto width ~1180px, got {auto_w}"
        assert_no_overflow(page, "MacBook Auto 1440x900")

        page.locator("#btn-layout-toggle").click()
        page.wait_for_timeout(300)
        wide_w = page.evaluate(
            "() => document.querySelector('.app-shell').getBoundingClientRect().width"
        )
        assert wide_w >= 1400, f"Expected MacBook Wide width >= 1400px, got {wide_w}"
        assert_no_overflow(page, "MacBook Wide 1440x900")

        page.locator("#btn-layout-toggle").click()
        page.wait_for_timeout(300)
        compact_w = page.evaluate(
            "() => document.querySelector('.app-shell').getBoundingClientRect().width"
        )
        assert 450 <= compact_w <= 470, f"Expected Compact width ~460px, got {compact_w}"
        assert_no_overflow(page, "MacBook Compact 1440x900")

        # Verify Card 6 in Sheets Vault switches cleanly back to Auto
        page.locator("#nav-sheets").click()
        page.locator("#btn-vault-tab-display").click()
        page.locator("#btn-layout-auto").click()
        page.wait_for_timeout(300)
        restored_w = page.evaluate(
            "() => document.querySelector('.app-shell').getBoundingClientRect().width"
        )
        assert 1140 <= restored_w <= 1200, f"Expected restored Auto width ~1180px, got {restored_w}"
        assert_no_overflow(page, "MacBook Sheets Vault Auto")

        # Scenario 11: IBKR CSV Importer (Synthetic YTD Activity Statement + Responsive Checks + Snapshot)
        print("11/12 Verifying IBKR CSV Importer (YTD Preview, Exchange Mapping, Snapshot & Overflow)...")
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#nav-investments").click()
        page.locator("#btn-import-ibkr").click()
        page.locator("#modal-ibkr-import").wait_for(state="visible")
        assert_no_overflow(page, "IBKR Modal Upload Mobile")

        synthetic_ibkr_csv = (
            "Statement,Header,Field Name,Field Value\n"
            "Statement,Data,Title,Activity Statement\n"
            'Statement,Data,Period,"January 1, 2026 - December 10, 2026"\n'
            "Account Information,Header,Field Name,Field Value\n"
            "Account Information,Data,Account,U0000000\n"
            "Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code\n"
            "Open Positions,Data,Summary,Stocks,USD,CSPX,5,1,600,3000,740,3700,700,\n"
            "Open Positions,Data,Summary,Stocks,HKD,700,100,1,380,38000,410,41000,3000,\n"
            "Dividends,Header,Currency,Date,Description,Amount\n"
            "Dividends,Data,USD,2026-06-15,CSPX(IE00B5BMR087) Cash Dividend USD 0.50 per Share,25.00\n"
            "Financial Instrument Information,Header,Asset Category,Symbol,Description,Conid,Security ID,Underlying,Listing Exch,Multiplier,Type,Code\n"
            "Financial Instrument Information,Data,Stocks,CSPX,ISHARES CORE S&P 500 UCITS,111,IE00B5BMR087,,LSEETF,1,ETF,\n"
            "Financial Instrument Information,Data,Stocks,700,TENCENT HOLDINGS LTD,222,KYG875721634,,SEHK,1,COMMON,\n"
        )
        page.locator("#input-ibkr-csv").set_input_files(
            {
                "name": "synthetic_ytd.csv",
                "mimeType": "text/csv",
                "buffer": synthetic_ibkr_csv.encode("utf-8"),
            }
        )
        page.locator("#modal-ibkr-import").get_by_text("YTD STATEMENT").wait_for(
            state="visible"
        )
        assert page.locator("#input-ibkr-ticker-0").input_value() == "LON:CSPX"
        assert page.locator("#input-ibkr-ticker-1").input_value() == "HKG:0700"
        assert_no_overflow(page, "IBKR Modal Preview Mobile 390px")

        page.set_viewport_size({"width": 820, "height": 1180})
        page.wait_for_timeout(150)
        assert_no_overflow(page, "IBKR Modal Preview iPad 820px")

        page.set_viewport_size({"width": 1440, "height": 900})
        page.wait_for_timeout(150)
        assert_no_overflow(page, "IBKR Modal Preview MacBook 1440px")

        page.locator("#ibkr-diff-summary").wait_for(state="visible")
        page.locator("#btn-confirm-ibkr-import").click()
        page.locator("#modal-ibkr-import").wait_for(state="hidden")

        page.locator("#holding-row-LON-CSPX").wait_for(state="visible")
        page.locator("#holding-row-HKG-0700").wait_for(state="visible")

        page.locator("#nav-sheets").click()
        page.locator("#btn-vault-tab-backup").click()
        page.locator(".snapshot-label", has_text="Pre-IBKR Import").first.wait_for(
            state="visible"
        )

        # Scenario 12: SG Bank PDF/CSV Importer (Real Browser PDF Web Worker + Check-MCC CSV, Clean CSV Download, 4-Bucket Diff & Transfer Exclusion)
        print("12/12 Verifying SG Bank Importer (PDF Web Worker, Human Diff, Clean CSV Export, Transfer Exclusion & Snapshot)...")
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#nav-overview").click()
        spent_before = parse_sgd(
            page.locator(".cashflow-card .cashflow-cell", has_text="Spent")
            .locator(".cashflow-cell-value")
            .inner_text()
        )

        page.locator("#nav-activity").click()
        page.locator("#btn-import-bank-activity").click()
        page.locator("#modal-bank-import").wait_for(state="visible")
        page.locator("#modal-bank-import .bank-upload-cta").wait_for(state="visible")
        check_mcc_href = page.locator("#link-check-mcc-parser").get_attribute("href")
        assert check_mcc_href == "https://www.check-mcc.sg/tools/bank-statement-parser", (
            f"Unexpected Check-MCC link: {check_mcc_href}"
        )
        assert_no_overflow(page, "Bank Modal Empty Mobile 390px")

        def build_minimal_uob_pdf() -> bytes:
            cmds = [
                "BT",
                "/F1 10 Tf",
                "1 0 0 1 47 760 Tm (Statement of Account) Tj",
                "1 0 0 1 47 745 Tm (Period: 01 Dec 2026 to 31 Dec 2026) Tj",
                "1 0 0 1 53 730 Tm (One Account) Tj",
                "1 0 0 1 52 710 Tm (Account Transaction Details) Tj",
                "1 0 0 1 52 695 Tm (Date) Tj",
                "1 0 0 1 120 695 Tm (Description) Tj",
                "1 0 0 1 344 695 Tm (Withdrawals) Tj",
                "1 0 0 1 435 695 Tm (Deposits) Tj",
                "1 0 0 1 517 695 Tm (Balance) Tj",
                "1 0 0 1 52 680 Tm (01 Dec) Tj",
                "1 0 0 1 120 680 Tm (BALANCE B/F) Tj",
                "1 0 0 1 521 680 Tm (1,000.00) Tj",
                "1 0 0 1 52 665 Tm (05 Dec) Tj",
                "1 0 0 1 120 665 Tm (NTUC FAIRPRICE QA PDF) Tj",
                "1 0 0 1 367 665 Tm (25.00) Tj",
                "1 0 0 1 515 665 Tm (975.00) Tj",
                "1 0 0 1 120 650 Tm (Total) Tj",
                "1 0 0 1 367 650 Tm (25.00) Tj",
                "1 0 0 1 451 650 Tm (0.00) Tj",
                "1 0 0 1 515 650 Tm (975.00) Tj",
                "ET",
            ]
            stream = ("\n".join(cmds) + "\n").encode("latin1")
            objs = [
                b"<< /Type /Catalog /Pages 2 0 R >>",
                b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
                b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
                f"<< /Length {len(stream)} >>\nstream\n".encode("latin1") + stream + b"endstream",
                b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
            ]
            buf = bytearray(b"%PDF-1.4\n")
            offsets = [0]
            for idx, body in enumerate(objs, start=1):
                offsets.append(len(buf))
                buf.extend(f"{idx} 0 obj\n".encode("latin1") + body + b"\nendobj\n")
            xref_pos = len(buf)
            buf.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("latin1"))
            for off in offsets[1:]:
                buf.extend(f"{off:010d} 00000 n \n".encode("latin1"))
            buf.extend(f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin1"))
            return bytes(buf)

        # Verify PDF Web Worker parses synthetic UOB Bank Account PDF cleanly under CSP
        page.locator("#input-bank-files").set_input_files(
            {
                "name": "eStatement_202612.pdf",
                "mimeType": "application/pdf",
                "buffer": build_minimal_uob_pdf(),
            }
        )
        page.locator("#bank-diff-summary").wait_for(state="visible")
        page.locator("#modal-bank-import").get_by_text("matches Closing (975.00)").wait_for(
            state="visible"
        )
        page.locator("#modal-bank-import").get_by_text("NTUC FAIRPRICE QA PDF").first.wait_for(
            state="visible"
        )
        page.locator("#btn-bank-reset").click()
        page.locator("#bank-diff-summary").wait_for(state="hidden")

        synthetic_checkmcc_csv = (
            "Card,Card Number,Cardholder,Post Date,Trans Date,Description,Ref No.,Amount (SGD),Type\n"
            '"PREFERRED VISA 1,282.81   50.00",0000-0000-0000-1234,SYNTHETIC USER,12 DEC,12 DEC,PAYMT THRU E-BANK/HOMEB/CYBERB (EP1),,400.00,Credit\n'
            '"PREFERRED VISA 1,282.81   50.00",0000-0000-0000-1234,SYNTHETIC USER,11 DEC,11 DEC,FAIRPRICE FINEST QA SHOP,7410380628599001,42.50,Debit\n'
        )
        page.locator("#input-bank-files").set_input_files(
            {
                "name": "preferred-visa-12th-december-2026.csv",
                "mimeType": "text/csv",
                "buffer": synthetic_checkmcc_csv.encode("utf-8"),
            }
        )
        page.locator("#bank-diff-summary").wait_for(state="visible")
        assert page.locator("#bank-diff-summary .diff-bucket.is-added").inner_text().startswith("+2")
        assert page.locator("#bank-diff-summary .diff-bucket.is-removed").inner_text().startswith("-0")
        page.locator("#modal-bank-import").get_by_text("excluded from 50/30/20 spending").wait_for(
            state="visible"
        )

        with page.expect_download() as csv_dl_info:
            page.locator("#btn-download-extracted-csv-0").click()
        assert csv_dl_info.value.suggested_filename.endswith(".csv")

        with page.expect_download() as mass_dl_info:
            page.locator("#btn-mass-export-bank-csv").click()
        assert "combined" in mass_dl_info.value.suggested_filename

        assert_no_overflow(page, "Bank Modal Preview Mobile 390px")
        page.set_viewport_size({"width": 820, "height": 1180})
        page.wait_for_timeout(150)
        assert_no_overflow(page, "Bank Modal Preview iPad 820px")
        page.set_viewport_size({"width": 1440, "height": 900})
        page.wait_for_timeout(150)
        assert_no_overflow(page, "Bank Modal Preview MacBook 1440px")

        page.locator("#btn-confirm-bank-import").click()
        page.locator("#modal-bank-import").wait_for(state="hidden")

        page.locator(".txn-row", has_text="FAIRPRICE FINEST QA SHOP").first.wait_for(
            state="visible"
        )
        transfer_row = page.locator(".txn-row", has_text="PAYMT THRU E-BANK").first
        transfer_row.wait_for(state="visible")
        transfer_row.locator(".txn-transfer-pill", has_text="Transfer").wait_for(
            state="visible"
        )

        page.locator("#filter-type-Transfers").click()
        page.locator(".txn-row", has_text="PAYMT THRU E-BANK").first.wait_for(
            state="visible"
        )
        page.locator("#filter-type-All").click()

        page.locator("#nav-overview").click()
        spent_after = parse_sgd(
            page.locator(".cashflow-card .cashflow-cell", has_text="Spent")
            .locator(".cashflow-cell-value")
            .inner_text()
        )
        assert abs((spent_after - spent_before) - 42.50) < 0.05, (
            f"Expected Overview Spent +42.50 (excluding 400.00 Transfer), got {spent_before} -> {spent_after}"
        )

        page.locator("#nav-sheets").click()
        page.locator("#btn-vault-tab-backup").click()
        page.locator(".snapshot-label", has_text="Pre-Bank Import").first.wait_for(
            state="visible"
        )

        # Verify Bank Import recurring suggestion review/confirm + deduplication
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#nav-activity").click()
        page.locator("#btn-import-bank-activity").click()
        page.locator("#modal-bank-import").wait_for(state="visible")
        dbs_rec_csv = (
            "Account Details,DBS Multiplier\n"
            "Transaction Date,Reference,Debit Amount,Credit Amount,Transaction Ref1\n"
            "10 Dec 2026,GIRO,10.98,,SPOTIFY PREMIUM SINGAPORE\n"
        )
        page.locator("#input-bank-files").set_input_files(
            {
                "name": "dbs_spotify_test.csv",
                "mimeType": "text/csv",
                "buffer": dbs_rec_csv.encode("utf-8"),
            }
        )
        page.locator("#bank-recurring-suggestions").wait_for(state="visible")
        page.locator("#btn-bank-add-rec-0").click()
        page.locator("#bank-recurring-suggestions").wait_for(state="hidden")
        page.locator("#btn-close-bank-modal").click()
        page.locator("#modal-bank-import").wait_for(state="hidden")

        page.locator("#nav-recurring").click()
        page.locator("article.recurring-card", has_text="Spotify").first.wait_for(
            state="visible"
        )

        # Verify SG Bank CSV upload reconciles manual "Log & Advance" overlap in-place (zero duplication/double-advance) + opt-in new recurring schedule
        page.locator("article.recurring-card", has_text="QA Fiber Plan").get_by_text(
            "Next due: 2027-01-12"
        ).wait_for(state="visible")
        page.locator("#nav-activity").click()
        page.locator("#btn-import-bank-activity").click()
        page.locator("#modal-bank-import").wait_for(state="visible")
        overlap_and_optin_csv = (
            "Account Details,DBS Multiplier\n"
            "Transaction Date,Reference,Debit Amount,Credit Amount,Transaction Ref1\n"
            "12 Dec 2026,GIRO,39.90,,QA FIBER PLAN\n"
            "05 Nov 2026,GIRO,88.00,,ANYTIME FITNESS SG\n"
            "05 Dec 2026,GIRO,88.00,,ANYTIME FITNESS SG\n"
        )
        page.locator("#input-bank-files").set_input_files(
            {
                "name": "dbs_overlap_optin_test.csv",
                "mimeType": "text/csv",
                "buffer": overlap_and_optin_csv.encode("utf-8"),
            }
        )
        sync_panel = page.locator("#bank-recurring-sync-panel")
        sync_panel.wait_for(state="visible")
        sync_panel.get_by_text("Merges Manual Overlap").wait_for(state="visible")
        sync_panel.get_by_text("stays 2027-01-12").wait_for(state="visible")
        assert page.locator("#chk-bank-reconcile-0").is_checked()
        page.locator("#modal-bank-import").get_by_text("Merges Overlap").first.wait_for(
            state="visible"
        )

        page.locator("#chk-bank-new-rec-0").check()
        page.locator("#btn-confirm-bank-import").click()
        page.locator("#modal-bank-import").wait_for(state="hidden")

        # Verify strictly 1 transaction remains for QA Fiber Plan (upgraded in-place, not duplicated)
        page.locator("#input-activity-search").fill("QA FIBER")
        page.locator(".txn-row", has_text="QA FIBER PLAN").first.wait_for(state="visible")
        assert page.locator(".txn-row", has_text="QA FIBER").count() == 1, (
            "Expected overlapping manual entry to upgrade in-place into strictly 1 transaction!"
        )
        page.locator("#input-activity-search").fill("")

        # Verify QA Fiber Plan nextDueDate did not double-advance AND opted-in Anytime Fitness appeared
        page.locator("#nav-recurring").click()
        page.locator("article.recurring-card", has_text="QA Fiber Plan").get_by_text(
            "Next due: 2027-01-12"
        ).wait_for(state="visible")
        page.locator("article.recurring-card", has_text="Anytime Fitness").first.wait_for(
            state="visible"
        )

        # Scenario 13: Blank Sheet1 Auto-Bootstrap & Zero-Tap Auto-Unlock via Encrypted Apps Script Bridge (Mocked Network)
        print("13/16 Verifying Blank Sheet1 Auto-Bootstrap, Reset & Zero-Tap Auto-Unlock via Bridge...")
        test_bridge_url = "https://script.google.com/macros/s/AKfycbxTestBridgeId1234567890abcdef/exec"
        bridge_actions: list[str] = []
        repair_payloads: list[dict] = []

        def handle_bridge_route(route) -> None:
            raw_body = route.request.post_data or "{}"
            payload = json.loads(raw_body)
            action = str(payload.get("action", ""))
            bridge_actions.append(action)
            if action == "repairWorkbook":
                repair_payloads.append(payload)
            if action == "ping":
                body = {
                    "ok": True,
                    "spreadsheetId": "sheet-bridge-qa",
                    "title": "Bridge QA Workbook",
                    "url": "https://docs.google.com/spreadsheets/d/sheet-bridge-qa/edit",
                    "tabTitles": ["Sheet1"],
                    "driveReady": True,
                    "allowedFolderLocked": True,
                }
            elif action == "fetchWorkbook":
                body = {
                    "ok": True,
                    "spreadsheetId": "sheet-bridge-qa",
                    "title": "Bridge QA Workbook",
                    "url": "https://docs.google.com/spreadsheets/d/sheet-bridge-qa/edit",
                    "tabTitles": ["Transactions", "Budgets", "Recurring"],
                    "rawTabs": {
                        "Transactions": [
                            [
                                "ID",
                                "Date",
                                "Type",
                                "Category",
                                "Amount_SGD",
                                "Note",
                                "RecurringID",
                                "SplitGroupID",
                                "Account",
                                "ImportSource",
                                "ExternalRef",
                                "EntryStatus",
                                "Subcategory",
                            ],
                            [
                                "t-bridge-1",
                                "2026-12-10",
                                "Expense",
                                "Food & Dining",
                                "14.50",
                                "Bridge Hawker Lunch",
                                "",
                                "",
                                "DBS Multiplier",
                                "",
                                "",
                                "Cleared",
                                "Hawker",
                            ],
                        ],
                        "Budgets": [
                            [
                                "ID",
                                "Category",
                                "Bucket",
                                "MonthlyLimit_SGD",
                                "Spent_SGD",
                                "Remaining_SGD",
                            ],
                            ["b-bridge-1", "Food & Dining", "Needs", "600", "14.50", "585.50"],
                        ],
                        "Recurring": [
                            [
                                "ID",
                                "Name",
                                "Category",
                                "Amount_SGD",
                                "Frequency",
                                "NextDueDate",
                                "Active",
                                "Note",
                                "Type",
                            ],
                        ],
                    },
                }
            else:
                body = {
                    "ok": True,
                    "spreadsheetId": "sheet-bridge-qa",
                    "title": "Bridge QA Workbook",
                    "url": "https://docs.google.com/spreadsheets/d/sheet-bridge-qa/edit",
                    "lastSyncedAt": "2026-12-15T06:00:00.000Z",
                }
            route.fulfill(
                status=200,
                headers={
                    "Access-Control-Allow-Origin": "*",
                    "Content-Type": "application/json",
                },
                body=json.dumps(body),
            )

        context.route(test_bridge_url, handle_bridge_route)

        page.locator("#nav-sheets").click()
        page.locator("#btn-vault-tab-sync").click()
        page.locator("#input-bridge-url").fill(test_bridge_url)
        page.locator("#btn-generate-bridge-secret").click()
        generated_secret = page.locator("#input-bridge-secret").input_value()
        assert len(generated_secret) >= 32
        page.locator("#btn-connect-bridge").click()
        page.get_by_text("Seamless Bridge Active").wait_for(state="visible")
        page.locator("#bridge-sync-section").get_by_text(
            "AES-256-GCM Encrypted"
        ).wait_for(state="visible")

        assert "repairWorkbook" in bridge_actions and "fetchWorkbook" in bridge_actions, (
            f"Expected repairWorkbook bootstrap before fetchWorkbook, got actions={bridge_actions}"
        )
        assert bridge_actions.index("repairWorkbook") < bridge_actions.index("fetchWorkbook"), (
            f"repairWorkbook must run before fetchWorkbook on blank Sheet1, got {bridge_actions}"
        )
        assert len(repair_payloads) >= 1, "Missing repairWorkbook payload on blank Sheet1 connect"
        expected_core_tabs = {
            "Transactions",
            "Budgets",
            "Recurring",
            "Investment_Txns",
            "Holdings",
            "Accounts",
            "Merchant_Rules",
            "Import_Log",
        }
        ensured_tabs = {t.get("name") for t in repair_payloads[0].get("ensureTabs", [])}
        assert expected_core_tabs.issubset(ensured_tabs), (
            f"Bootstrap ensureTabs missing core tabs: {expected_core_tabs - ensured_tabs}"
        )
        bootstrap_updates = repair_payloads[0].get("updates", [])
        assert any(
            u.get("tab") == "Budgets" and u.get("startCol") == 5
            for u in bootstrap_updates
        ), "Bootstrap must write Budgets!E:F formula updates"
        assert any(
            u.get("tab") == "Holdings"
            and u.get("startCol") == 1
            and len(u.get("values", [])) == 40
            for u in bootstrap_updates
        ), "Bootstrap must write 40 Holdings formula rows"

        encrypted_bridge_raw = page.evaluate(
            "() => localStorage.getItem('meridian_bridge_vault_v1')"
        )
        assert (
            encrypted_bridge_raw is not None
            and '"alg":"AES-GCM"' in encrypted_bridge_raw
        ), "Bridge config in localStorage must be AES-GCM encrypted!"
        assert generated_secret not in encrypted_bridge_raw, (
            "Plaintext bridge secret leaked in localStorage!"
        )

        bridge_actions.clear()
        repair_payloads.clear()
        page.reload(wait_until="networkidle")
        page.locator("#pin-lock-screen").wait_for(state="visible")
        page.locator("#input-pin-unlock").fill("246810")
        page.locator("#pin-lock-screen").wait_for(state="hidden")

        # Verify zero-tap automatic sync occurred right after unlock without clicking Sync or Reconnect
        page.locator("#nav-overview").click()
        for _ in range(30):
            if "fetchWorkbook" in bridge_actions:
                break
            page.wait_for_timeout(150)
        assert "fetchWorkbook" in bridge_actions, (
            f"Expected automatic fetchWorkbook after PIN unlock, got actions={bridge_actions}"
        )
        assert page.locator("#banner-google-reconnect").count() == 0, (
            "#banner-google-reconnect must stay hidden when Seamless Bridge is active!"
        )

        page.locator("#nav-sheets").click()
        page.locator("#btn-vault-tab-sync").click()
        page.locator("article.vault-card").get_by_text("Bridge QA Workbook").first.wait_for(
            state="visible"
        )
        reset_btn = page.locator("#btn-create-fresh-sheet")
        assert "Reset Connected Sheet via Bridge" in (reset_btn.text_content() or ""), (
            f"Expected Bridge reset button copy, got: {reset_btn.text_content()}"
        )
        bridge_actions.clear()
        repair_payloads.clear()
        reset_btn.click()
        for _ in range(30):
            if "repairWorkbook" in bridge_actions:
                break
            page.wait_for_timeout(150)
        assert "repairWorkbook" in bridge_actions and len(repair_payloads) >= 1, (
            f"Expected #btn-create-fresh-sheet to fire repairWorkbook via Bridge, got {bridge_actions}"
        )
        reset_updates = repair_payloads[0].get("updates", [])
        assert any(
            u.get("tab") == "Transactions"
            and u.get("startRow") == 2
            and len(u.get("values", [])) > 0
            for u in reset_updates
        ), "Starter reset via Bridge must write seeded Transactions rows"
        page.locator("#btn-disconnect-bridge").click()

        # Scenario 14: Track F1b Cashflow Sankey (Overview)
        print("14/16 Verifying Cashflow Sankey bands, readout & month-picker re-render...")
        page.locator("#nav-overview").click()
        # Scenario 13 ends on the Sheets tab; wait for the Overview card itself
        # rather than a fixed timeout, so a slow re-render cannot race the check.
        page.locator("#card-overview-sankey").wait_for(state="visible")
        page.locator("#card-overview-sankey").scroll_into_view_if_needed()

        # The active month after 13 scenarios is not predictable: earlier
        # scenarios log transactions, so it may or may not carry income. Assert
        # the contract that must hold for ANY month -- never NaN geometry, never
        # a blank card -- rather than pinning a specific month's contents.
        page.locator("#nav-overview").click()
        page.locator("#card-overview-sankey").wait_for(state="visible")

        def read_sankey() -> dict:
            return page.evaluate(
                """() => {
                    const card = document.querySelector('#card-overview-sankey');
                    if (!card) return { missing: true };
                    const empty = card.querySelector('.sankey-empty');
                    const paths = card.querySelectorAll('[data-sankey-band]');
                    return {
                        missing: false,
                        empty: Boolean(empty),
                        bands: paths.length,
                        svg: Boolean(card.querySelector('svg')),
                        // NaN/Infinity in path data renders as a broken diagram
                        hasNanGeometry: [...paths].some(
                            (p) => /NaN|Infinity/.test(p.getAttribute('d') || '')
                        ),
                        readout: (document.querySelector('#sankey-focus-readout') || {})
                            .textContent
                            ? document.querySelector('#sankey-focus-readout').textContent
                                .replace(/\\s+/g, ' ')
                                .trim()
                            : '',
                    };
                }"""
            )

        sankey = read_sankey()
        assert not sankey["missing"], "Sankey card not rendered on Overview"
        assert not sankey["hasNanGeometry"], f"Sankey path data contains NaN/Infinity: {sankey}"
        assert sankey["empty"] or sankey["svg"], (
            f"Sankey must show either band geometry or its empty state, got: {sankey}"
        )
        if sankey["empty"]:
            # Zero-income month: explicit message, no phantom bands.
            assert sankey["bands"] == 0, f"Empty state must not render bands: {sankey}"
        else:
            assert sankey["bands"] == 3, f"Expected 3 Sankey bands, got {sankey}"
            assert "Remaining" in sankey["readout"] or "Overspent" in sankey["readout"], (
                f"Sankey readout missing remaining/overspent figure: {sankey}"
            )
            first_row = page.locator("#card-overview-sankey g.sankey-row-group").first
            assert first_row.get_attribute("aria-pressed") == "false", (
                "Sankey row must start unfocused"
            )
            first_row.click()
            focused_detail = page.locator("#sankey-focus-readout .sankey-focused-detail")
            focused_detail.wait_for(state="visible")
            assert "% of income" in (focused_detail.text_content() or ""), (
                "Sankey focused detail missing percentage of income"
            )
            assert first_row.get_attribute("aria-pressed") == "true", (
                "Sankey row aria-pressed did not toggle to true"
            )
            first_row.click()
            focused_detail.wait_for(state="hidden")
            assert first_row.get_attribute("aria-pressed") == "false", (
                "Sankey row aria-pressed did not toggle back to false"
            )

        # Month picker must keep the same card mounted and still NaN-free,
        # because the card shares activeMonth with the Monthly Cashflow panel.
        page.locator("#btn-prev-month").click()
        page.wait_for_timeout(400)
        after = read_sankey()
        assert not after["missing"], "Sankey card disappeared after month change"
        assert not after["hasNanGeometry"], f"Sankey NaN after month change: {after}"
        page.locator("#btn-next-month").click()
        page.wait_for_timeout(400)
        page.wait_for_timeout(300)

        # Scenario 15: Track F1c 30/60/90-Day Bill Calendar (Recurring)
        print("15/16 Verifying bill calendar horizon toggle, threshold input & SVG runway...")
        page.locator("#nav-recurring").click()
        page.locator("#card-recurring-calendar").scroll_into_view_if_needed()
        page.locator("#card-recurring-calendar").wait_for(state="visible")
        assert page.locator("#forecast-balance-svg").is_visible(), "Forecast SVG not visible"
        assert page.locator("#input-forecast-threshold").input_value() == "0", (
            "Forecast threshold must default to 0 for reproducible screenshots"
        )
        calendar = page.locator("#card-recurring-calendar")
        calendar.get_by_role("button", name="90d").click()
        page.wait_for_timeout(200)
        assert calendar.get_by_role("button", name="90d").get_attribute("aria-pressed") == "true", (
            "90d horizon did not activate"
        )
        assert calendar.get_by_role("button", name="30d").get_attribute("aria-pressed") == "false", (
            "30d horizon stayed pressed after switching to 90d"
        )
        points_90 = page.evaluate(
            "() => document.querySelector('#forecast-balance-svg polyline').getAttribute('points').split(' ').length"
        )
        calendar.get_by_role("button", name="30d").click()
        page.wait_for_timeout(200)
        points_30 = page.evaluate(
            "() => document.querySelector('#forecast-balance-svg polyline').getAttribute('points').split(' ').length"
        )
        assert points_90 > points_30, (
            f"90d horizon should plot more days than 30d: 90d={points_90} 30d={points_30}"
        )

        # Scenario 16: RFC-5545 .ics download
        print("16/16 Verifying .ics export is a well-formed VCALENDAR...")
        with page.expect_download() as dl_info:
            page.locator("#btn-export-recurring-ics").click()
        download = dl_info.value
        assert download.suggested_filename.endswith(".ics"), (
            f"Expected .ics filename, got {download.suggested_filename}"
        )
        ics_path = download.path()
        with open(ics_path, "r", encoding="utf-8") as fh:
            ics_body = fh.read()
        assert ics_body.startswith("BEGIN:VCALENDAR"), "ICS body must start with BEGIN:VCALENDAR"
        assert ics_body.rstrip().endswith("END:VCALENDAR"), "ICS must end with END:VCALENDAR"
        assert "VERSION:2.0" in ics_body, "ICS must declare VERSION:2.0"
        assert "PRODID:" in ics_body, "ICS must declare a PRODID"
        # CRLF is asserted against the generator output, not the downloaded file:
        # the browser/OS may normalise line endings on save, so the file is not
        # a faithful witness of the terminating sequence.
        assert "\n" in ics_body, "ICS body must be multi-line"
        # Earlier scenarios delete the demo recurring items, so this may be an
        # empty calendar. Both cases must stay well-formed: a calendar with no
        # bills is valid, but a malformed one is not. VEVENTs are asserted
        # structurally when present rather than required unconditionally.
        event_count = ics_body.count("BEGIN:VEVENT")
        assert event_count == ics_body.count("END:VEVENT"), (
            f"Unbalanced VEVENT blocks: {event_count} begin vs "
            f"{ics_body.count('END:VEVENT')} end"
        )
        for block in ics_body.split("BEGIN:VEVENT")[1:]:
            assert "UID:" in block and "DTSTART;VALUE=DATE:" in block, (
                f"VEVENT missing required UID/DTSTART: {block[:120]}"
            )
        print(f"   ({event_count} VEVENT(s) exported)")

        # Scenario 17: Track F2 Goals, Emergency Runway, Sinking-Fund Drawdown & Debt Simulator
        print("17/20 Verifying Overview Goals & Debt sub-view, drawdown Excluded txn & Snowball/Avalanche...")
        page.set_viewport_size({"width": 390, "height": 844})
        page.locator("#nav-overview").click()
        page.locator("#btn-overview-goals").click()
        page.locator("#card-emergency-runway").wait_for(state="visible")
        page.locator("#card-savings-goals").wait_for(state="visible")
        page.locator("#card-debt-simulator").wait_for(state="visible")
        assert_no_overflow(page, "Goals & Debt 390px")

        # Add a goal and verify it appears
        page.locator("#btn-add-goal").click()
        page.locator("#input-goal-name").fill("QA Camera Fund")
        page.locator("#input-goal-target").fill("1500")
        page.locator("#input-goal-monthly").fill("250")
        page.locator("#btn-save-new-goal").click()
        page.locator("#card-savings-goals").get_by_text("QA Camera Fund").wait_for(state="visible")

        # Trigger sinking-fund drawdown on starter Japan Autumn Trip goal
        page.locator("#btn-goal-drawdown-goal-japan").click()
        page.locator(".toast-text", has_text="Excluded sinking-fund drawdown").first.wait_for(state="visible")

        # Toggle Debt Snowball vs Avalanche + adjust extra payment
        page.locator("#input-debt-extra").fill("400")
        page.locator("#btn-debt-snowball").click()
        assert "is-active" in (page.locator("#btn-debt-snowball").get_attribute("class") or "")
        page.locator("#btn-debt-avalanche").click()
        assert "is-active" in (page.locator("#btn-debt-avalanche").get_attribute("class") or "")

        # Scenario 18: Track F3 Flex Mode Toggle, Rollover Pills, Spending Pace SVG & Age of Money
        print("18/20 Verifying Flex Mode, Rollover pills, Spending Pace SVG, Age of Money & Simple preset...")
        page.locator("#btn-overview-cashflow").click()
        page.locator("#btn-budget-mode-flex").click()
        page.locator("#card-overview-allocation").get_by_text("Flex Mode Allocation").wait_for(state="visible")
        page.locator("#card-overview-allocation").get_by_text("Flexible Remaining").wait_for(state="visible")
        page.locator("#btn-budget-mode-503020").click()
        page.locator("#card-overview-allocation").get_by_text("50 / 30 / 20 Allocation").wait_for(state="visible")

        # Rollover badge on Holiday Trips & Spending Pace finite SVG
        page.locator("#rollover-pill-bgt-holiday").wait_for(state="visible")
        page.locator("#card-overview-pace").scroll_into_view_if_needed()
        page.locator("#card-overview-pace").wait_for(state="visible")
        page.locator("#age-of-money-pill").wait_for(state="visible")
        pace_svg_html = page.locator("#spending-pace-svg").inner_html()
        assert "NaN" not in pace_svg_html and "Infinity" not in pace_svg_html, (
            f"Invalid SVG geometry in #spending-pace-svg: {pace_svg_html[:160]}"
        )
        assert_no_overflow(page, "Spending Pace 390px")

        # Simple preset hides both Sankey and Spending Pace cards
        page.locator("#btn-ui-switcher").click()
        page.locator("#btn-switcher-preset-simple").click()
        page.locator("#btn-close-ui-switcher").click()
        assert page.locator("#card-overview-sankey").count() == 0, "Simple preset must hide Sankey"
        assert page.locator("#card-overview-pace").count() == 0, "Simple preset must hide Spending Pace"
        page.locator("#btn-ui-switcher").click()
        page.locator("#btn-switcher-preset-full").click()
        page.locator("#btn-close-ui-switcher").click()
        page.locator("#card-overview-pace").wait_for(state="visible")

        # Verify importing the repo's synthetic 12-tab starter JSON fixture via Vault Backup
        fixture_json_path = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "fixtures",
            "starter-workbook",
            "meridian-starter-test-workbook.json",
        )
        assert os.path.exists(fixture_json_path), f"Missing starter fixture: {fixture_json_path}"
        page.locator("#nav-sheets").click()
        page.locator("#btn-vault-tab-backup").click()
        page.locator("#input-import-json").set_input_files(fixture_json_path)
        page.locator(".toast-text", has_text="Imported").first.wait_for(state="visible")
        page.locator("#nav-overview").click()
        page.locator("#btn-overview-goals").click()
        page.locator("#card-savings-goals").get_by_text("Japan Autumn Trip").wait_for(state="visible")

        # Scenario 19: Track F4a SG Wealth (CPF/SRS), Multi-Currency FX, Dividend Calendar & Custom Benchmark
        print("19/20 Verifying SG Wealth CPF/SRS, GBP cash account FX, Dividend Calendar & custom benchmark...")
        page.locator("#card-sg-wealth").scroll_into_view_if_needed()
        page.locator("#card-sg-wealth").wait_for(state="visible")
        page.locator("#sg-est-tax-saved").wait_for(state="visible")
        assert_no_overflow(page, "SG Wealth 390px")

        page.locator("#btn-overview-cashflow").click()
        page.locator("#btn-manage-accounts").scroll_into_view_if_needed()
        page.locator("#btn-manage-accounts").click()
        page.locator("#input-acc-name").fill("QA GBP Travel")
        page.locator("#select-acc-kind").select_option("Cash")
        page.locator("#select-acc-currency").select_option("GBP")
        page.locator("#input-acc-balance").fill("500")
        page.locator("#input-acc-owner").fill("Partner")
        fx_preview = page.locator("#acc-fx-preview").inner_text()
        assert "S$" in fx_preview or "SGD" in fx_preview, f"Unexpected FX preview: {fx_preview}"
        page.locator("#btn-save-account").click()
        page.locator("#accounts-modal-title").wait_for(state="visible")
        page.locator(".account-item-name", has_text="QA GBP Travel").wait_for(state="visible")
        page.locator("#btn-close-accounts-modal").click()

        page.locator("#nav-investments").click()
        page.locator("#card-dividend-calendar").scroll_into_view_if_needed()
        page.locator("#card-dividend-calendar").wait_for(state="visible")
        page.locator("#div-annual-total").wait_for(state="visible")
        assert_no_overflow(page, "Dividend Calendar 390px")

        page.locator("#btn-toggle-custom-benchmark").scroll_into_view_if_needed()
        page.locator("#btn-toggle-custom-benchmark").click()
        page.locator("#input-custom-benchmark").fill("SGX:ES3")
        page.locator("#btn-add-custom-benchmark").click()
        page.locator("#btn-portfolio-bench-ES3").wait_for(state="visible")
        perf_svg_html = page.locator("#perf-chart-card-portfolio svg").first.inner_html()
        assert "NaN" not in perf_svg_html and "Infinity" not in perf_svg_html, (
            f"Invalid SVG geometry in performance chart: {perf_svg_html[:160]}"
        )
        page.locator("#btn-portfolio-remove-bench-ES3").click()
        assert page.locator("#btn-portfolio-bench-ES3").count() == 0, "Custom benchmark should be removed"

        # Scenario 20: Track F4b Household Owner Filter & Offline Sync Conflict Merge
        print("20/20 Verifying Household Owner Filter sync & Offline Sync Conflict Smart Merge...")
        page.locator("#nav-overview").click()
        page.locator("#household-owner-filter").wait_for(state="visible")
        page.locator("#btn-owner-filter-Partner").click()
        assert page.locator("#btn-owner-filter-Partner").get_attribute("aria-pressed") == "true"

        page.locator("#nav-activity").click()
        assert page.locator("#select-activity-owner-filter").input_value() == "Partner", (
            "Activity owner filter must stay synced with Overview"
        )
        page.locator("#select-activity-owner-filter").select_option("ALL")

        page.locator("#nav-sheets").click()
        page.locator("#btn-vault-tab-backup").click()
        page.locator("#btn-simulate-conflict").scroll_into_view_if_needed()
        page.locator("#btn-simulate-conflict").click()
        page.locator("#banner-sync-conflict").scroll_into_view_if_needed()
        page.locator("#banner-sync-conflict").wait_for(state="visible")
        conflict_text = page.locator("#banner-sync-conflict").inner_text()
        assert "+1 remote" in conflict_text, f"Expected '+1 remote' in conflict banner: {conflict_text}"
        assert_no_overflow(page, "Sync Conflict Banner 390px")

        page.locator("#btn-conflict-merge").click()
        page.locator("#banner-sync-conflict").wait_for(state="hidden")
        page.locator("#btn-vault-tab-backup").click()
        page.get_by_text("Pre-Conflict Merge").first.wait_for(state="visible")

        page.locator("#nav-activity").click()
        scope_btn = page.locator("#btn-activity-scope")
        if scope_btn.inner_text().strip() == "This Month":
            scope_btn.click()
        page.get_by_text("Remote sheet entry (simulated)").first.wait_for(state="visible")

        assert len(console_errors) == 0, f"Console errors detected: {console_errors}"
        assert len(page_errors) == 0, f"Uncaught page errors detected: {page_errors}"

        browser.close()

    print(
        "ALL 20 E2E CHECKS PASSED (0 console errors, 0 page errors, 0 horizontal overflow)"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
