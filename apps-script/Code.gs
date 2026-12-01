/** @OnlyCurrentDoc  (this limits the script to the Sheet it is attached to: it can't see any of your other files) */

// =====================================================================================
//   YOUR SETTINGS
// =====================================================================================
//
//   The easy way: you don't need to edit anything here. Back in your Sheet, use the
//   ListenLab menu (next to Help) -> "Set the analysis password". Settings made there
//   work straight away, with no new deployment.
//
//   The old way still works too:
//   1. A password for reading your results on the ListenLab analysis page.
//      Put it between the quotes, e.g.   var READ_KEY = 'tR7qW2mKx9';
var READ_KEY = '';
//   2. Optional: your Test ID, so this Sheet only accepts results from that test.
var TEST_ID = '';
//   After changing either line: Save, then Deploy -> Manage deployments -> Edit -> New version -> Deploy.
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

/** Settings made from the ListenLab menu are kept in the script's properties; the lines above are the fallback. */
function prop(k) { try { return PropertiesService.getScriptProperties().getProperty(k) || ''; } catch (e) { return ''; } }
function readKey() { return prop('READ_KEY') || READ_KEY; }
function testId() { return prop('TEST_ID') || TEST_ID; }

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
    if (data.kind === 'ping') return json({ ok: true, sheet: ss.getName(), testId: testId() || null, canRead: !!readKey(), menu: true });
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
  if (!readKey()) return json({ ok: false, error: 'Reading is switched off: this Sheet has no password yet', code: 'no_key' });
  if (String(key || '') !== readKey()) { Utilities.sleep(1500); return json({ ok: false, error: 'Wrong password', code: 'wrong_key' }); }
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
  var only = testId();
  if (only && s.test_id !== only) throw new Error('This Sheet only accepts results from the test "' + only + '"');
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


// =====================================================================================
//   The ListenLab menu in your Sheet: settings without editing code
// =====================================================================================

function onOpen() {
  SpreadsheetApp.getUi().createMenu('ListenLab')
    .addItem('Set the analysis password', 'menuPassword')
    .addItem('Only accept one test (optional)', 'menuTestId')
    .addSeparator()
    .addItem('How to connect this Sheet', 'menuHelp')
    .addToUi();
}

function menuPassword() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Analysis password',
    'Type a password for reading your results on the ListenLab analysis page (letters and numbers only, 8 or more).\n' +
    'Leave it empty and press OK to have one made for you.\n\nIt works straight away: no new deployment is needed.',
    ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var k = r.getResponseText().trim();
  if (!k) { var c = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; for (var i = 0; i < 12; i++) k += c.charAt(Math.floor(Math.random() * c.length)); }
  if (!/^[A-Za-z0-9]{8,64}$/.test(k)) { ui.alert('Please use 8 or more letters and numbers only.'); return; }
  PropertiesService.getScriptProperties().setProperty('READ_KEY', k);
  ui.alert('Password set', 'Your password is:\n\n' + k + '\n\nKeep it somewhere safe. Type it into the Password box on the ListenLab analysis page.', ui.ButtonSet.OK);
}

function menuTestId() {
  var ui = SpreadsheetApp.getUi();
  var r = ui.prompt('Only accept one test',
    'Optional. Type your Test ID (step 2 of the Test builder) so this Sheet only accepts results from that test.\n' +
    'Leave it empty to accept any test. Now: ' + (testId() || 'any test'), ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  var id = r.getResponseText().trim().toLowerCase();
  if (id && !/^[a-z0-9_-]{1,64}$/.test(id)) { ui.alert('A Test ID has only letters, numbers, - and _.'); return; }
  if (id) PropertiesService.getScriptProperties().setProperty('TEST_ID', id); else PropertiesService.getScriptProperties().deleteProperty('TEST_ID');
  ui.alert(id ? 'This Sheet now only accepts results from "' + id + '".' : 'This Sheet now accepts results from any test.');
}

function menuHelp() {
  SpreadsheetApp.getUi().alert('Connect this Sheet to your test',
    '1. Click Extensions -> Apps Script.\n' +
    '2. Click Deploy -> New deployment.\n' +
    '3. Click the gear next to "Select type" and choose Web app.\n' +
    '4. Set "Who has access" to Anyone, and click Deploy.\n' +
    '5. Click Authorise access, choose your account, then Advanced -> Go to ListenLab results (unsafe) -> Allow. (This is your own script.)\n' +
    '6. Copy the Web app URL (it ends in /exec) and paste it into the Test builder, step 5.',
    SpreadsheetApp.getUi().ButtonSet.OK);
}
