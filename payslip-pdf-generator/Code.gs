/**
 * Bulk Payslip & Certificate PDF Generator — Google Sheets + Apps Script
 *
 * One click turns every row of the "Employees" sheet into its own PDF payslip,
 * saves it to a Drive folder with a clean name, and (optionally) emails it.
 *
 * Setup: Extensions → Apps Script → paste this file → run setupDemo() once
 * (creates sample sheets) → reload the spreadsheet → use the "PDF Tools" menu.
 *
 * Demo project: all names and figures in setupDemo() are made up.
 */

const SHEET_EMP = 'Employees';
const SHEET_SET = 'Settings';
const MAX_RUNTIME_MS = 5 * 60 * 1000; // stop safely before Apps Script's 6-min limit

// Column headers (order matters for setupDemo; lookups are by name)
const HEADERS = ['Emp ID', 'Name', 'Department', 'Email', 'Days Paid',
  'Basic', 'HRA', 'Allowance', 'Bonus', 'PF', 'ESI', 'Prof Tax', 'LOP',
  'Net Pay', 'Status', 'PDF Link'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('⚙ PDF Tools')
    .addItem('▶ Generate PDFs for all rows', 'generateAll')
    .addItem('Generate for selected rows', 'generateSelected')
    .addSeparator()
    .addItem('Email PDFs to employees', 'emailAll')
    .addItem('Open output folder in Drive', 'openFolder')
    .addSeparator()
    .addItem('Reset status column', 'resetStatus')
    .addToUi();
}

/* ---------- Settings ---------- */

function getSettings_() {
  const rows = SpreadsheetApp.getActive().getSheetByName(SHEET_SET).getDataRange().getValues();
  const s = {};
  rows.forEach(r => { if (r[0]) s[String(r[0]).trim()] = r[1]; });
  return {
    org: s['Organisation name'] || 'My Organisation',
    month: s['Pay month'] || 'This month',
    folder: s['Drive folder name'] || 'Payslips',
    subject: s['Email subject'] || 'Your payslip',
    body: s['Email message'] || 'Please find your payslip attached.',
  };
}

function getFolder_(name) {
  const it = DriveApp.getFoldersByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFolder(name);
}

/* ---------- Generate ---------- */

function generateAll() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_EMP);
  const last = sh.getLastRow();
  if (last < 2) return SpreadsheetApp.getUi().alert('No employee rows found.');
  const rows = [];
  for (let r = 2; r <= last; r++) rows.push(r);
  generateRows_(rows);
}

function generateSelected() {
  const active = SpreadsheetApp.getActiveSheet();
  const range = active.getActiveRange();
  if (!range || active.getName() !== SHEET_EMP) {
    return SpreadsheetApp.getUi().alert('Select rows on the Employees sheet first.');
  }
  const rows = [];
  for (let r = range.getRow(); r < range.getRow() + range.getNumRows(); r++) if (r >= 2) rows.push(r);
  generateRows_(rows);
}

function generateRows_(rowNumbers) {
  const start = Date.now();
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEET_EMP);
  const settings = getSettings_();
  const folder = getFolder_(settings.folder);
  const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const col = name => header.indexOf(name); // 0-based
  const data = sh.getDataRange().getValues();
  let done = 0, skipped = 0;

  for (const r of rowNumbers) {
    if (Date.now() - start > MAX_RUNTIME_MS) {
      ss.toast(`Paused after ${done} PDFs to avoid the time limit. Run again to continue.`, 'PDF Tools', 10);
      return;
    }
    const row = data[r - 1];
    if (!row[col('Emp ID')]) continue;
    if (String(row[col('Status')]).indexOf('PDF ready') === 0 || String(row[col('Status')]).indexOf('✔') === 0) { skipped++; continue; }

    const emp = {};
    header.forEach((h, i) => emp[h] = row[i]);
    const fileName = `${emp['Emp ID']}_${String(emp['Name']).replace(/\s+/g, '_')}_Payslip_${String(settings.month).replace(/\s+/g, '_')}.pdf`;

    const html = buildPayslipHtml_(emp, settings);
    const pdf = Utilities.newBlob(html, 'text/html', 'payslip.html').getAs('application/pdf').setName(fileName);
    const old = folder.getFilesByName(fileName);
    while (old.hasNext()) old.next().setTrashed(true); // replace earlier version
    const file = folder.createFile(pdf);

    sh.getRange(r, col('PDF Link') + 1).setValue(file.getUrl());
    sh.getRange(r, col('Status') + 1).setValue('PDF ready');
    done++;
  }
  ss.toast(`Created ${done} PDFs${skipped ? `, skipped ${skipped} already done` : ''}.`, 'PDF Tools', 8);
}

