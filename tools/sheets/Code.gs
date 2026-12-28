// Electric MC PIF script, version 0.9.19
// (The deployed version is shown by Electric MC → Set up and status, on the
// page the PIF tab's Authorize button opens, and in the PIF tab after Test.
// After pasting a new version: Deploy → Manage deployments → pencil →
// Version: New version → Deploy, or the web app keeps running the old code.)
//
// Electric MC Publication In-Flight (PIF) manuscript database: the Apps Script web app that E-MC writes to.
// Paste this into Extensions → Apps Script of the Google Sheet and save.
// Reload the Sheet: an "Electric MC" menu appears. Its "Set up and status"
// sidebar walks through deploying the web app to execute as the user
// accessing it (see README.md here). A TOKEN script property is optional.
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
  KEY_HEADER, 'Latest version ID', 'Revision count', 'Journal', 'Title', 'Manuscript type', 'Authors', 'Author e-mail', 'Abstract', 'Keywords',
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
// Keep in step with the first line of this file. It changes only when this
// script changes, so an extension update doesn't always mean redeploying.
var SCRIPT_VERSION = '0.9.19';
// Cells whose values E-MC knows only from a manuscript list (type, authors,
// date submitted) are written in E-MC brown; the manuscript's own page later
// writes them in the sender's color.
var LIST_COLOR = '#b45309';
// Columns that always hold one line. A value with a line break there is a
// parse error (for example a queue list's whole Status cell): it is never
// written, and one already in the Sheet is cleared when the row is updated.
var ONE_LINE_HEADERS = ['Latest version ID', 'Journal', 'Manuscript type', 'Status', 'Queue', 'Latest decision', 'Handling AE', 'Co-chair'];
// ISO time the sending browser's record last changed. An older row than the
// one in the Sheet (another editor's browser knew more, later) only fills
// empty cells, so it never overwrites newer data.
var MTIME_HEADER = 'Record modified';
var REVISION_COLUMNS = ['Title', 'Manuscript type', 'Authors', 'Author e-mail', 'Abstract', 'Keywords', 'Status', 'Queue', 'Date latest version submitted', 'Handling AE', 'Co-chair', 'Reviewers'];

function doPost(e) {
  var lock;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    // Deployed to execute as the user accessing the web app (the default since
    // E-MC 0.9.10), Google identifies each editor, and their edit access to
    // the Sheet decides whether they can write. A TOKEN script property, if
    // set, is required as well. With no token and no identified user (an
    // "Execute as: Me" deployment), nothing is written.
    var token = PropertiesService.getScriptProperties().getProperty('TOKEN');
    if (token && body.token !== token) return reply({ ok: false, error: 'Wrong or missing token' });
    if (!token && !activeUser()) return reply({ ok: false, error: 'Deploy as "Execute as: User accessing the web app", or set a TOKEN' });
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
    var listOnly = Array.isArray(body.listOnly) ? body.listOnly : [];
    rows.forEach(function (row, i) {
      var fromList = Array.isArray(listOnly[i]) ? listOnly[i] : [];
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
        if (ONE_LINE_HEADERS.indexOf(h) >= 0 && /[\r\n]/.test(v)) return;
        var cell = sheet.getRange(r, headers.indexOf(h) + 1);
        if (fillOnly && String(cell.getValue() || '') !== '') return;
        // Plain text, so MC dates and IDs are not reinterpreted by Sheets.
        cell.setNumberFormat('@').setValue(literal(v));
        cell.setFontColor(fromList.indexOf(h) >= 0 ? LIST_COLOR : color);
      });
      ONE_LINE_HEADERS.forEach(function (h) {
        var col = headers.indexOf(h);
        if (col < 0) return;
        var cell = sheet.getRange(r, col + 1);
        if (/[\r\n]/.test(String(cell.getValue() || ''))) cell.clearContent();
      });
    });
    SpreadsheetApp.flush();
    // Counts and time only, for the Electric MC sidebar: never row contents.
    PropertiesService.getScriptProperties().setProperty('LAST_WRITE', JSON.stringify({ at: new Date().toISOString(), added: added, updated: updated }));
    return reply({ ok: true, key: SHEET_KEY, scriptVersion: SCRIPT_VERSION, added: added, updated: updated, columns: MANAGED_HEADERS, sheetUrl: SpreadsheetApp.getActiveSpreadsheet().getUrl() });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  } finally {
    if (lock && lock.hasLock()) lock.releaseLock();
  }
}

/** The editor running this request, when Google tells us (execute as the user accessing the web app). */
function activeUser() {
  try { return Session.getActiveUser().getEmail() || ''; } catch (err) { return ''; }
}

/**
 * Opening the web app's address in a tab (the PIF tab's Authorize button):
 * Google first asks the editor to approve the script, then this page
 * confirms. It shows only the Sheet's name and the editor's own address.
 */
