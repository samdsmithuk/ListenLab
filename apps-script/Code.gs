/**
 * Listening test results → Google Sheet.
 *
 * Paste this into Extensions → Apps Script of a new Google Sheet, then
 * Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).
 * Put the web-app URL into the Test builder under "Results".
 *
 * The test sends two kinds of data:
 *   rows    → the "Results" tab: one row per rating or answer
 *   session → the "Participants" tab: one row per participant (updated as they go)
 * New columns are added automatically, so you never have to set up headers.
 */

var RESULTS = 'Results';
var PARTICIPANTS = 'Participants';
var MAX_ROWS = 5000;   // per request: a safety limit

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(30000);   // several participants may finish at the same moment
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (data.kind === 'ping') return json({ ok: true, sheet: ss.getName() });
    if (data.rows && data.rows.length) {
      if (data.rows.length > MAX_ROWS) throw new Error('Too many rows in one request');
      appendRows(tab(ss, RESULTS), data.rows);
    }
    if (data.session && data.session.session_id) upsert(tab(ss, PARTICIPANTS), data.session, 'session_id');
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String(err) });
  } finally {
    try { lock.releaseLock(); } catch (e) { }
  }
}

/** Opening the web-app URL in a browser shows this: a quick way to check the deployment works. */
function doGet() {
  return json({ ok: true, message: 'The listening test results endpoint is working. Paste this URL into the Test builder.' });
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function tab(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

/** Make sure the header row has every key; returns the header array. */
function headers(sh, keys) {
  var lastCol = sh.getLastColumn();
  var head = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  var missing = keys.filter(function (k) { return head.indexOf(k) < 0; });
  if (missing.length) {
    sh.getRange(1, head.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    head = head.concat(missing);
    sh.setFrozenRows(1);
  }
  return head;
}

/** Cell values: no formulas (a value starting with = + - @ is stored as text), objects as JSON. */
function cell(v) {
  if (v === undefined || v === null) return '';
  if (typeof v === 'object') v = JSON.stringify(v);
  if (typeof v === 'string' && /^[=+\-@]/.test(v) && isNaN(Number(v))) return "'" + v;
  return v;
}

function appendRows(sh, rows) {
  var keys = [];
  rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); }); });
  var head = headers(sh, keys);
  var values = rows.map(function (r) { return head.map(function (h) { return cell(r[h]); }); });
  sh.getRange(sh.getLastRow() + 1, 1, values.length, head.length).setValues(values);
}

/** Insert or update the row whose `key` column matches obj[key]. */
function upsert(sh, obj, key) {
  var head = headers(sh, Object.keys(obj));
  var col = head.indexOf(key) + 1, n = sh.getLastRow(), row = -1;
  if (n > 1) {
    var ids = sh.getRange(2, col, n - 1, 1).getValues().map(function (r) { return String(r[0]); });
    var i = ids.indexOf(String(obj[key]));
    if (i >= 0) row = i + 2;
  }
  var old = row > 0 ? sh.getRange(row, 1, 1, head.length).getValues()[0] : [];
  var values = [head.map(function (h, j) { return obj[h] !== undefined ? cell(obj[h]) : (old[j] !== undefined ? old[j] : ''); })];
  sh.getRange(row > 0 ? row : n + 1, 1, 1, head.length).setValues(values);
}
