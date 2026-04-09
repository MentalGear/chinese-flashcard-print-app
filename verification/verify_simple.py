from playwright.sync_api import sync_playwright
import os

def run_verification(page):
    # 1. Setup
    page.goto("http://localhost:3000")
    page.wait_for_timeout(1000)

    # 2. Create collection
    page.get_by_text("New Collection").click()
    page.wait_for_timeout(500)
    page.locator("#col-name-input").fill("My Collection")
    page.get_by_role("button", name="Save", exact=True).click()
    page.wait_for_timeout(1000)

    # 3. Add card (Commit with Done)
    page.get_by_role("button", name="Add Card").click()
    page.wait_for_timeout(1000)
    page.get_by_placeholder("Search dictionary...").fill("water")
    page.wait_for_timeout(2000)
    page.locator(".dict-item").first.click()
    page.wait_for_timeout(500)
    page.get_by_role("button", name="Done").click()
    page.wait_for_timeout(1000)

    # 4. Edit card
    page.locator(".card-wrapper").first.hover()
    page.wait_for_timeout(500)
    page.locator(".card-edit-btn").first.click()
    page.wait_for_timeout(1000)
    page.locator("#edit-notes").fill("Test Note")
    page.screenshot(path="verification/screenshots/edit_modal.png")
    page.get_by_role("button", name="Save Changes").click()
    page.wait_for_timeout(1000)
    page.screenshot(path="verification/screenshots/card_with_note.png")

    # 5. Delete modal
    page.locator(".card-wrapper").first.hover()
    page.wait_for_timeout(500)
    page.locator(".card-delete").first.click()
    page.wait_for_timeout(1000)
    page.screenshot(path="verification/screenshots/delete_modal.png")

if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context()
        page = context.new_page()
        try:
            run_verification(page)
        finally:
            context.close()
            browser.close()
