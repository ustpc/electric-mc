// Electric MC Publication In-Flight (PIF) manuscript database: the Apps Script web app that E-MC writes to.
// Paste this into Extensions → Apps Script of the Google Sheet, set the
// TOKEN script property, and deploy as a web app (see README.md here).
//
// E-MC POSTs {token, key, columns, rows}. Each row is header → value; the
// row whose Journal and Manuscript ID match is updated, or a new row is
// added. Sparse updates preserve earlier values from the same revision.
// A revision change clears stale revision fields. User columns are preserved. Headers
// E-MC knows but the sheet lacks are added at the right end.

// Keep the protocol schema in sync with lib/sheetdb.ts. The script owns
// these names because callers do not own the spreadsheet or its other columns.
var KEY_HEADER = 'Manuscript ID';
var SHEET_KEY = 'Journal + Manuscript ID';
var MANAGED_HEADERS = [
  KEY_HEADER, 'Latest version ID', 'Revision count', 'Journal', 'Title', 'Manuscript type', 'Authors', 'Abstract', 'Keywords',
  'Status', 'Queue', 'Date first submitted', 'Date latest version submitted', 'Latest decision', 'Date of latest decision',
  'Date accepted', 'Handling AE', 'AEs by version', 'Co-chair', 'Reviewers', 'Word count', 'Words incl. references',
  'Pages', 'Last action', 'Last action date', 'Summary', 'Topics', 'Suggested section', 'First seen by E-MC',
  'Last seen by E-MC', 'Record modified', 'Updated by',
];
// AI columns stay empty until AI use on submissions is approved. "Word count"
// was reserved here too before 0.9.3; E-MC now sends it from its PDF counts.
var RESERVED_HEADERS = ['Summary', 'Topics', 'Suggested section'];
var SHEET_NAME = 'Manuscripts';
var VERSION_HEADER = 'Latest version ID';
// ISO time the sending browser's record last changed. An older row than the
// one in the Sheet (another editor's browser knew more, later) only fills
// empty cells, so it never overwrites newer data.
var MTIME_HEADER = 'Record modified';
var REVISION_COLUMNS = ['Title', 'Manuscript type', 'Authors', 'Abstract', 'Keywords', 'Status', 'Queue', 'Date latest version submitted', 'Handling AE', 'Co-chair', 'Reviewers'];

function doPost(e) {
  var lock;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (!token || body.token !== token) return reply({ ok: false, error: 'Wrong or missing token' });
    var rows = body.rows || [];
    // The sender's text color, so editors sharing the Sheet can tell who wrote
    // what. A sender without one resets the cells it writes to the default.
    var color = typeof body.color === 'string' && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : null;
    if ((body.key !== undefined && body.key !== KEY_HEADER && body.key !== SHEET_KEY) ||
        !Array.isArray(rows) || rows.some(function (row) {
          return !row || typeof row !== 'object' || Array.isArray(row) || typeof row[KEY_HEADER] !== 'string' || !row[KEY_HEADER] ||
            Object.keys(row).some(function (h) { return MANAGED_HEADERS.indexOf(h) < 0 || RESERVED_HEADERS.indexOf(h) >= 0 || typeof row[h] !== 'string'; });
        })) return reply({ ok: false, error: 'Unsupported manuscript key or row fields' });
    lock = LockService.getScriptLock();
    lock.waitLock(20000);
    var sheet = manuscriptsSheet();
    var headers = ensureHeaders(sheet, MANAGED_HEADERS);
    var keyCol = headers.indexOf(KEY_HEADER);
    var last = sheet.getLastRow();
    // Read the two key columns only. Keep legacy rows with blank journals separate.
    var journalCol = headers.indexOf('Journal');
    var index = new Map();
    function rowKey(journal, id) { return JSON.stringify([String(journal || ''), String(id)]); }
    if (last > 1) {
      var ids = sheet.getRange(2, keyCol + 1, last - 1, 1).getValues();
      var journals = sheet.getRange(2, journalCol + 1, last - 1, 1).getValues();
      ids.forEach(function (cell, i) {
        if (cell[0]) index.set(rowKey(journals[i][0], cell[0]), i + 2);
      });
    }
    var added = 0, updated = 0;
    rows.forEach(function (row) {
      var key = rowKey(row.Journal, row[KEY_HEADER]);
      var r = index.get(key);
      var fillOnly = false;
      if (!r) {
        r = sheet.getLastRow() + 1;
        if (r > sheet.getMaxRows()) sheet.insertRowsAfter(sheet.getMaxRows(), r - sheet.getMaxRows());
        index.set(key, r);
        added++;
      } else {
        var versionCol = headers.indexOf(VERSION_HEADER);
        var newRevision = false;
        if (versionCol >= 0 && row[VERSION_HEADER]) {
          var prior = String(sheet.getRange(r, versionCol + 1).getValue() || '');
          if (prior && prior !== row[VERSION_HEADER]) {
            if (revisionNumber(row[VERSION_HEADER]) < revisionNumber(prior)) return;
            newRevision = true;
            REVISION_COLUMNS.forEach(function (h) {
              var col = headers.indexOf(h);
              if (col >= 0) sheet.getRange(r, col + 1).clearContent();
            });
          }
        }
        // Same revision, older record: fill gaps only. (A newer revision always wins.)
        var mtimeCol = headers.indexOf(MTIME_HEADER);
        if (!newRevision && mtimeCol >= 0 && row[MTIME_HEADER]) {
          var priorTime = String(sheet.getRange(r, mtimeCol + 1).getValue() || '');
          fillOnly = !!priorTime && row[MTIME_HEADER] < priorTime;
        }
        updated++;
      }
      Object.keys(row).forEach(function (h) {
        var v = row[h];
        if (v === undefined || v === null || v === '') return;
        var cell = sheet.getRange(r, headers.indexOf(h) + 1);
        if (fillOnly && String(cell.getValue() || '') !== '') return;
        // Plain text, so MC dates and IDs are not reinterpreted by Sheets.
        cell.setNumberFormat('@').setValue(literal(v));
        cell.setFontColor(color);
      });
    });
    SpreadsheetApp.flush();
    return reply({ ok: true, key: SHEET_KEY, added: added, updated: updated, columns: MANAGED_HEADERS, sheetUrl: SpreadsheetApp.getActiveSpreadsheet().getUrl() });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}

function revisionNumber(id) {
  var match = /\.R(\d+)$/.exec(id);
  return match ? Number(match[1]) : 0;
}

function manuscriptsSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.getRange(1, 1).setValue(KEY_HEADER);
    sheet.setFrozenRows(1);
    sheet.setFrozenColumns(1);
  }
  return sheet;
}

/** Row 1's headers, with any of `wanted` that are missing added at the end. */
function ensureHeaders(sheet, wanted) {
  var width = Math.max(sheet.getLastColumn(), 1);
  var headers = sheet.getRange(1, 1, 1, width).getValues()[0].map(String);
  if (headers.length === 1 && headers[0] === '') headers = [];
  var missing = wanted.filter(function (h, i) { return headers.indexOf(h) < 0 && wanted.indexOf(h) === i; });
  if (missing.length) {
    // A new sheet has 26 columns; E-MC has more.
    var needed = headers.length + missing.length;
    if (needed > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), needed - sheet.getMaxColumns());
    sheet.getRange(1, headers.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    headers = headers.concat(missing);
  }
  return headers;
}

/** Text that would start a formula (=, +, -, @, tab) is kept as text: MC's pages are not trusted to write formulas. */
function literal(v) {
  var s = String(v);
  return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
