/**
 * Staff Attendance Dashboard — Google Sheets + Apps Script
 *
 * Merges a biometric punch export with leave records and holidays, works out
 * each person's status for every working day, and builds:
 *   • Daily Status  – one row per employee per day
 *   • Summary       – per-employee counts and attendance %
 *   • Dashboard     – KPI cards, attendance % by department (chart) and a
 *                     "Needs attention" list for HR follow-up
 *
 * Setup: Extensions → Apps Script → paste this file → run setupDemo() once →
 * reload the sheet → Attendance menu → Refresh dashboard.
 *
 * Demo project: setupDemo() creates made-up staff and punch data.
 */

const S = { EMP: 'Employees', BIO: 'Biometric', LEAVE: 'Leave', HOL: 'Holidays', SET: 'Settings',
            DAILY: 'Daily Status', SUM: 'Summary', DASH: 'Dashboard' };

function onOpen() {
  SpreadsheetApp.getUi().createMenu('📊 Attendance')
    .addItem('⟳ Refresh dashboard', 'refreshDashboard')
    .addSeparator()
    .addItem('Create demo data', 'setupDemo')
    .addToUi();
}

/* ---------- helpers ---------- */

let TZ_CACHE = null;
const tz_ = () => TZ_CACHE || (TZ_CACHE = SpreadsheetApp.getActive().getSpreadsheetTimeZone());
const dkey_ = d => Utilities.formatDate(new Date(d), tz_(), 'yyyy-MM-dd');

