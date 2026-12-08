# Bulk Payslip & Certificate PDF Generator

Google Sheets + Apps Script tool: **one click → one PDF per row → saved to Drive → emailed automatically.**

![Payslip generator](../images/payslip-pdf-generator.png)

> Demo project with made-up sample data.

## Features
- Custom **⚙ PDF Tools** menu inside Google Sheets
- Generate PDFs for **all rows** or only **selected rows**
- Clean file names: `E102_Priya_Raman_Payslip_November_2026.pdf`
- Re-running replaces old versions instead of creating duplicates
- Emails each person their own PDF, with a confirmation prompt and daily-quota check
- **Status** column (`PDF ready` → `✔ Sent 08-Dec 17:30`) and a **PDF Link** column
- Pauses safely before Apps Script's 6-minute limit; run again to continue
- All text (organisation, month, folder, email wording) lives in a **Settings** sheet, not in code

## Try it in 2 minutes
1. Create a new Google Sheet → **Extensions → Apps Script**
2. Paste [`Code.gs`](Code.gs) and save
3. Run **`setupDemo`** once (approve the permissions it asks for)
4. Reload the sheet → **⚙ PDF Tools → Generate PDFs for all rows**

The demo uses `@example.com` addresses, so test emailing with your own address first.

## Adapting it
The PDF layout is plain HTML in `buildPayslipHtml_()`, so the same script can produce **certificates, offer letters, invoices or ID cards**. Change the HTML and the column names.

**Tech:** Google Apps Script (V8), Google Sheets, Drive, Gmail (MailApp)
