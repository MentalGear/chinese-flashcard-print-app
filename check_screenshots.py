import os
files = ["verification/screenshots/collection_view.png", "verification/screenshots/start_view_duplicated.png", "verification/screenshots/archive_view.png", "verification/screenshots/collection_hidden.png", "verification/screenshots/collection_show_hidden.png", "verification/screenshots/print_selection_mode.png"]
for f in files:
    if os.path.exists(f):
        print(f"{f}: {os.path.getsize(f)} bytes")
    else:
        print(f"{f}: NOT FOUND")