function doGet() {
  var user = activeUser();
  var name = SpreadsheetApp.getActiveSpreadsheet().getName();
  var text = user
    ? 'Electric MC can now write to "' + name + '" as ' + user + '. You can close this tab.'
    : 'This web app is not deployed to run as the user accessing it, so Electric MC needs the token.';
  text += ' (Electric MC PIF script ' + SCRIPT_VERSION + ')';
  return HtmlService.createHtmlOutput('<p style="font:15px Arial,sans-serif;margin:24px">' + escapeHtml(text) + '</p>').setTitle('Electric MC');
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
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

/**
 * Every reply says which account Google identified (empty when none), so the
 * PIF tab can show an editor which of their Google accounts the call used.
 * It is the caller's own address, never anyone else's.
 */
function reply(o) {
  o.user = activeUser();
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

// ---- The Electric MC menu and sidebar (in the Sheet; nothing here is sent anywhere) ----

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Electric MC')
    .addItem('Set up and status', 'showSetup')
    .addToUi();
}

function showSetup() {
  var html = HtmlService.createHtmlOutput(SETUP_HTML).setTitle('Electric MC');
  SpreadsheetApp.getUi().showSidebar(html);
}

/** What the sidebar shows. The token itself only on request (revealToken). */
function setupStatus() {
  var props = PropertiesService.getScriptProperties();
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEET_NAME);
  var url = null;
  try { url = ScriptApp.getService().getUrl(); } catch (err) { url = null; }
  return {
    hasToken: !!props.getProperty('TOKEN'),
    webAppUrl: url,
    rows: sheet ? Math.max(sheet.getLastRow() - 1, 0) : 0,
    lastWrite: props.getProperty('LAST_WRITE'),
    version: SCRIPT_VERSION,
  };
}

function revealToken() {
  return PropertiesService.getScriptProperties().getProperty('TOKEN') || '';
}

/** A new random token. Every browser using the old one stops being able to write until it gets the new one. */
function newToken() {
  var token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('TOKEN', token);
  return token;
}

var SETUP_HTML = [
  '<!DOCTYPE html><html><head><base target="_top"><style>',
  'body{font:13px/1.45 Arial,sans-serif;margin:12px;color:#202124}h2{font-size:15px;margin:0 0 8px}',
  'ol{padding-left:18px}li{margin-bottom:8px}code,.box{font:12px monospace;background:#f1f3f4;padding:2px 4px;word-break:break-all}',
  '.box{display:block;padding:6px;margin:4px 0}.ok{color:#188038}.no{color:#d93025}button{margin:4px 4px 0 0}.muted{color:#5f6368}',
  '</style></head><body>',
  '<h2>Electric MC: Publication In-Flight</h2>',
  '<p class="muted">Script version in this editor: <span id="ver"></span>. The web app runs the version you last deployed: after pasting new code, choose Deploy → Manage deployments → pencil → Version: New version → Deploy.</p>',
  '<p class="muted">This Sheet holds confidential peer-review material. Share it only through the Google Group your EIC approved.</p>',
  '<ol>',
  '<li><b>Deploy the web app</b> (once): in Extensions → Apps Script choose Deploy → New deployment → Web app. Execute as: <b>User accessing the web app</b>. Who has access: <b>Anyone with a Google account</b>. Each editor then writes as themselves, and only people with edit access to this Sheet (through its Google Group) can write. The web app never returns Sheet contents.<br>Web app URL: <span id="url"></span></li>',
  '<li><b>In each editor\'s Electric MC</b> (side panel → PIF tab): paste the web app URL, press Save, Allow Google Apps Script, then <b>Authorize</b> (approve Google\'s screen once), then Test.</li>',
  '<li><b>Token</b> (optional extra lock): <span id="tok"></span><br><button id="mk">Make a new token</button><button id="show">Show token</button><span id="tokv" class="box" hidden></span><br><span class="muted">With a token set, every editor must also paste it in the PIF tab.</span></li>',
  '</ol>',
  '<p>Rows in Manuscripts: <span id="rows"></span><br>Last write: <span id="last"></span></p>',
  '<button id="refresh">Refresh</button>',
  '<script>',
  'function $(id){return document.getElementById(id);}',
  'function show(s){',
  '  $("tok").textContent=s.hasToken?"set: editors need it":"none";$("tok").className=s.hasToken?"ok":"muted";',
  '  $("url").textContent=s.webAppUrl||"not deployed yet";$("url").className=s.webAppUrl?"box":"no";',
  '  $("rows").textContent=String(s.rows);$("ver").textContent=s.version;',
  '  var w=s.lastWrite?JSON.parse(s.lastWrite):null;',
  '  $("last").textContent=w?(w.at+" ("+w.added+" added, "+w.updated+" updated)"):"none yet";',
  '}',
  'function load(){google.script.run.withSuccessHandler(show).setupStatus();}',
  '$("refresh").addEventListener("click",load);',
  '$("show").addEventListener("click",function(){google.script.run.withSuccessHandler(function(t){$("tokv").hidden=false;$("tokv").textContent=t||"(none)";}).revealToken();});',
  '$("mk").addEventListener("click",function(){',
  '  if(!confirm("Set a new token? Every editor will need it before their browser can write again."))return;',
  '  google.script.run.withSuccessHandler(function(t){$("tokv").hidden=false;$("tokv").textContent=t;load();}).newToken();',
  '});',
  'load();',
  '</script></body></html>',
].join('\n');
