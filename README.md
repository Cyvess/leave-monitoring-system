# CDD Leave Monitor

A static GitHub Pages dashboard for the CDD Leave Tracker in Google Sheets. Staff maintain the tracker in Sheets. The dashboard reads the calendar and refreshes every 15 seconds while its tab is visible. It also refreshes on return to the tab and when you click the refresh button.

The site opens with fictional demo data until you connect Google Sheets. GitHub hosts the website files. Google handles sign-in and checks which accounts can open the spreadsheet. The app has no database or server. It stores the sheet ID and OAuth client ID in browser settings for convenience. Access tokens and live data stay in memory until you disconnect or close the page.

## Open the dashboard

[CDD Leave Monitor](https://cyvess.github.io/leave-monitoring-system/)

1. Click **Connect Google Sheets**.
2. Enter the tracker link and a Google OAuth **Web application** client ID.
3. Continue with a Google account that already has access to the tracker. Grant read access when prompted.

## Set up Google sign-in

1. In your Google Cloud project, [enable the Google Sheets API](https://console.cloud.google.com/apis/library/sheets.googleapis.com).
2. Set up your OAuth consent screen in [Google Auth Platform](https://console.cloud.google.com/auth/overview). For an external app in testing, add the Google accounts that will use the dashboard under **Audience**. For a Workspace-only deployment, configure the audience according to your organization's Google Workspace settings.
3. Create a **Web application** OAuth client under **Clients**. Add `https://cyvess.github.io` as an **Authorized JavaScript origin**. Enter the origin without the repository path.
4. Copy the client ID into the dashboard. The app requests the Google Sheets read-only scope and makes requests for the spreadsheet you enter. Keep the sheet restricted to the Google accounts that should see it.

[Google's browser OAuth setup guide](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)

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

Open [the local preview](http://127.0.0.1:8000/). To test Google sign-in locally, add the matching local JavaScript origin to your OAuth client. GitHub Pages serves the `docs` folder on `main`.