function buildPayslipHtml_(e, s) {
  const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN');
  const earnings = [['Basic', e['Basic']], ['HRA', e['HRA']], ['Allowance', e['Allowance']], ['Bonus', e['Bonus']]];
  const deductions = [['PF', e['PF']], ['ESI', e['ESI']], ['Prof. Tax', e['Prof Tax']], ['LOP', e['LOP']]];
  const gross = earnings.reduce((a, x) => a + Number(x[1] || 0), 0);
  const ded = deductions.reduce((a, x) => a + Number(x[1] || 0), 0);
  let rows = '';
  for (let i = 0; i < earnings.length; i++) {
    rows += `<tr><td>${earnings[i][0]}</td><td class="n">${inr(earnings[i][1])}</td>
             <td>${deductions[i][0]}</td><td class="n">${inr(deductions[i][1])}</td></tr>`;
  }
  return `
  <html><head><style>
    body{font-family:Arial,sans-serif;color:#222;margin:30px}
    .box{border:2px solid #0f2a43;border-radius:8px;padding:24px}
    h1{text-align:center;color:#0f2a43;margin:0;font-size:22px}
    .sub{text-align:center;color:#666;margin:4px 0 18px}
    .info td{padding:4px 12px 4px 0} table.p{width:100%;border-collapse:collapse;margin-top:12px}
    table.p td,table.p th{border:1px solid #ccc;padding:8px} th{background:#f1f4f8;text-align:left}
    .n{text-align:right} .net{background:#0f2a43;color:#fff;text-align:center;padding:12px;font-size:18px;margin-top:16px;border-radius:6px}
    .foot{font-size:10px;color:#888;margin-top:20px;text-align:center}
  </style></head><body><div class="box">
    <h1>${s.org}</h1><div class="sub">Payslip for ${s.month}</div>
    <table class="info"><tr><td><b>Name:</b> ${e['Name']}</td><td><b>Emp ID:</b> ${e['Emp ID']}</td></tr>
      <tr><td><b>Department:</b> ${e['Department']}</td><td><b>Days Paid:</b> ${e['Days Paid']}</td></tr></table>
    <table class="p"><tr><th>Earnings</th><th class="n">Amount</th><th>Deductions</th><th class="n">Amount</th></tr>
      ${rows}
      <tr><th>Gross</th><th class="n">${inr(gross)}</th><th>Total deductions</th><th class="n">${inr(ded)}</th></tr></table>
    <div class="net">Net Pay: ${inr(gross - ded)}</div>
    <div class="foot">This is a computer-generated payslip and does not require a signature.</div>
  </div></body></html>`;
}

/* ---------- Email ---------- */

