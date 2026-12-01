/* ListenLab progress page: a live view of how a test is going, read from the results Sheet. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = (msg) => { const el = $('#sr-live'); el.textContent = ''; setTimeout(() => { el.textContent = msg; }, 60); };
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { } },
  };
  const KEY = 'listenlab-analysis-sheet';   // shared with the analysis page, so one "Remember" covers both
  const num = (v) => (v === '' || v == null ? NaN : +v);
  const med = (a) => { const s = a.filter((x) => !isNaN(x)).sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
  const mins = (m) => (isNaN(m) ? '–' : m < 1 ? '< 1 min' : `${Math.round(m)} min`);
  const ago = (d) => { const s = (Date.now() - d) / 1000; return s < 90 ? 'just now' : s < 5400 ? `${Math.round(s / 60)} minutes ago` : s < 129600 ? `${Math.round(s / 3600)} hours ago` : `${Math.round(s / 86400)} days ago`; };

  (async () => {
    const saved = store.get(KEY);
    if (saved) { $('#p-url').value = saved.url || ''; $('#p-key').value = saved.key || ''; $('#p-remember').checked = true; }
    if (!$('#p-url').value) try {
      const c = await (await fetch('config.json', { cache: 'no-store' })).json();
      if (c.results && c.results.endpoint) { $('#p-url').value = c.results.endpoint; $('#p-url-note').textContent = "(found in this test's settings)"; }
    } catch (e) { }
    if (saved && saved.url && saved.key) load(true);
  })();

  let timer = 0;
  $('#p-auto').addEventListener('change', () => { clearInterval(timer); if ($('#p-auto').checked) timer = setInterval(() => load(true), 60000); });
  $('#p-go').addEventListener('click', () => load(false));

  async function load(quiet) {
    const url = $('#p-url').value.trim(), key = $('#p-key').value.trim(), st = $('#p-state');
    if (!url || !key) { st.innerHTML = '<span class="bad">Enter the web-app URL and your password.</span>'; return; }
    if (!quiet) st.textContent = 'Reading your Sheet… (this can take up to 30 seconds)';
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 30000);
    try {
      const j = await (await fetch(url, { method: 'POST', body: JSON.stringify({ kind: 'read', key }), signal: ctl.signal })).json();
      if (!j.ok) {
        st.innerHTML = j.code === 'no_key' ? '<span class="bad">Your Sheet doesn\'t have a password yet.</span> In your Sheet, click the <b>ListenLab</b> menu &rarr; <b>Set the analysis password</b>.'
          : j.code === 'wrong_key' ? '<span class="bad">That password doesn\'t match your Sheet\'s.</span> Check it with the <b>ListenLab</b> menu in your Sheet.'
          : `<span class="bad">${esc(j.error)}</span>`;
        return;
      }
      if ($('#p-remember').checked) store.set(KEY, { url, key }); else store.del(KEY);
      st.innerHTML = `<span class="ok-txt">&#10003; Updated at ${new Date().toLocaleTimeString()}.</span>`;
      render(j.participants || [], j.sheet);
      if (!quiet) say('Progress loaded. The numbers are below.');
    } catch (e) {
      st.innerHTML = `<span class="bad">${e.name === 'AbortError' ? 'No answer from the Sheet after 30 seconds.' : 'No answer from the Sheet.'}</span> Check the URL ends in <code>/exec</code> and "Who has access" is <b>Anyone</b>. An ad blocker or a work network may block Google scripts.`;
    } finally { clearTimeout(tm); }
  }
  $('#p-remember').addEventListener('change', () => { if (!$('#p-remember').checked) store.del(KEY); });

  function render(parts, sheet) {
    const P = parts.filter((p) => num(p.preview) !== 1 && p.started);
    if (!P.length) { $('#p-out').innerHTML = '<div class="card"><h2>Nobody yet</h2><p>No participants have started the test. Try it yourself from the test\'s link (not the builder preview) to check results arrive.</p></div>'; return; }
    const t = (v) => { const d = new Date(v); return isNaN(d) ? null : d; };
    const done = P.filter((p) => num(p.completed) === 1), screened = P.filter((p) => num(p.screened_out) === 1 || (p.finished && num(p.completed) !== 1));
    const going = P.filter((p) => !p.finished), now = Date.now();
    const active = going.filter((p) => { const s = t(p.started); return s && now - s < 2 * 3600e3; }), stopped = going.filter((p) => !active.includes(p));
    const times = done.map((p) => { const a = t(p.started), b = t(p.finished); return a && b ? (b - a) / 60000 : NaN; });
    const last = P.map((p) => t(p.finished) || t(p.started)).filter(Boolean).sort((a, b) => b - a)[0];
    const tile = (n, label, note = '') => `<div class="tile"><div class="tile-n">${n}</div><div class="tile-l">${label}</div>${note ? `<div class="tile-note muted small">${note}</div>` : ''}</div>`;
    let h = `<div class="card"><h2>So far${sheet ? ` <span class="muted small">in "${esc(sheet)}"</span>` : ''}</h2><div class="tiles">` +
      tile(P.length, 'started') + tile(done.length, 'finished', P.length ? `${Math.round(100 * done.length / P.length)}% of those who started` : '') +
      tile(active.length, 'taking it now', 'started in the last 2 hours') + tile(stopped.length + screened.length, 'stopped early', screened.length ? `${screened.length} stopped by the headphone check` : '') +
      tile(mins(med(times)), 'typical time', 'median, for those who finished') + `</div>` +
      `<p class="small">Last activity ${last ? ago(last) : '–'}.</p></div>`;

    // where people stopped
    if (stopped.length) {
      const at = {};
      stopped.forEach((p) => {
        const total = String(p.part_order || '').split(' > ').filter(Boolean).length, k = num(p.blocks_done) || 0;
        const where = String(p.headphone_pass) === '0' ? 'at the headphone check' : !k ? 'before the first part' : total && k >= total ? 'at the questions after the test' : `after part ${k}${total ? ` of ${total}` : ''}`;
        at[where] = (at[where] || 0) + 1;
      });
      h += `<div class="card"><h2>Where people stopped</h2><table class="small"><caption class="sr-only">Where people stopped</caption><thead><tr><th scope="col">Where</th><th scope="col">People</th></tr></thead><tbody>` +
        Object.keys(at).sort((a, b) => at[b] - at[a]).map((k) => `<tr><td>${esc(k)}</td><td>${at[k]}</td></tr>`).join('') + '</tbody></table>' +
        '<p class="muted small">If many people stop at the same place, try the test yourself and check that part works and is clearly explained.</p></div>';
    }

    // groups
    const groups = [...new Set(P.map((p) => p.group).filter(Boolean))].sort();
    if (groups.length) {
      h += `<div class="card"><h2>Test groups</h2><table class="small"><caption class="sr-only">Participants in each test group</caption><thead><tr><th scope="col">Group</th><th scope="col">Started</th><th scope="col">Finished</th></tr></thead><tbody>` +
        groups.map((g) => `<tr><td>${esc(g)}</td><td>${P.filter((p) => p.group === g).length}</td><td>${done.filter((p) => p.group === g).length}</td></tr>`).join('') + '</tbody></table></div>';
    }

    // per day, last 14 days
    const days = [...Array(14)].map((_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 13 + i); return d; });
    const per = days.map((d) => { const e = new Date(d); e.setDate(e.getDate() + 1); return [P.filter((p) => { const s = t(p.started); return s && s >= d && s < e; }).length, done.filter((p) => { const s = t(p.finished); return s && s >= d && s < e; }).length]; });
    const mx = Math.max(1, ...per.map((x) => x[0]));
    const lab = (d) => d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
    h += `<div class="card"><h2>The last 14 days</h2><div class="days" aria-hidden="true">${per.map(([s, f], i) => `<div class="day"><div class="bar-s" style="height:${(100 * s / mx).toFixed(0)}%"><div class="bar-f" style="height:${s ? (100 * f / s).toFixed(0) : 0}%"></div></div><div class="day-l">${i % 2 ? '' : lab(days[i])}</div></div>`).join('')}</div>
      <p class="muted small">Bar height: people who started that day. The darker part: people who finished.</p>
      <details class="small"><summary>Show as a table</summary><table><caption class="sr-only">Participants per day</caption><thead><tr><th scope="col">Day</th><th scope="col">Started</th><th scope="col">Finished</th></tr></thead><tbody>${per.map(([s, f], i) => `<tr><td>${lab(days[i])}</td><td>${s}</td><td>${f}</td></tr>`).join('')}</tbody></table></details></div>`;
    $('#p-out').innerHTML = h;
  }
})();
