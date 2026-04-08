from playwright.sync_api import sync_playwright
import os

def run_verification(page):
    # 1. Start setup
    page.on("dialog", lambda dialog: dialog.accept("My Collection"))
    page.goto("http://localhost:3000")
    page.wait_for_timeout(1500)

    # 2. Create collection
    page.get_by_text("New Collection").click()
    page.wait_for_timeout(1500)

    # After window.newCollection, it opens the collection.
    # We need to go back to Start view to rename it.
    page.get_by_text("Back to Collections").click()
    page.wait_for_timeout(1000)

    # Now rename
    page.on("dialog", lambda dialog: dialog.accept("Renamed Collection") if dialog.type == "prompt" else None)
    page.locator(".collection-card").first.hover()
    page.wait_for_timeout(500)
    page.locator(".collection-edit-btn").first.click()
    page.wait_for_timeout(1000)
    page.screenshot(path="verification/screenshots/renamed_collection.png")

    # 3. Add card with STAGING logic
    page.get_by_text("Renamed Collection").first.click()
    page.wait_for_timeout(1000)
    page.get_by_role("button", name="Add Card").click()
    page.wait_for_timeout(1500)

    search_input = page.get_by_placeholder("Search dictionary...")
    search_input.fill("fire")
    page.wait_for_timeout(2500)
    page.locator(".dict-item").first.click()
    page.wait_for_timeout(500)

    # Close modal WITHOUT Done (should NOT save)
    page.locator("#add-card-modal .modal-close").click()
    page.wait_for_timeout(1000)
    page.screenshot(path="verification/screenshots/after_close_no_save.png")

    # Open again and Done
    page.get_by_role("button", name="Add Card").click()
    page.wait_for_timeout(1500)
    search_input = page.get_by_placeholder("Search dictionary...")
    search_input.fill("fire")
    page.wait_for_timeout(2500)
    page.locator(".dict-item").first.click()
    page.wait_for_timeout(500)
    page.get_by_role("button", name="Done").click()
    page.wait_for_timeout(1500)
    page.screenshot(path="verification/screenshots/after_done_save.png")

    # 4. Edit card properties
    page.locator(".card-wrapper").first.hover()
    page.wait_for_timeout(1000)
    page.locator(".card-edit-btn").first.click()
    page.wait_for_timeout(1500)
    page.locator("#edit-pinyin").fill("HUO-CUSTOM")
    page.locator("#edit-notes").fill("My personal note about fire.")
    page.screenshot(path="verification/screenshots/edit_modal_filled.png")
    page.get_by_role("button", name="Save Changes").click()
    page.wait_for_timeout(1500)
    page.screenshot(path="verification/screenshots/card_after_edit.png")

    # 5. Delete with Custom Modal
    page.locator(".card-wrapper").first.hover()
    page.wait_for_timeout(1000)
    page.locator(".card-delete").first.click()
    page.wait_for_timeout(1500)
    page.screenshot(path="verification/screenshots/delete_modal_open.png")
    page.get_by_role("button", name="Remove").click()
    page.wait_for_timeout(1500)
    page.screenshot(path="verification/screenshots/final_empty_collection.png")

if __name__ == "__main__":
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(record_video_dir="verification/videos")
        page = context.new_page()
        try:
            run_verification(page)
        finally:
            context.close()
            browser.close()