function emailAll() {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(SHEET_EMP);
  const settings = getSettings_();
  const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const col = name => header.indexOf(name);
  const data = sh.getDataRange().getValues();

  const quota = MailApp.getRemainingDailyQuota();
  const ui = SpreadsheetApp.getUi();
  const pending = data.slice(1).filter(r => r[col('Status')] === 'PDF ready' && r[col('Email')]).length;
  if (!pending) return ui.alert('Nothing to send. Generate PDFs first.');
  const ok = ui.alert(`Send ${pending} payslip emails? (daily quota left: ${quota})`, ui.ButtonSet.YES_NO);
  if (ok !== ui.Button.YES) return;

  let sent = 0;
  for (let i = 1; i < data.length; i++) {
    const r = data[i];
    if (r[col('Status')] !== 'PDF ready' || !r[col('Email')] || sent >= quota) continue;
    const fileId = String(r[col('PDF Link')]).match(/[-\w]{25,}/);
    if (!fileId) continue;
    const pdf = DriveApp.getFileById(fileId[0]).getBlob();
    MailApp.sendEmail({
      to: r[col('Email')],
      subject: `${settings.subject} – ${settings.month}`,
      body: `Dear ${r[col('Name')]},\n\n${settings.body}\n\nRegards,\n${settings.org}`,
      attachments: [pdf],
    });
    sh.getRange(i + 1, col('Status') + 1).setValue('✔ Sent ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'dd-MMM HH:mm'));
    sent++;
  }
  ss.toast(`Sent ${sent} emails.`, 'PDF Tools', 8);
}

/* ---------- Helpers ---------- */

function openFolder() {
  const url = getFolder_(getSettings_().folder).getUrl();
  const html = HtmlService.createHtmlOutput(`<a href="${url}" target="_blank">Open the payslip folder in Drive</a>`)
    .setWidth(300).setHeight(60);
  SpreadsheetApp.getUi().showModalDialog(html, 'Output folder');
}

function resetStatus() {
  const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_EMP);
  const header = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const last = sh.getLastRow();
  if (last < 2) return;
  sh.getRange(2, header.indexOf('Status') + 1, last - 1, 2).clearContent();
}

/* ---------- Demo data ---------- */

function setupDemo() {
  const ss = SpreadsheetApp.getActive();
  let emp = ss.getSheetByName(SHEET_EMP) || ss.insertSheet(SHEET_EMP);
  emp.clear();
  const people = [
    ['E101', 'Arun Kumar', 'Admin', 18000, 7200, 4000, 0, 1500, 0, 200, 0],
    ['E102', 'Priya Raman', 'Finance', 22000, 8800, 6000, 0, 1800, 0, 200, 600],
    ['E103', 'Karthik S', 'Teaching', 20500, 8200, 5000, 0, 1700, 0, 200, 0],
    ['E104', 'Meena Devi', 'Teaching', 19000, 7600, 5000, 0, 1500, 0, 200, 0],
    ['E105', 'Rahul Nair', 'IT', 26000, 10400, 7000, 0, 1800, 0, 200, 0],
    ['E106', 'Divya M', 'HR', 17500, 7000, 4500, 0, 1200, 0, 200, 0],
    ['E107', 'Suresh Babu', 'Transport', 14000, 5600, 3000, 0, 1000, 250, 200, 0],
    ['E108', 'Lakshmi P', 'Accounts', 19500, 7800, 5000, 0, 1500, 0, 200, 0],
  ];
  const rows = people.map(p => {
    const [id, name, dept, basic, hra, allow, bonus, pf, esi, pt, lop] = p;
    const email = name.split(' ')[0].toLowerCase() + '@example.com';
    return [id, name, dept, email, lop ? 29 : 30, basic, hra, allow, bonus, pf, esi, pt, lop, '', '', ''];
  });
  emp.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS])
    .setFontWeight('bold').setBackground('#0f9d58').setFontColor('#fff');
  emp.getRange(2, 1, rows.length, HEADERS.length).setValues(rows);
  // Net Pay formula = earnings - deductions
  emp.getRange(2, 14, rows.length, 1).setFormulaR1C1('=SUM(RC[-8]:RC[-5])-SUM(RC[-4]:RC[-1])');
  emp.getRange(2, 6, rows.length, 9).setNumberFormat('₹#,##0');
  emp.setFrozenRows(1);
  emp.autoResizeColumns(1, HEADERS.length);

  let set = ss.getSheetByName(SHEET_SET) || ss.insertSheet(SHEET_SET);
  set.clear();
  set.getRange(1, 1, 6, 2).setValues([
    ['Setting', 'Value'],
    ['Organisation name', 'ABC Educational Trust'],
    ['Pay month', 'November 2026'],
    ['Drive folder name', 'Payslips - Demo'],
    ['Email subject', 'Your payslip'],
    ['Email message', 'Please find your payslip for this month attached.'],
  ]);
  set.getRange(1, 1, 1, 2).setFontWeight('bold');
  set.autoResizeColumns(1, 2);
  ss.setActiveSheet(emp);
  SpreadsheetApp.getUi().alert('Demo data created. Reload the spreadsheet to see the "PDF Tools" menu.');
}
