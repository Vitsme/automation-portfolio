# Staff Attendance Dashboard – Biometric + Leave Reconciliation

Google Sheets + Apps Script tool that **merges a biometric punch export with leave records and holidays**, works out every employee's status for every working day, and builds a dashboard for HR.

![Attendance dashboard](../images/attendance-dashboard.png)

> Demo project with made-up sample data (24 staff, November 2026).

## What it catches
| Status | Rule |
|---|---|
| Present | Punched in on time and out |
| Late | In-punch later than shift start + grace minutes |
| Half-day | Worked fewer hours than the half-day threshold |
| Missing out-punch | In-punch with no out-punch |
| Leave | Covered by an approved leave entry |
| **Absent – leave not applied** | No punch and no leave on a working day |
| **Punched while on leave** | Leave applied but the person punched in (mismatch) |

Sundays and holidays are skipped automatically.

## Output sheets
- **Daily Status**: one row per employee per working day
- **Summary**: per-employee counts plus **Attendance %** = (present + ½ half-days) ÷ (working days − approved leave)
- **Dashboard**: KPI cards, an attendance % by department chart, and a **Needs attention** list (e.g. "4 days absent without leave", "7 late arrivals", "1 missing out-punch")

## Try it in 2 minutes
1. New Google Sheet → **Extensions → Apps Script** → paste [`Code.gs`](Code.gs) → save
2. Run **`setupDemo`** (approve permissions). It creates sample data and builds the dashboard
3. Reload the sheet → **📊 Attendance → Refresh dashboard** whenever data changes

## Using real data
Paste your biometric export into the **Biometric** sheet (`Emp ID, Date, In, Out`), keep **Leave** and **Holidays** up to date, and set the month, grace minutes, half-day hours and weekly off in **Settings**.

**Tech:** Google Apps Script (V8), Google Sheets, Sheets Charts
