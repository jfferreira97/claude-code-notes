// The page for a phone has to be the extension, not something like it. The same sessions and notes are opened in both, side by side:
// every kind of note, every line, every button and menu has to look and read the same, and every action has to leave the same on the
// server. What is allowed to differ is written down here, with the reason. Something new in the extension is compared by itself.
const fs = require('fs'), path = require('path'), EXT = path.join(__dirname, '..', 'extension'), shots = process.env.SHOTS;
const DIFFERS = {
  '.where': 'there is one place for the notes on a phone', '.grip': 'nothing to resize with a finger', '.rz': 'the same',
};
// On a phone also .mic and .lang: over plain http it gives no page the microphone, so the keyboard's own is used. Here they are compared.
const A = 'session_e2eA', B = 'session_e2eB', C = 'session_e2eC', D = 'session_e2eD';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID, SERVER }) => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn().catch(() => false)) return true; await nap(100); } return false; };
  const names = [[SID, 'Shop (master)'], [A, 'Backend API'], [B, 'Mobile app'], [C, 'Website'], [D, 'Research']], sessions = names.map(([id, name]) => ({ id, name }));

  // ---- the same files, and nothing they ask of Chrome is missing
  const manifest = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'), 'utf8')), files = manifest.content_scripts.flatMap((c) => [...c.js, ...(c.css || [])]), html = await (await raw('/')).text();
  ok(files.join() === [...html.matchAll(/\/app\/extension\/([\w.]+)/g)].map((m) => m[1]).join(), 'the page runs every file the extension puts on claude.ai, in that order: ' + files.join(', '));
  const same = await Promise.all(files.map(async (f) => (await (await raw('/app/extension/' + f)).text()) === fs.readFileSync(path.join(EXT, f), 'utf8')));
  ok(same.every(Boolean), 'and they are the same files, not copies');

  // ---- every kind of note and of state
  await raw('/groups/new', 'PUT', { master: SID, sessions });
  const now = Date.now(), beat = () => Promise.all(names.map(([s]) => as(s)('/inbox?tokens=52000'))); await beat(); setInterval(() => beat().catch(() => {}), 3000).unref();
  const add = (sid, text, more = {}) => as(sid)('/notes', 'POST', { text, by: 'claude', ...more }), state = (n, sid, s, more = {}) => as(sid)(`/notes/${n.id}/state`, 'POST', { state: s, ...more }), sent = async (to, text, s, more) => { const n = await add(SID, text, { by: 'person', to }); if (s) { await state(n, to, 'received'); if (s !== 'received') await state(n, to, s, more); } return n; };
  await add(SID, 'mine', { by: 'person' }); await add(SID, 'written by Claude'); await add(SID, Array.from({ length: 12 }, (_, i) => `line ${i + 1} of a long one`).join('\n'));
  const purple = await add(SID, 'I kept the old prices.\nThe new list is not signed.', { see: true });
  await add(SID, 'Three things decided', { see: true, points: [{ text: 'Blue\nreads better', choices: ['Fine', 'Undo it'] }, { text: 'No discount' }] });
  const sure = await add(A, 'Kept the old login', { see: true }); await as(A)(`/notes/${sure.id}/point`, 'POST', { i: 0, text: 'Agree' });
  await add(SID, 'Which screen first?', { ask: true, choices: ['Orders', 'Offers'] }); await add(SID, 'What is missing?', { ask: true });
  await add(B, 'Two things', { ask: true, points: [{ text: 'Colour?', choices: ['Blue', 'Green'] }, { text: 'Size?' }] });
  await sent(C, 'a finished one', 'done', { text: 'It is up.', checked: 'opened it' }); await sent(C, 'one that failed', 'notdone', { text: 'No access.' });
  await sent(C, 'one being done', 'working'); const last = await sent(C, 'one in the queue', 'received'); await add(SID, 'one that waits for it', { by: 'person' }).then((n) => as(SID)(`/notes/${n.id}/send`, 'POST', { to: C, after: true, by: 'person' })); void last;
  await as(A)('/status', 'POST', { state: 'working', since: now - 5 * 60000 - 20000, said: 'Moving the checkout' }); await as(D)('/status', 'POST', { state: 'idle', since: now, said: 'numbers are in', needs: 'which year?' });

  const ext = await ctx.newPage(), app = await ctx.newPage(), errs = []; for (const [n, p] of [['extension', ext], ['app', app]]) p.on('pageerror', (e) => errs.push(n + ': ' + e.message));
  const sw = ctx.serviceWorkers()[0]; await sw.evaluate(() => chrome.storage.local.set({ mode: 'left' }));
  await app.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined })); // as on a phone, over plain http
  const load = async () => {
    await ext.setViewportSize({ width: 1240, height: 1500 }); await ext.goto('https://claude.ai/code/' + SID); await ext.addStyleTag({ content: '.dframe-sidebar{width:372px !important}' }); await ext.evaluate((x) => { sessions = x; render(); }, sessions);
    await app.setViewportSize({ width: 372, height: 1500 }); await app.emulateMedia({ colorScheme: 'dark' }); await app.goto(SERVER + '/code/' + SID);
    // claude.ai's colours are not to be had here: both get those of the stand-in, so what differs is ours
    const tokens = await ext.evaluate(() => { const c = getComputedStyle(document.querySelector('.cds-root')); return [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch { return []; } }).filter((r) => r.selectorText === '.cds-root').flatMap((r) => [...r.style]).filter((k) => k.startsWith('--cds')).map((k) => [k, c.getPropertyValue(k)]); });
    await app.evaluate((t) => { const r = document.querySelector('.cds-root'); for (const [k, v] of t) r.style.setProperty(k, v); r.style.setProperty('--cds-font-mono', 'ui-monospace'); document.documentElement.style.setProperty('--fg', '#f0eee6'); }, tokens); await ext.evaluate(() => document.querySelector('.cds-root').style.setProperty('--cds-font-mono', 'ui-monospace'));
  };
  await load();
  const both = async (fn, arg) => Promise.all([ext.evaluate(fn, arg), app.evaluate(fn, arg)]);
  // compares what a function finds in each; the pages ask the server at their own time, so they get a moment to agree
  const alike = async (what, fn, arg, least = 1) => {
    let e, a; const n = (x) => (Array.isArray(x) ? x.length : x ? 1 : 0), good = await until(async () => { [e, a] = await both(fn, arg); return n(e) >= least && JSON.stringify(e) === JSON.stringify(a); });
    ok(good, `${what} (${n(e)})`); if (!good) { const i = Array.isArray(e) ? e.findIndex((x, k) => JSON.stringify(x) !== JSON.stringify(a?.[k])) : 0; console.log('     extension:', JSON.stringify(Array.isArray(e) ? e[Math.max(i, 0)] : e)?.slice(0, 900), '\n     app:      ', JSON.stringify(Array.isArray(a) ? a[Math.max(i, 0)] : a)?.slice(0, 900)); }
  };

  // ---- the notes
  const NOTES = () => [...document.getElementById('claude-code-notes').shadowRoot.querySelectorAll('li')].filter((li) => !li.dataset.id.startsWith('ask-')).map((li) => { const c = li.cloneNode(true); c.querySelectorAll('[style]').forEach((x) => x.removeAttribute('style')); c.removeAttribute('style'); return c.outerHTML; });
  await alike('every note is there, in the same order, with the same words and buttons', NOTES, null, 14);
  const LOOK = () => {
    const P = ['display', 'color', 'backgroundColor', 'borderTopColor', 'borderTopWidth', 'borderRadius', 'fontSize', 'fontWeight', 'lineHeight', 'padding', 'margin', 'opacity', 'gap', 'textDecorationLine', 'visibility'], of = (el, x) => { const c = getComputedStyle(el, x); return P.map((p) => c[p]).join('|'); };
    return [...document.getElementById('claude-code-notes').shadowRoot.querySelectorAll('li')].filter((li) => !li.dataset.id.startsWith('ask-')).flatMap((li) => [li, ...li.querySelectorAll('*:not(svg *)')].map((el) => `${li.className} ${el.tagName}.${el.className.baseVal ?? el.className} ${of(el)}${el === li ? ' spine ' + of(el, '::before') : ''}`));
  };
  await app.mouse.move(1, 1); await ext.mouse.move(800, 5); await alike('and every part of each has the same colours, sizes and spaces', LOOK, null, 100);
  const spine = await app.evaluate((id) => getComputedStyle(document.getElementById('claude-code-notes').shadowRoot.querySelector(`li[data-id="${id}"]`), '::before').backgroundColor, purple.id), [r, g, b] = spine.match(/[\d.]+/g).map(Number);
  ok(b > r && r > g, 'what a session decided by itself is purple in the app: ' + spine);

  // ---- the list of sessions
  const ROWS = (l) => l.map(([id]) => { const a = document.querySelector(`.dframe-sidebar a[href="/code/${id}"]`), row = a.closest('[data-row-key]'), at = (el, k) => el.getAttribute('data-ccn-' + k), c = getComputedStyle(a, '::after'); return [id, ...['role', 'fork', 'last', 'more', 'hidden', 'pick'].map((k) => at(row, k)), at(a, 'line'), at(a, 'mood'), at(a, 'line') && [c.color, c.opacity, c.fontSize, c.left].join()]; });
  await alike('the tree and the line under each session are the same', ROWS, names, 5);
  const lines = (await app.evaluate(ROWS, names)).map((x) => x[7]).join(' / '); ok(/Working/.test(lines) && /Waiting for you/.test(lines), 'with what works and what waits: ' + lines);
  for (const what of ['folded', 'opened again']) { for (const p of [ext, app]) await p.locator('.ccn-fold').first().click(); await alike('the group ' + what, ROWS, names, 5); }
  const MENU = () => [...document.querySelectorAll('*')].filter((x) => x.shadowRoot).flatMap((x) => [...x.shadowRoot.querySelectorAll('.menu,.bar')]).map((m) => { const c = m.cloneNode(true); c.removeAttribute('style'); return c.outerHTML; });
  for (const p of [ext, app]) await p.locator('.ccn-group').click(); await alike('the menu of the groups', MENU);
  for (const p of [ext, app]) await p.locator('.menu [data-edit]').click(); await alike('changing a group: the bar', MENU); await alike('and what is marked', ROWS, names, 5);
  for (const p of [ext, app]) await p.locator('.bar .no').click();

  // ---- every button there is
  const BUTTONS = () => [...document.getElementById('claude-code-notes').shadowRoot.querySelectorAll('.card > :not(ul) button,.card > :not(ul) textarea,.rz,.grip,.where')].map((x) => ({ is: `${x.tagName}.${[...x.classList].join('.')} ${x.title || x.placeholder || x.textContent}`, cls: x.className, seen: !!x.getClientRects().length }));
  const [eb, ab] = await both(BUTTONS), miss = eb.filter((x) => x.seen && !ab.some((y) => y.is === x.is && y.seen) && !Object.keys(DIFFERS).some((q) => x.cls.split(' ').includes(q.slice(1))));
  ok(eb.length > 4 && !miss.length, `each button around the notes is in the app too${miss.length ? ', but not: ' + miss.map((x) => x.is).join(', ') : ''}; left out: ${Object.keys(DIFFERS).join(' ')}`);

  // ---- the same action leaves the same on the server: one note for each page, alike
  const li = (p, n) => p.locator(`#claude-code-notes li[data-id="${n.id}"]`), all = async () => (await as(SID)('/notes')), bare = (n) => JSON.stringify(n, (k, v) => (['id', 'at', 'pos', 'after', 'before', 'held'].includes(k) ? undefined : v));
  const act = async (what, make, go, done) => {
    const out = []; for (const p of [ext, app]) { const n = await make(); await li(p, n).waitFor(); await nap(150); await go(p, li(p, n), n); let x; const good = await until(async () => { x = (await all()).find((y) => y.id === n.id); return done(x); }); out.push(good ? bare(x) || 'gone' : 'nothing happened: ' + bare(x)); await as(SID)(`/notes/${n.id}?by=person`, 'DELETE'); }
    ok(out[0] === out[1] && !/^nothing/.test(out[0]), what); if (out[0] !== out[1] || /^nothing/.test(out[0])) console.log('     extension:', out[0], '\n     app:      ', out[1]);
  };
  for (const n of (await all()).filter((n) => n.see || n.ask)) await as(SID)(`/notes/${n.id}?by=person`, 'DELETE'); // room for the ones to come
  const see = () => add(SID, 'Decided this', { see: true }), ask = () => add(SID, 'Which?', { ask: true, choices: ['Left', 'Right'] }), own = () => add(SID, 'a plain one', { by: 'person' }), type = async (p, l, q, t) => { await l.locator(q).click(); await p.keyboard.type(t); await p.keyboard.press('Enter'); };
  await act('a purple one: agree', see, (p, l) => l.locator('[data-say]').first().click(), (n) => n?.points[0].answer?.text === 'Agree');
  await act('a purple one: no, in own words', see, (p, l) => type(p, l, '.own-t', 'No, undo it'), (n) => n?.sent?.thread[0]?.text === 'No, undo it');
  await act('a question: a button', ask, (p, l) => l.locator('[data-say]').nth(1).click(), (n) => n?.points[0].answer?.text === 'Right');
  await act('a question: own words', ask, (p, l) => type(p, l, '.own-t', 'Neither'), (n) => n?.points[0].answer?.text === 'Neither');
  await act('a finished one: reply', async () => { const n = await add(SID, 'do it', { by: 'person', to: B }); await state(n, B, 'done', { text: 'done' }); return n; }, async (p, l) => { await l.locator('.more').click(); await p.keyboard.type('once more'); await p.keyboard.press('Enter'); }, (n) => n?.sent.thread.at(-1).text === 'once more');
  await act('edit', own, async (p, l) => { await l.locator('.txt').dblclick(); await p.keyboard.press('End'); await p.keyboard.type(', longer'); await p.keyboard.press('Enter'); }, (n) => n?.text === 'a plain one, longer');
  await act('send to a session', own, async (p, l) => { await l.locator('.acts .go').click(); await p.locator(`.menu [data-to="${B}"]`).click(); }, (n) => n?.sent?.to === B);
  for (const [what, p] of [['extension', ext], ['app', app]]) {
    const n = await own(), id = li(p, n).locator('.nid'), box = p.locator('#claude-code-notes .add textarea'); await id.waitFor(); await id.click();
    const said = await until(() => id.evaluate((x) => x.classList.contains('ok')), 1000); if (shots) await li(p, n).screenshot({ path: path.join(shots, `copied-${what}.png`) });
    const hand = await id.evaluate((x) => getComputedStyle(x).cursor);
    await box.click(); await p.keyboard.press('Control+V'); const got = await box.inputValue(); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await box.blur();
    ok(said && hand === 'pointer' && got === '#' + n.id, `a click on the number of a note copies it, and says so (${what}): ${got}, ${hand}`); await as(SID)(`/notes/${n.id}?by=person`, 'DELETE');
  }
  await act('close', own, async (p, l) => { await l.locator('.acts .x').click(); const y = l.locator('.yes'); if (await y.count()) await y.click(); }, (n) => !n);
  for (const p of [ext, app]) { await p.locator('#claude-code-notes .add textarea').click(); await p.keyboard.type('a new one'); await p.keyboard.press('Enter'); await nap(500); }
  // the button does what Enter does: kept, and sent to nobody
  for (const p of [ext, app]) {
    const q = `kept for later ${p === app ? 'on the phone' : 'here'}`, box = p.locator('#claude-code-notes .add textarea'), b = p.locator('#claude-code-notes .store'); await box.click(); await p.keyboard.type(q); await b.click(); await nap(500);
    const n = (await as(SID)('/notes')).filter((x) => x.text === q);
    ok(n.length === 1 && !n[0].sent && await box.inputValue() === '' && await box.evaluate((e) => e.getRootNode().activeElement === e), `${p === app ? 'app' : 'extension'}: Save keeps a note, once, without sending it, and the next can be written`);
    await b.click(); await nap(200); ok((await as(SID)('/notes')).filter((x) => !x.text.trim()).length === 0, 'and with nothing written it saves nothing');
  }
  await until(async () => (await all()).filter((n) => n.text === 'a new one').length === 2); const made = (await all()).filter((n) => n.text === 'a new one').map(bare); ok(made.length === 2 && made[0] === made[1], 'write a new one');
  const one = await own(); await Promise.all([ext, app].map((p) => li(p, one).waitFor())); for (const p of [ext, app]) await li(p, one).locator('.acts .go').click(); await alike('the menu to send a note', MENU);
  if (shots) { await app.keyboard.press('Escape'); await ext.locator('.dframe-sidebar').screenshot({ path: path.join(shots, 'same-extension.png') }); await app.screenshot({ path: path.join(shots, 'same-app.png') }); }
  ok(!errs.length, 'no errors on either page' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));
});
