# Dual Track

A web app that turns what you say, type or screenshot into one checked plan for school, work, projects and personal things. Course project for CS 415 (path: Design for Yourself).

## Run it (Chrome)

1. Unzip the folder.
2. In a terminal, go into it and start the local server:
   - Mac or Linux: `python3 serve.py`
   - Windows: `py serve.py`
3. Open http://localhost:8000 in **Chrome** (it opens by itself if Chrome is your default browser).
4. Keep the terminal window open while you use the app. Ctrl+C stops it.

Opening `index.html` by double-click does not work: the browser needs the local server.
Your plan is saved in that browser for that address, so keep using the same port.
Updating from an earlier copy: stop the old server (Ctrl+C), start the new one, and reload. A saved plan is carried over. The first page only shows on a first launch; open it again from Settings, then Setup.

No install, build step or account. The screenshot reader, fonts and icons are in `vendor/`, so everything except the microphone and the Canvas link works without internet.

## Your Canvas calendar link (optional)

1. In Canvas, open **Calendar**, choose **Calendar Feed** and copy the link.
2. In the app, paste it under **Canvas calendar link** (first page, or Sources) and press **Add link**.

The link is saved only in that browser. It is not in this folder, the zip or "Download a copy", so each person adds their own.
Treat it like a password. The app checks it on opening, every 15 minutes while open, and on **Refresh now**.
New and changed entries wait for your OK. Canvas leaves To Do items out of the feed.

On a Mac, if the app says Python could not verify the connection, run "Install Certificates.command" from your Python folder in Applications, then restart `serve.py`.

## Folders

| Path | What is in it |
|---|---|
| `js/engine/` | The logic, with no screen code: reading sentences (`parse.js`, `dates.js`), grouping (`classify.js`), duplicates and changes (`dedupe.js`), flags (`review.js`), screenshots (`screenshot.js`), syllabus, reminders |
| `js/views/` | One file per screen |
| `js/store.js` | All saved data. This is the file to replace when a backend is added |
| `css/app.css` | The visual system: colour, type, spacing, buttons, switchers and layout |
| `tests/` | `node tests/sentences.mjs`, `node tests/score.mjs`, `node tests/dedupe.mjs`, `node tests/feed.mjs` |
| `vendor/` | Third-party files and their licenses: Tesseract.js (Apache-2.0), Manrope and Inter (OFL), Lucide icons (ISC) |

## Connecting a backend later

The screens only talk to `store.js`, `feed.js` and the functions in `js/engine/`. A backend can replace `load`/`save` in `store.js`, and `parseDump`, `classify` and `readScreenshot` can be swapped for server calls that return the same fields. The only live source today is the Canvas calendar link, fetched by `serve.py` on your own computer.
