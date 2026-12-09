/**
 * Usage log for "המצפן של אבא" – Google Apps Script bound to a Google Sheet.
 *
 * Setup (one time):
 *  1. Create a new Google Sheet (sheets.new).
 *  2. Extensions → Apps Script. Replace the editor content with this file and click Save.
 *  3. Deploy → New deployment → type "Web app".
 *       Execute as: Me      Who has access: Anyone
 *     Authorize when asked, then copy the Web app URL (ends with /exec).
 *  4. Put that URL in src/js/config.js (usageEndpoint) and rebuild.
 */
const SHEET_NAME = 'שימושים';
const HEADERS = ['תאריך ושעה', 'אירוע', 'שם', 'טווח גילאים', 'מצב', 'המלצה 1', 'המלצה 2', 'המלצה 3', 'מזהה משתמש'];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const d = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEADERS);
      sh.setFrozenRows(1);
      sh.getRange(1, 1, 1, HEADERS.length).setFontWeight('bold');
      sh.setRightToLeft(true);
    }
    const top = Array.isArray(d.top) ? d.top : [];
    sh.appendRow([
      new Date(),
      clean(d.event), clean(d.name), clean(d.age), clean(d.status),
      clean(top[0]), clean(top[1]), clean(top[2]),
      clean(d.sid),
    ]);
    return ContentService.createTextOutput('ok');
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return ContentService.createTextOutput('usage log is running');
}

// Values come from the public internet: cap length and neutralise spreadsheet formulas.
function clean(v) {
  let s = v == null ? '' : String(v).slice(0, 120);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}