/** Minutes since midnight from "09:12", a Date, or a Sheets time value. */
function mins_(v) {
  if (v === '' || v === null || v === undefined) return null;
  if (v instanceof Date) return v.getHours() * 60 + v.getMinutes();
  if (typeof v === 'number') return Math.round(v * 24 * 60); // fraction of a day
  const m = String(v).match(/(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
const hhmm_ = m => m === null ? '' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function settings_() {
  const s = {};
  SpreadsheetApp.getActive().getSheetByName(S.SET).getDataRange().getValues()
    .forEach(r => { if (r[0]) s[String(r[0]).trim()] = r[1]; });
  const month = s['Month (yyyy-MM)'] instanceof Date
    ? Utilities.formatDate(s['Month (yyyy-MM)'], tz_(), 'yyyy-MM') : String(s['Month (yyyy-MM)']);
  return {
    month,
    grace: Number(s['Late grace (minutes)'] || 10),
    halfDayHours: Number(s['Half-day if hours below'] || 4.5),
    weeklyOff: String(s['Weekly off (0=Sun … 6=Sat)'] ?? '0').split(',').map(Number),
  };
}

function rows_(name) {
  const v = SpreadsheetApp.getActive().getSheetByName(name).getDataRange().getValues();
  return v.slice(1).filter(r => r[0] !== '');
}

function writeSheet_(name, header, rows) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  sh.getCharts().forEach(c => sh.removeChart(c));
  sh.getRange(1, 1, 1, header.length).setValues([header])
    .setFontWeight('bold').setBackground('#3b5bdb').setFontColor('#fff');
  if (rows.length) sh.getRange(2, 1, rows.length, header.length).setValues(rows);
  sh.setFrozenRows(1);
  return sh;
}

/* ---------- main ---------- */

function refreshDashboard() {
  const set = settings_();
  const [y, mo] = set.month.split('-').map(Number);
  const employees = rows_(S.EMP).map(r => ({ id: String(r[0]), name: r[1], dept: r[2], shift: mins_(r[3]) ?? 540 }));
  const holidays = new Set(rows_(S.HOL).map(r => dkey_(r[0])));

  const punches = {}; // "E101|2026-11-03" -> {in, out}
  rows_(S.BIO).forEach(r => { punches[`${r[0]}|${dkey_(r[1])}`] = { in: mins_(r[2]), out: mins_(r[3]) }; });

  const onLeave = {}; // "E101|2026-11-03" -> type
  rows_(S.LEAVE).forEach(r => {
    for (let d = new Date(r[1]); d <= new Date(r[2]); d.setDate(d.getDate() + 1)) onLeave[`${r[0]}|${dkey_(d)}`] = r[3];
  });

  // Working days of the month
  const days = [];
  for (let d = new Date(y, mo - 1, 1); d.getMonth() === mo - 1; d.setDate(d.getDate() + 1)) {
    if (!set.weeklyOff.includes(d.getDay()) && !holidays.has(dkey_(d))) days.push(new Date(d));
  }

  const daily = [];
  const sum = {};
  employees.forEach(e => sum[e.id] = { e, present: 0, late: 0, half: 0, leave: 0, absent: 0, missing: 0, mismatch: 0 });

  for (const day of days) {
    const dk = dkey_(day);
    for (const e of employees) {
      const p = punches[`${e.id}|${dk}`];
      const lv = onLeave[`${e.id}|${dk}`];
      const s = sum[e.id];
      let status, hours = '';
      if (p && p.in !== null) {
        hours = p.out !== null ? Math.round((p.out - p.in) / 6) / 10 : '';
        if (lv) { status = `Punched while on ${lv}`; s.mismatch++; s.present++; }
        else if (p.out === null) { status = 'Missing out-punch'; s.missing++; s.present++; }
        else if (hours < set.halfDayHours) { status = 'Half-day'; s.half++; }
        else if (p.in > e.shift + set.grace) { status = 'Late'; s.late++; s.present++; }
        else { status = 'Present'; s.present++; }
      } else if (lv) { status = `Leave (${lv})`; s.leave++; }
      else { status = 'Absent – leave not applied'; s.absent++; }
      daily.push([day, e.id, e.name, e.dept, hhmm_(p ? p.in : null), hhmm_(p ? p.out : null), hours, status]);
    }
  }

  const dailySh = writeSheet_(S.DAILY, ['Date', 'Emp ID', 'Name', 'Department', 'In', 'Out', 'Hours', 'Status'], daily);
  if (daily.length) dailySh.getRange(2, 1, daily.length, 1).setNumberFormat('dd-MMM-yyyy (ddd)');

  // Attendance % = (present + 0.5 × half-days) ÷ (working days − approved leave)
  const summary = employees.map(e => {
    const s = sum[e.id];
    const base = days.length - s.leave;
    const pct = base > 0 ? (s.present + 0.5 * s.half) / base : 1;
    return [e.id, e.name, e.dept, days.length, s.present, s.late, s.half, s.leave, s.absent, s.missing, s.mismatch, pct];
  });
  const sumSh = writeSheet_(S.SUM, ['Emp ID', 'Name', 'Department', 'Working days', 'Present', 'Late',
    'Half-day', 'Leave', 'Absent (no leave)', 'Missing punch', 'Leave/punch mismatch', 'Attendance %'], summary);
  if (summary.length) sumSh.getRange(2, 12, summary.length, 1).setNumberFormat('0.0%');
  sumSh.autoResizeColumns(1, 12);

  buildDashboard_(set, employees, summary, days.length);
  SpreadsheetApp.getActive().toast(`Processed ${employees.length} staff × ${days.length} working days.`, 'Attendance', 6);
}

function buildDashboard_(set, employees, summary, workingDays) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(S.DASH) || ss.insertSheet(S.DASH, 0);
  sh.clear();
  sh.getCharts().forEach(c => sh.removeChart(c));

  const avg = summary.reduce((a, r) => a + r[11], 0) / (summary.length || 1);
  const late = summary.reduce((a, r) => a + r[5], 0);
  const issues = summary.reduce((a, r) => a + r[8] + r[9] + r[10] + r[6], 0);

  sh.getRange('A1').setValue(`Staff Attendance Dashboard – ${set.month}`).setFontSize(18).setFontWeight('bold').setFontColor('#1e2a5a');
  sh.getRange('A2').setValue(`${workingDays} working days · refreshed ${Utilities.formatDate(new Date(), tz_(), 'dd MMM yyyy HH:mm')}`).setFontColor('#666');

  const kpis = [['Total staff', employees.length, '0'], ['Avg attendance', avg, '0.0%'], ['Late arrivals', late, '0'], ['Issues to check', issues, '0']];
  kpis.forEach((k, i) => {
    sh.getRange(4, 1 + i * 2).setValue(k[0]).setFontColor('#6a7392');
    sh.getRange(5, 1 + i * 2).setValue(k[1]).setNumberFormat(k[2]).setFontSize(22).setFontWeight('bold').setFontColor('#3b5bdb');
  });

  // Department table (feeds the chart)
  const depts = {};
  summary.forEach(r => { (depts[r[2]] = depts[r[2]] || []).push(r[11]); });
  const deptRows = Object.keys(depts).sort().map(d => [d, depts[d].reduce((a, b) => a + b, 0) / depts[d].length]);
  sh.getRange(8, 1, 1, 2).setValues([['Department', 'Attendance %']]).setFontWeight('bold');
  sh.getRange(9, 1, deptRows.length, 2).setValues(deptRows);
  sh.getRange(9, 2, deptRows.length, 1).setNumberFormat('0.0%');

  const chart = sh.newChart().setChartType(Charts.ChartType.COLUMN)
    .addRange(sh.getRange(8, 1, deptRows.length + 1, 2))
    .setPosition(8, 4, 0, 0)
    .setOption('title', 'Attendance % by department')
    .setOption('legend', { position: 'none' })
    .setOption('colors', ['#3b5bdb'])
    .setOption('vAxis', { format: 'percent', viewWindow: { min: 0.6, max: 1 } })
    .setOption('width', 560).setOption('height', 300)
    .build();
  sh.insertChart(chart);

  // Needs attention
  const start = 10 + Math.max(deptRows.length, 14);
  const attn = [];
  summary.forEach(r => {
    if (r[8] >= 2) attn.push([r[1], r[2], `${r[8]} days absent without leave`]);
    if (r[5] >= 4) attn.push([r[1], r[2], `${r[5]} late arrivals`]);
    if (r[9] >= 1) attn.push([r[1], r[2], `${r[9]} missing out-punch`]);
    if (r[10] >= 1) attn.push([r[1], r[2], `Punched on ${r[10]} leave day(s)`]);
    if (r[6] >= 2) attn.push([r[1], r[2], `${r[6]} half-days`]);
  });
  sh.getRange(start, 1).setValue('Needs attention').setFontSize(14).setFontWeight('bold').setFontColor('#1e2a5a');
  sh.getRange(start + 1, 1, 1, 3).setValues([['Name', 'Department', 'Issue']]).setFontWeight('bold');
  if (attn.length) {
    sh.getRange(start + 2, 1, attn.length, 3).setValues(attn);
    sh.getRange(start + 2, 3, attn.length, 1).setFontColor('#e03131').setFontWeight('bold');
  } else {
    sh.getRange(start + 2, 1).setValue('Nothing to follow up 🎉');
  }
  sh.setColumnWidths(1, 8, 130);
  ss.setActiveSheet(sh);
}

/* ---------- demo data ---------- */

function setupDemo() {
  const ss = SpreadsheetApp.getActive();
  let seed = 42;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const put = (name, header, rows) => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    sh.clear();
    sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold');
    if (rows.length) sh.getRange(2, 1, rows.length, header.length).setValues(rows);
    return sh;
  };

  const names = ['Arun Kumar', 'Priya Raman', 'Karthik S', 'Meena Devi', 'Rahul Nair', 'Divya M', 'Suresh Babu',
    'Lakshmi P', 'Vijay Anand', 'Kavya R', 'Gokul T', 'Nithya S', 'R. Ganesh', 'S. Anitha', 'M. Farook',
    'K. Deepa', 'P. Saravanan', 'J. Mary', 'V. Hari', 'A. Selvi', 'B. Prakash', 'C. Revathi', 'D. Imran', 'E. Shalini'];
  const depts = ['Admin', 'Teaching', 'Transport', 'Finance', 'Hostel', 'IT'];
  const emps = names.map((n, i) => [`E${101 + i}`, n, depts[i % depts.length], '09:00']);
  put(S.EMP, ['Emp ID', 'Name', 'Department', 'Shift start'], emps).getRange('D:D').setNumberFormat('@');

  put(S.HOL, ['Date', 'Holiday'], [[new Date(2026, 10, 9), 'Diwali (sample)']]);
  put(S.SET, ['Setting', 'Value'], [
    ['Month (yyyy-MM)', '2026-11'], ['Late grace (minutes)', 10],
    ['Half-day if hours below', 4.5], ['Weekly off (0=Sun … 6=Sat)', '0'],
  ]).getRange('B2').setNumberFormat('@');

  const leave = [['E115', new Date(2026, 10, 17), new Date(2026, 10, 18), 'CL'],
                 ['E104', new Date(2026, 10, 24), new Date(2026, 10, 24), 'SL'],
                 ['E110', new Date(2026, 10, 12), new Date(2026, 10, 14), 'EL']];
  put(S.LEAVE, ['Emp ID', 'From', 'To', 'Type'], leave);

  const bio = [];
  const pad = n => String(n).padStart(2, '0');
  for (let d = new Date(2026, 10, 1); d.getMonth() === 10; d.setDate(d.getDate() + 1)) {
    if (d.getDay() === 0 || d.getDate() === 9) continue;
    emps.forEach(([id], i) => {
      if (id === 'E110' && d.getDate() >= 12 && d.getDate() <= 14) return; // on leave
      if (id === 'E115' && d.getDate() === 18) return;                      // on leave
      if (id === 'E113' && [5, 6, 19, 20].includes(d.getDate())) return;    // absent, no leave
      if (rand() < 0.008) return;                                          // occasional random absence
      let inM = 8 * 60 + 40 + Math.floor(rand() * 25);
      if ((id === 'E114' || id === 'E117') && rand() < 0.35) inM = 9 * 60 + 15 + Math.floor(rand() * 30);
      let outM = 17 * 60 + Math.floor(rand() * 40);
      if (id === 'E116' && [10, 21].includes(d.getDate())) outM = inM + 210; // half-day
      const missingOut = id === 'E118' && d.getDate() === 13;
      bio.push([id, new Date(d), `${pad(Math.floor(inM / 60))}:${pad(inM % 60)}`,
                missingOut ? '' : `${pad(Math.floor(outM / 60))}:${pad(outM % 60)}`]);
    });
  }
  // E104 punched on a leave day (mismatch)
  bio.push(['E104', new Date(2026, 10, 24), '09:02', '17:10']);
  put(S.BIO, ['Emp ID', 'Date', 'In', 'Out'], bio).getRange('C:D').setNumberFormat('@');

  refreshDashboard();
}
