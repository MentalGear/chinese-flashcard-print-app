from playwright.sync_api import sync_playwright
import os

def run_verification(page):
    # 1. Setup
    page.goto("http://localhost:3000")
    page.wait_for_timeout(1000)

    # 2. Open Add Card Modal and check hint
    # We need a collection first
    page.get_by_text("＋ New Collection").click()
    page.wait_for_timeout(500)
    page.locator("#col-name-input").fill("Final Test")
    page.get_by_role("button", name="Save", exact=True).click()
    page.wait_for_timeout(1000)

    page.get_by_role("button", name="Add Card").click()
    page.wait_for_timeout(1000)

    # Check for the search hint
    page.screenshot(path="verification/screenshots/add_modal_hint.png")

    # 3. Search and add cards
    search_input = page.locator("#search-input-modal")
    search_input.fill("water")
    page.wait_for_timeout(1500)

    # Check dictionary items with gap
    page.screenshot(path="verification/screenshots/dictionary_results.png")

    # Add 4 cards for print test
    items = page.locator(".dict-item")
    for i in range(4):
        items.nth(i).click()
        page.wait_for_timeout(200)

    page.get_by_role("button", name="Done").click()
    page.wait_for_timeout(1000)

    # 4. Check for clipped buttons
    page.locator(".card-wrapper").first.hover()
    page.wait_for_timeout(500)
    page.screenshot(path="verification/screenshots/card_hover_buttons.png")

    # 5. Check Print Area
    page.emulate_media(media="print")
    page.wait_for_timeout(500)
    page.screenshot(path="verification/screenshots/print_layout_4_cards.png", full_page=True)

if __name__ == "__main__":
    os.makedirs("verification/screenshots", exist_ok=True)
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context()
        page = context.new_page()
        try:
            run_verification(page)
        finally:
            context.close()
            browser.close()
