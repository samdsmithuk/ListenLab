// Runs the ListenLab checks with Node (GitLab does this on every commit: see .gitlab-ci.yml).
// From the project folder:  node tests/run.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const S = require(path.join(root, 'stats.js')), { runAll } = require('./tests.js');
const js = {};
for (const f of ['test.js', 'builder.js', 'analysis.js', 'stats.js', 'ios-audio.js', 'progress.js', 'apps-script/Code.gs', 'tests/tests.js']) js[f] = read(f);
// exact, case-sensitive file check (Windows and macOS ignore case, the website doesn't)
const exists = async (p) => { const dir = path.join(root, path.dirname(p)); try { return fs.readdirSync(dir).includes(path.basename(p)); } catch (e) { return false; } };
runAll({ S, gs: read('apps-script/Code.gs'), config: read('config.json'), js, exists }).then((res) => {
  let group = '', failed = 0;
  for (const r of res) {
    if (r.group !== group) { group = r.group; console.log(`\n${group}`); }
    console.log(`  ${r.ok ? 'ok  ' : 'FAIL'}  ${r.name}${r.ok ? '' : `\n        ${r.detail}`}`);
    if (!r.ok) failed++;
  }
  console.log(`\n${res.length - failed} of ${res.length} checks passed.`);
  process.exit(failed ? 1 : 0);
});
