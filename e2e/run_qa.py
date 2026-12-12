import json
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
        browser = p.chromium.launch(
            executable_path="/usr/bin/google-chrome",
            headless=True,
            args=["--no-sandbox", "--disable-dev-shm-usage"],
        )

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
        print("1/10 Verifying initial load, starter Singapore categories, and mobile layout...")
        page.goto(BASE_URL, wait_until="networkidle")
        page.get_by_text("Budget Overview").wait_for(state="visible")
        assert page.get_by_text("HDB / Rent").is_visible()
        assert page.get_by_text("Motorcycle Servicing & Repair").is_visible()
        assert page.get_by_text("Holiday Trips").is_visible()
        assert_no_overflow(page, "Overview mobile")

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

        # Scenario 2: Stealth Mode toggle
        print("2/10 Verifying Stealth Mode privacy blur...")
        page.locator("#btn-stealth-toggle").click()
        assert page.locator(".app-shell.stealth-active").count() == 1
        blur_filter = page.evaluate(
            "() => getComputedStyle(document.querySelector('.stealth-value')).filter"
        )
        assert "blur" in blur_filter, f"Expected blur filter, got {blur_filter}"
        page.locator("#btn-stealth-toggle").click()
        assert page.locator(".app-shell.stealth-active").count() == 0

        # Scenario 3: Custom Category creation
        print("3/10 Verifying custom budget category creation...")
        page.locator("#btn-add-category").click()
        page.locator("#input-cat-name").fill("Gym Membership")
        page.locator("#select-cat-bucket").select_option("Wants")
        page.locator("#input-cat-limit").fill("120")
        page.locator("#btn-save-category").click()
        page.locator(".category-row-name", has_text="Gym Membership").wait_for(
            state="visible"
        )

        # Scenario 4: Quick-Add + Activity Search/Filter + Duplicate + Split + Month Picker
        print("4/10 Verifying Quick-Add, Activity search padding, Split, Duplicate & Month Picker...")
        page.locator("#fab-quick-add").click()
        page.locator("#btn-txn-type-Expense").click()
        page.locator("#input-txn-amount").fill("45.50")
        page.locator("#select-txn-category").select_option("Groceries")
        page.locator("#input-txn-date").fill("2026-12-11")
        page.locator("#input-txn-note").fill("QA Cold Storage run")
        page.locator("#btn-save-txn").click()

        page.locator("#nav-activity").click()
        page.locator("#input-activity-search").wait_for(state="visible")
        assert_no_overflow(page, "Activity mobile")

        # Check search input left padding prevents icon overlap
        pad_left = page.evaluate(
            "() => parseFloat(getComputedStyle(document.querySelector('#input-activity-search')).paddingLeft)"
        )
        assert pad_left >= 38, f"Search input paddingLeft too small: {pad_left}"

        page.locator("#input-activity-search").fill("QA Cold Storage")
        page.locator(".txn-note", has_text="QA Cold Storage run").first.wait_for(
            state="visible"
        )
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

        # Scenario 5: Recurring Tab + Log & Advance
        print("5/10 Verifying Recurring schedule add & 1-tap Log & Advance...")
        page.locator("#nav-recurring").click()
        assert_no_overflow(page, "Recurring mobile")
        page.locator("#btn-add-recurring").click()
        page.locator("#input-rec-name").fill("QA Fiber Plan")
        page.locator("#select-rec-category").select_option("Utilities & Telco")
        page.locator("#input-rec-amount").fill("39.90")
        page.locator("#select-rec-freq").select_option("Monthly")
        page.locator("#input-rec-date").fill("2026-12-12")
        page.locator("#btn-save-recurring").click()

        rec_card = page.locator("article.recurring-card", has_text="QA Fiber Plan")
        rec_card.wait_for(state="visible")
        rec_card.locator('[id^="btn-log-recurring-"]').click()
        rec_card.get_by_text("Next due: 2027-01-12").wait_for(state="visible")

        # Scenario 6: Investments Tab (Yahoo Finance Style) & Ticker Detail Modal
        print("6/10 Verifying Yahoo Finance Investments tab, Sparklines, Detail Modal & BUY trade...")
        page.locator("#nav-investments").click()
        assert_no_overflow(page, "Investments mobile")
        assert page.locator("svg.sparkline-svg").count() >= 4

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

        # Scenario 7: Net Worth Accounts CRUD
        print("7/10 Verifying Net Worth Accounts CRUD...")
        page.locator("#nav-overview").click()
        initial_nw = parse_sgd(page.locator(".networth-hero-amount").inner_text())
        page.locator("#btn-manage-accounts").click()
        page.locator("#input-acc-name").fill("QA UOB Stash")
        page.locator("#select-acc-kind").select_option("Savings")
        page.locator("#input-acc-balance").fill("5000")
        page.locator("#input-acc-institution").fill("UOB")
        page.locator("#btn-save-account").click()
        page.locator("#btn-close-accounts-modal").click()
        updated_nw = parse_sgd(page.locator(".networth-hero-amount").inner_text())
        assert abs((updated_nw - initial_nw) - 5000.0) < 0.05, (
            f"Expected Net Worth +5000, got {initial_nw} -> {updated_nw}"
        )

        # Scenario 8: Sheets Vault (URL validation, Sheet Doctor Clone, Snapshots, Export)
        print("8/10 Verifying Sheets Vault, URL guard, Sheet Doctor Clone, Snapshots & Exports...")
        page.locator("#nav-sheets").click()
        assert_no_overflow(page, "Sheets Vault mobile")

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

        # Save manual golden snapshot before blank reset / corruption test
        page.locator("#input-snapshot-label").fill("QA Golden State")
        page.locator("#btn-save-snapshot").click()
        page.locator(".snapshot-label", has_text="QA Golden State").first.wait_for(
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

        # Reset to Blank Template, then restore QA Golden State snapshot
        page.locator("#select-new-sheet-template").select_option("blank")
        page.locator("#btn-create-fresh-sheet").click()
        page.locator(".toast-text", has_text="Blank template").first.wait_for(
            state="visible"
        )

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

        # Scenario 9: Security PIN Lock & AES-256-GCM Encryption Verification
        print("9/10 Verifying AES-256-GCM PIN Lock & Zero Plaintext Leak in localStorage...")
        page.locator("#input-setup-pin").fill("2468")
        page.locator("#btn-enable-pin").click()
        page.get_by_text("AES-256-GCM Vault Active").wait_for(state="visible")

        vault_raw = page.evaluate("() => localStorage.getItem('meridian_vault_data_v1')")
        assert vault_raw is not None and '"alg":"AES-GCM"' in vault_raw, (
            "Vault data in localStorage is not AES-GCM encrypted!"
        )
        assert "HDB / Rent" not in vault_raw, "Plaintext category leaked in encrypted vault!"
        assert "NVDA" not in vault_raw, "Plaintext ticker leaked in encrypted vault!"
        assert "UOB" not in vault_raw, "Plaintext account leaked in encrypted vault!"

        # Lock app, reject wrong PIN, unlock with 2468
        page.locator("#btn-vault-lock-now").click()
        page.locator("#pin-lock-screen").wait_for(state="visible")
        page.locator("#input-pin-unlock").fill("0000")
        page.locator("#btn-unlock-pin").click()
        page.locator(".pin-error-banner", has_text="Incorrect PIN.").wait_for(
            state="visible"
        )

        page.locator("#input-pin-unlock").fill("2468")
        page.locator("#btn-unlock-pin").click()
        page.locator("#pin-lock-screen").wait_for(state="hidden")

        # Scenario 10: PWA Manifest + iPad & MacBook Responsive Fullscreen Resize Checks
        print("10/10 Verifying PWA Manifest & iPad (820x1180) + MacBook (1440x900) Fullscreen Resize...")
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
        page.locator("#btn-layout-auto").click()
        page.wait_for_timeout(300)
        restored_w = page.evaluate(
            "() => document.querySelector('.app-shell').getBoundingClientRect().width"
        )
        assert 1140 <= restored_w <= 1200, f"Expected restored Auto width ~1180px, got {restored_w}"
        assert_no_overflow(page, "MacBook Sheets Vault Auto")

        assert len(console_errors) == 0, f"Console errors detected: {console_errors}"
        assert len(page_errors) == 0, f"Uncaught page errors detected: {page_errors}"

        browser.close()

    print("ALL 10 E2E CHECKS PASSED (0 console errors, 0 page errors, 0 horizontal overflow)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
