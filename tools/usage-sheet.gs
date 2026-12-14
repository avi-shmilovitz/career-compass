/**
 * Usage log for "המצפן של אבא" – Google Apps Script bound to a Google Sheet.
 * One row per user (identified by an anonymous browser id). The row is updated as the user progresses:
 *   start    → start time
 *   finish   → end time, duration and the top-3 recommendations
 *   check    → professions the user checked after getting the report (appended)
 *   feedback → rating, feedback and feature requests (appended)
 *
 * Setup (one time):
 *  1. Create a new Google Sheet (sheets.new).
 *  2. Extensions → Apps Script. Replace the editor content with this file and click Save.
 *  3. Deploy → New deployment → type "Web app".
 *       Execute as: Me      Who has access: Anyone
 *     Authorize when asked, then copy the Web app URL (ends with /exec).
 *  4. Put that URL in src/js/config.js (usageEndpoint) and rebuild.
 *
 * Updating an existing deployment (keeps the same URL):
 *   Deploy → Manage deployments → ✏️ Edit → Version: "New version" → Deploy.
 */
const SHEET_NAME = 'משתמשים';
const HEADERS = ['מזהה משתמש', 'גרסה', 'שם', 'טווח גילאים', 'מצב', 'זמן התחלה', 'זמן סיום', 'משך (דקות)',
  'המלצה 1', 'המלצה 2', 'המלצה 3', 'מקצועות שנבדקו', 'דירוג', 'משוב', "בקשות לפיצ'רים", 'עדכון אחרון'];
const COL = {};
HEADERS.forEach(function (h, i) { COL[h] = i; });

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const sid = clean(d.sid, 40);
    if (!sid) return ContentService.createTextOutput('missing sid');
    const sh = getSheet();
    const now = new Date();

    let rowIdx = 0;
    if (sh.getLastRow() > 1) {
      const hit = sh.getRange(2, 1, sh.getLastRow() - 1, 1).createTextFinder(sid).matchEntireCell(true).findNext();
      if (hit) rowIdx = hit.getRow();
    }
    const row = rowIdx ? sh.getRange(rowIdx, 1, 1, HEADERS.length).getValues()[0] : HEADERS.map(function () { return ''; });

    row[COL['מזהה משתמש']] = sid;
    if (d.version) row[COL['גרסה']] = clean(d.version, 20);
    if (d.name) row[COL['שם']] = clean(d.name, 40);
    if (d.age) row[COL['טווח גילאים']] = clean(d.age);
    if (d.status) row[COL['מצב']] = clean(d.status);
    if (!row[COL['זמן התחלה']]) row[COL['זמן התחלה']] = now;

    switch (d.event) {
      case 'finish': {
        row[COL['זמן סיום']] = now;
        const start = row[COL['זמן התחלה']] instanceof Date ? row[COL['זמן התחלה']] : new Date(row[COL['זמן התחלה']]);
        if (!isNaN(start)) row[COL['משך (דקות)']] = Math.max(0, Math.round((now - start) / 60000));
        const top = Array.isArray(d.top) ? d.top : [];
        row[COL['המלצה 1']] = clean(top[0]);
        row[COL['המלצה 2']] = clean(top[1]);
        row[COL['המלצה 3']] = clean(top[2]);
        break;
      }
      case 'check':
        row[COL['מקצועות שנבדקו']] = appendText(row[COL['מקצועות שנבדקו']], clean(d.profession, 80));
        break;
      case 'feedback':
        if (d.rating) row[COL['דירוג']] = clean(d.rating, 2);
        row[COL['משוב']] = appendText(row[COL['משוב']], clean(d.feedback, 1000));
        row[COL["בקשות לפיצ'רים"]] = appendText(row[COL["בקשות לפיצ'רים"]], clean(d.features, 1000));
        break;
      default:
        break;
    }
    row[COL['עדכון אחרון']] = now;

    if (rowIdx) sh.getRange(rowIdx, 1, 1, HEADERS.length).setValues([row]);
    else sh.appendRow(row);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return ContentService.createTextOutput('usage log is running');
}

function getSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME, 0);
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.setFrozenRows(1);
    sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
    sh.setRightToLeft(true);
    sh.getRange('F:G').setNumberFormat('dd/MM/yyyy HH:mm');
    sh.getRange('P:P').setNumberFormat('dd/MM/yyyy HH:mm');
  }
  return sh;
}

function appendText(prev, add) {
  if (!add) return prev || '';
  return prev ? prev + '; ' + add : add;
}

// Values come from the public internet: cap length and neutralise spreadsheet formulas.
function clean(v, max) {
  let s = v == null ? '' : String(v).slice(0, max || 120);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}