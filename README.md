# CDD Leave Monitor

A static GitHub Pages dashboard for the CDD Leave Tracker in Google Sheets. Staff maintain the tracker in Sheets. The dashboard checks for updates every five seconds while its tab is visible, and retries more slowly if a request fails. The first load and manual refresh show a centered progress ring. If the first request fails before any data loads, the dashboard retries once before showing the refresh screen. Automatic refreshes run in the background, including when you return to the tab.

The public dashboard reads a Google Apps Script feed automatically. GitHub Pages hosts the website files, and Google Sheets is the only data store. The feed returns the calendar, employee names, sections, leave and absence marks, and data-quality messages. The spreadsheet ID stays in the script configuration.

## Open the dashboard

[CDD Leave Monitor](https://cyvess.github.io/leave-monitoring-system/)

The dashboard loads the tracker when opened. Choose a year and section, then select a date to see the employees on leave.

## Maintain the feed

1. Add `feed/Code.gs` and `feed/appsscript.json` to a standalone Google Apps Script project. The manifest enables the Sheets service with read-only access.
2. In the script's **Project Settings → Script Properties**, set `TRACKER_SHEET_ID` to the ID of the source workbook.
3. Deploy as a **Web app** with **Execute as** set to the script owner and **Who has access** set to **Anyone**. The owner approves Google Sheets read access once.
4. Set `FEED_URL` in `docs/feed.js` to the deployment's `/exec` URL. When changing the feed code, edit the existing Apps Script deployment and choose a new version to keep the URL.

[Google's Apps Script deployment guide](https://developers.google.com/apps-script/guides/web)

## How calendar entries are read

- Provide year tabs named like `2026` and `2027`. Put the color legend above consecutive **Month**, **Date** and **Day** rows. Put the month and year at the start of each month block.
- The dashboard reads employee names in column B under each **Section** heading in column A. It reads the legend's current colors each time.
- Merged holiday columns below the calendar header are excluded across their full width. Month-heading merges are used only to read the calendar. A calendar-wide fill is treated as background. The dashboard lists questionable cell text, unknown fills, duplicate dates and weekday mismatches under **Sheet issues**.
- A leave-colored cell with no amount counts as one full-day mark. A cell such as `5 hrs` is shown as five partial hours. The dashboard reports days and hours separately.
- Calendar marks describe the sheet's attendance data. The source has no approval statuses or opening leave balances to calculate.

## Run locally

```powershell
python -m http.server 8000 --bind 127.0.0.1 --directory docs
```

Open [the local preview](http://127.0.0.1:8000/). GitHub Pages serves the `docs` folder on `main`.
