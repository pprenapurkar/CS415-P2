# Build notes: where we invested and where we cut corners

Working notes for P4 Part 1. This is about how it was built; how to use it is in the feature guide.

## Invested

1. **Say it or type it, get separate tasks.** Chrome speech recognition with an editable live transcript, then our own rules split one long ramble into tasks with date, time, priority, note and group, and show why each group was chosen.
2. **One review screen for every input.** Flags missing or uncertain title, date, time and group; duplicates and changes with Keep existing / Replace / Keep both; overlapping meetings; nothing is saved before this screen.
3. **Screenshot reading.** Month grids, a week view and to-do lists, read inside the browser (the picture is not uploaded), with the source's freshness tracked.

## Duct tape and limits

| Shortcut | Why it is acceptable for now |
|---|---|
| Keyword and pattern rules, no AI model | Predictable, explainable and private. Unusual phrasing will be misread, which the review screen is there to catch |
| Speech uses Chrome's built-in service (audio goes to Google) | No server of ours needed. Stated in the app. Chrome only |
| Canvas comes in through the private calendar link, not the Canvas API | No admin approval or access token needed, and read only. It has dates and titles, not submission status or To Do items |
| The link is fetched by the small local server | Works only when the app runs from `serve.py` on your laptop, and only refreshes while the app is open |
| No live connections to Outlook or Google | Screenshots cover them for now |
| Other "Connect" buttons are placeholders marked "Soon" | Shows where live connections would go. They ask for no sign-in and connect nothing, and say so |
| A missing time is filled in as end of day (default 5 PM) | Most spoken tasks have no time. Shown as "EOD", editable, and never counted as a clash or a change. Meetings and appointments are flagged |
| Google Keep is only a shortcut that opens keep.google.com | We do not read notes. It saves switching tabs, and a screenshot of a note can still be uploaded |
| Saved in the browser only | One user, one laptop for the demo |
| Quiet-week hint compares with fixed sample history | Real history needs weeks of use. Labelled "sample history" in the app |
| "Load a sample week" is hard-coded data | Demo setup only, removable |
| Syllabus check reads one dated line at a time | Optional feature; tables and "week 5" schedules will not parse |
| Camera takes one still picture; printed text only | Handwriting and skewed pages are future work. Every photo item is marked to check |
| Reminders are an exported calendar file | A web page cannot notify when closed without a server |
| No repeating events, no time zones | Repeats are flagged and only the next one is added |
| Saying "cancel ..." does not delete anything | Listed under "Left out" on the review screen; delete by hand |

## Visual passes (Sat Dec 5)

First pass, from our written design brief: removed the one-sided colour strokes and most boxes. Looking at it, we found it too flat: things that needed attention looked like everything else.

Second pass, from our second brief: three weights of container. Things to act on (capture box, "Worth a check" cards, review cards that need a decision, dialogs) are framed and slightly lifted. The task list stays flat, and only a row that is overdue, overlapping or unconfirmed is lifted. Sources sit in one quiet frame. Strokes always go the whole way round. Amber is kept for things that need attention. "Worth a check" is back to one list of cards; the earlier To resolve / Out of date / Possibly missing headings are now each card's title.

Screens and features are the same. This was for scanning and hierarchy; it has not been tested with users.

## Fixed after trying it (Sat Dec 5)

- Two spoken tasks could merge into one when the first ended in "p.m." ("Dentist Friday at 4 p.m. Pay rent Tuesday."). The dot after "p.m." was removed along with the sentence break. It now splits, "2 p.m. Friday" still stays together, and both cases are in `tests/sentences.mjs`.

## What has been checked, and what has not

- Test sentences from P2/P3 (small sets written with AI help): dates and times 95–100% right, group 89–96%. The rules were adjusted while looking at these results, so expect worse on new phrasing.
- Duplicate and change cases from P3: 40/40 and 15/16. Same caution.
- Screenshots: tuned on three real month views (Canvas, Outlook, Google Calendar) and the earlier mock list and week samples. The dated items in those are read, except one faded completed task. No independent screenshot test yet.
- Every screen was clicked through automatically in a headless Chromium at laptop and phone widths, with a simulated microphone and camera.
- Canvas link: tested with a made-up feed written the way Canvas's open-source code writes it, and a stand-in for the download.
- **Not tested:** a real Canvas link, a real microphone, a real camera, Chrome on your own laptop, importing the reminder file into a real calendar, Windows.
- No test with users yet.

## AI use (the course requires disclosure)

The code in this folder was written by Claude (Anthropic) from our feature choices, design direction, example sentences and screenshots. Add your other AI use (earlier Claude chats, ChatGPT, Figma Make) to the submission.
