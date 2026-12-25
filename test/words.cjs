// One list of kinds, colours and words (extension/words.js): everything else is held against it, and in Portuguese no English is left.
process.env.NOTES_LANG = 'pt';
const fs = require('fs'), path = require('path'), at = (f) => path.join(__dirname, '..', f), read = (f) => fs.readFileSync(at(f), 'utf8').replace(/\r\n/g, '\n');
const words = new Function(read('extension/words.js') + ';return ccnWords')(), { kinds, pt } = words, B = 'session_e2eApi', shots = process.env.SHOTS;
require('./harness.cjs')(async ({ ctx, ok, raw, as, SERVER, SID }) => {
  // ---- the list against the files
  const files = ['extension/content.js', 'extension/sidebar.js', 'extension/shared.js', 'app/app.js', 'app/chrome.js'], asked = new Set();
  for (const f of files) for (const m of read(f).matchAll(/\bT\(/g)) {
    // the first argument of T(…): one text, or the two sides of a choice
    let t = read(f).slice(m.index + 2), i = 0, deep = 0, quote = ''; for (; i < t.length; i++) { const c = t[i]; if (quote) { if (c === quote) quote = ''; } else if (c === "'") quote = c; else if ('([{'.includes(c)) deep++; else if (')]}'.includes(c)) { if (!deep) break; deep--; } else if (c === ',' && !deep) break; }
    t = t.slice(0, i); if (t.includes(' ? ')) t = t.slice(t.indexOf(' ? ')); for (const s of t.matchAll(/'([^']*)'/g)) asked.add(s[1]);
  }
  const without = [...asked].filter((s) => !Object.hasOwn(pt, s)); ok(asked.size > 80 && !without.length, `all ${asked.size} texts of the pages are in the list` + (without.length ? ': not ' + without.join(' | ') : ''));
  const holes = (s) => (s.match(/\{\d\}/g) || []).sort().join(); const off = Object.entries(pt).filter(([a, b]) => !b || !/ 1 thread of /.test(a) && holes(a) !== holes(b)); ok(!off.length, 'each says the same things in both languages' + off.map((x) => ': ' + x[0]).join());
  ok(Object.values(kinds).every((k) => Object.hasOwn(pt, k.says)), 'the kinds too');
  const rows = read('README.md').split('\n').filter((l) => /^\| (amber|violet|green|red|grey|blue|teal|pink) \|/.test(l)).map((l) => l.split('|').map((x) => x.trim()));
  const said = (k) => k.says.split('{0}').every((part) => rows.some((r) => r[1] === k.name && r[2].includes(part.trim()))); ok(Object.values(kinds).every(said) && rows.every((r) => Object.values(kinds).some((k) => k.name === r[1])), 'the README has the same kinds, with the same colours');
  const state = read('mod/types/index.d.ts').match(/NoteState = (.*)/)[1].match(/\w+/g).sort().join(), listed = Object.keys(kinds).filter((k) => !['see', 'kept'].includes(k)).sort().join(); ok(state === listed, 'the mod knows the same states');
  const tool = read('mod/hooks/register.tsx').match(/enum: \[(.*?)\]/)[1]; ok(Object.keys(kinds).filter((k) => !['see', 'kept', 'sent', 'received', 'working'].includes(k)).every((k) => tool.includes(`'${k}'`)), 'and a session can answer with each of them');

  // ---- the pages, in Portuguese
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Loja' }, { id: B, name: 'API' }] });
  const beat = () => as(B)('/inbox?tokens=1000&busy=1'); await beat(); const timer = setInterval(beat, 4000);
  const m = as(SID), send = (text, more) => m('/notes', 'POST', { text, by: 'person', to: B, ...more }), say = (id, s, text, more) => as(B)(`/notes/${id}/state`, 'POST', { state: s, text, ...more });
  const n = {}; for (const [k, more] of [['question', { points: [{ text: 'Cor?', choices: ['Azul'] }, { text: 'Lado?', choices: ['Norte'] }] }], ['done', { checked: 'vi' }], ['notdone'], ['working'], ['waiting', { until: new Date(Date.now() + 26 * 3600e3).toISOString(), why: 'saber', plan: 'ver' }], ['waiting2', { until: new Date(Date.now() + 26 * 3600e3).toISOString() }]]) { n[k] = (await send('nota ' + k.slice(0, 4))).id; await say(n[k], k.replace('2', ''), 'texto', more); }
  n.cancelled = n.waiting2; delete n.waiting2; await m(`/notes/${n.cancelled}/cancel`, 'POST', { text: 'x' }); await say(n.cancelled, 'cancelled', 'parei');
  await say(n.done, 'done', 'mais texto', { checked: 'vi', decided: 'fica' }); await say(n.notdone, 'notdone', '(interrupted before it finished)'); n.sent = (await send('nota sent')).id; n.after = (await send('nota depois', { after: true })).id;
  n.kept = (await m('/notes', 'POST', { text: 'um dia', by: 'person' })).id; n.see = (await as(B)('/notes', 'POST', { text: 'fiz assim\nporque sim', by: 'claude', see: true })).id;
  await as(B)('/status', 'POST', { state: 'working', since: Date.now() - 300e3, spoke: 0, said: 'x' });
  // every word drawn, also those that show only under the mouse
  const drawn = (page) => page.evaluate(() => { const out = [], walk = (r) => { for (const e of r.querySelectorAll('*')) { if (/^(STYLE|SCRIPT)$/.test(e.tagName)) continue; for (const a of ['title', 'aria-label', 'placeholder', 'data-line', 'data-ccn-line']) if (e.getAttribute(a)) out.push(e.getAttribute(a)); for (const c of e.childNodes) if (c.nodeType === 3 && c.data.trim()) out.push(c.data.trim()); if (e.shadowRoot) walk(e.shadowRoot); } }; const h = document.querySelector('#claude-code-notes'); walk(document.querySelector('#list') ? document : h.shadowRoot); return out; });
  // an English text that has another one in Portuguese, whole or with something in its holes
  const english = Object.entries(pt).filter(([a, b]) => a !== b && a.length > 2).map(([a]) => new RegExp('^' + a.trim().replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{\d\}/g, '.+') + '$'));
  const left = async (page) => [...new Set(await drawn(page))].filter((t) => english.some((r) => r.test(t)));
  for (const [what, url] of [['on claude.ai', 'https://claude.ai/code/' + SID], ['on the phone page', SERVER + '/code/' + SID]]) {
    const page = await ctx.newPage(); page.setDefaultTimeout(8000); await page.goto(url); const li = (id) => page.locator(`li[data-id="${id}"]`); await li(n.see).waitFor(); await li(n.waiting).getByText('segue sozinha').waitFor();
    const found = await left(page); ok(!found.length, what + ': no English left' + (found.length ? ': ' + found.join(' | ') : ''));
    const colour = (id) => li(id).evaluate((e) => getComputedStyle(e, '::before').backgroundColor), c = {}; for (const k in n) c[k] = await colour(n[k]);
    ok(c.sent === c.waiting && c.sent === c.after && new Set(Object.values(c)).size === 8, what + ': eight colours, and the notes that go on by themselves share one');
    ok(/interrompida/.test(await li(n.notdone).innerText()) && /espera que a #/.test(await li(n.after).innerText()) && /Concordo/.test(await li(n.see).innerText()), what + ': also what a session writes by itself, and the buttons');
    if (shots) await page.screenshot({ path: path.join(shots, `words-${what.includes('phone') ? 'phone' : 'web'}.png`) });
    await li(n.waiting).locator('.plan').click(); await li(n.waiting).locator('.off1').click(); await li(n.waiting).locator('.callo').waitFor(); const callo = await left(page); ok(!callo.length, what + ': nor when it is called off' + (callo.length ? ': ' + callo.join(' | ') : '')); await li(n.waiting).locator('.keep').click();
    if (what === 'on claude.ai') {
      await li(n.kept).hover(); await li(n.kept).locator('.go').click(); await page.locator('.menu').waitFor(); const menu = await left(page); ok(!menu.length, 'nor in the menu to send it' + (menu.length ? ': ' + menu.join(' | ') : ''));
      await page.locator('[data-fork]').first().click(); await page.locator('.what b').waitFor(); const box = await left(page); ok(!box.length, 'nor in the one to open a fork' + (box.length ? ': ' + box.join(' | ') : ''));
    }
    await li(n.see).locator('[data-say]').first().evaluate((b) => b.dataset.say).then((v) => ok(v === 'Agree', what + ': the button still says Agree to the server'));
    await page.close();
  }
  clearInterval(timer);
});
