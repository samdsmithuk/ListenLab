/** @OnlyCurrentDoc  (this limits the script to the Sheet it is attached to: it can't see any of your other files) */

// =====================================================================================
//   YOUR SETTINGS: the only two lines you might change
// =====================================================================================
//
//   1. A password for reading your results on the ListenLab analysis page.
//      Put it between the quotes, e.g.   var READ_KEY = 'tR7qW2mKx9';
//      Leave it as '' to switch reading off. Never put it in the Test builder: that is public.
var READ_KEY = '';
//
//   2. Optional: your Test ID (step 2 of the Test builder), so this Sheet only accepts results
//      from that test, e.g.   var TEST_ID = 'my-listening-test';
var TEST_ID = '';
//
//   After changing either line: click Save, then Deploy -> Manage deployments -> the pencil (Edit)
//   -> Version: New version -> Deploy. (Saving on its own is not enough.)
// =====================================================================================


/*
 * ListenLab: listening test results -> Google Sheet.
 *
 * Paste this into Extensions -> Apps Script of a new Google Sheet, then
 * Deploy -> New deployment -> Web app (Execute as: Me, Who has access: Anyone).
 * Put the web-app URL into the Test builder under "Results".
 *
 * The test sends two kinds of data:
 *   rows    -> the "Results" tab: one row per rating or answer
 *   session -> the "Participants" tab: one row per participant (updated as they go)
 * New columns are added automatically, so you never have to set up headers.
 * The analysis page can read the results back, but only with the password in READ_KEY.
 */

var RESULTS = 'Results';
var PARTICIPANTS = 'Participants';

// Safety limits. Anyone can find the web-app URL in a public test, so the script only accepts
// data that looks like listening-test results, and never more than this in one request.
var MAX_ROWS = 2000, MAX_COLUMNS = 150, MAX_TEXT = 5000;

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (data.kind === 'ping') return json({ ok: true, sheet: ss.getName(), testId: TEST_ID || null, canRead: !!READ_KEY });
    if (data.kind === 'read') return readAll(ss, data.key);
    if (data.kind === 'assign') {   // how many participants so far: used to balance test groups and part orders
      var sh = ss.getSheetByName(PARTICIPANTS);
      return json({ ok: true, n: sh ? Math.max(0, sh.getLastRow() - 1) : 0 });
    }
    var rows = check(data);
    lock.waitLock(30000);   // several participants may finish at the same moment
    if (rows.length) appendRows(tab(ss, RESULTS), rows);
    if (data.session) upsert(tab(ss, PARTICIPANTS), clean(data.session), 'session_id');
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (e) { }
  }
}

/** Send both tabs back to the analysis page, if the password matches. */
function readAll(ss, key) {
  if (!READ_KEY) return json({ ok: false, error: 'Reading is switched off: this Sheet has no password yet', code: 'no_key' });
  if (String(key || '') !== READ_KEY) { Utilities.sleep(1500); return json({ ok: false, error: 'Wrong password', code: 'wrong_key' }); }
  return json({ ok: true, sheet: ss.getName(), results: readTab(ss.getSheetByName(RESULTS)), participants: readTab(ss.getSheetByName(PARTICIPANTS)) });
}

function readTab(sh) {
  if (!sh || sh.getLastRow() < 2) return [];
  var v = sh.getDataRange().getValues(), head = v.shift().map(String);
  return v.map(function (r) {
    var o = {};
    head.forEach(function (h, j) { if (h && r[j] !== '') o[h] = r[j] instanceof Date ? r[j].toISOString() : r[j]; });
    return o;
  });
}

/** Reject anything that isn't results from this kind of test. Returns the cleaned rows. */
function check(data) {
  if (!data || (data.kind !== 'rows' && data.kind !== 'session')) throw new Error('Unknown request');
  var s = data.session;
  if (!s || typeof s !== 'object' || !/^[a-z0-9]{3,32}$/.test(String(s.session_id || ''))) throw new Error('Missing or invalid session');
  if (TEST_ID && s.test_id !== TEST_ID) throw new Error('This Sheet only accepts results from the test "' + TEST_ID + '"');
  var rows = data.rows || [];
  if (!Array.isArray(rows)) throw new Error('Rows must be a list');
  if (rows.length > MAX_ROWS) throw new Error('Too many rows in one request');
  return rows.map(function (r) {
    if (!r || typeof r !== 'object' || r.session_id !== s.session_id || r.test_id !== s.test_id || !r.block_type) throw new Error('Invalid row');
    return clean(r);
  });
}

/** Keep only sensible column names and cut very long values. */
function clean(o) {
  var keys = Object.keys(o);
  if (keys.length > MAX_COLUMNS) throw new Error('Too many columns');
  var out = {};
  keys.forEach(function (k) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(k)) throw new Error('Invalid column name');
    var v = o[k];
    if (typeof v === 'string' && v.length > MAX_TEXT) v = v.slice(0, MAX_TEXT);
    out[k] = v;
  });
  return out;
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
