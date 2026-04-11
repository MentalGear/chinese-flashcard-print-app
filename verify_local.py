from playwright.sync_api import sync_playwright
import os

def run_verification():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(record_video_dir="verification/videos")
        page = context.new_page()
        try:
            page.goto("http://localhost:3000")
            page.wait_for_timeout(2000)
            page.screenshot(path="verification/screenshots/final.png")
        finally:
            context.close()
            browser.close()

if __name__ == "__main__":
    run_verification()
