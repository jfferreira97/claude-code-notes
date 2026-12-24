// A note with several questions, and a note about what a session took for granted while it went on ("went on without you").
const path = require('path'), shots = process.env.SHOTS, A = 'session_e2eBack', B = 'session_e2eWeb';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID }) => {
  const names = ['Shop (master)', 'Backend with a rather long name of its own', 'Website'];
  await raw('/groups/new', 'PUT', { master: SID, sessions: [SID, A, B].map((id, i) => ({ id, name: names[i] })) });
  const until = async (fn, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  const alive = () => Promise.all([SID, A, B].map((s) => as(s)('/inbox?tokens=80000').catch(() => {}))); await alive(); const beat = setInterval(alive, 3000);
  try {
    for (const s of [SID, A, B]) await as(s)('/status', 'POST', { state: 'idle', since: Date.now() - 1000, quiet: true });
    const m = as(SID), one = async (id) => (await m('/notes')).find((n) => n.id === id);
    for (const text of ['One day: redo the landing page', 'Look at the logs again after 07:00']) await m('/notes', 'POST', { text, by: 'person' });
    const see = await as(A)('/notes', 'POST', { see: true, by: 'claude', text: 'Counted three orders in one second as one buyer.\nSame address, same amount. If that is not so, it takes 2 h to redo the filter.' });
    const two = await as(B)('/notes', 'POST', { see: true, by: 'claude', text: 'Left the night hours out of the study.\nThere are few visits between 03:00 and 07:00, and they bent the averages.', choices: ['Agree', 'Only at weekends', 'You choose'] });
    const q = await m('/notes', 'POST', { text: 'A new page for the prices', by: 'person', to: SID });
    await m(`/notes/${q.id}/state`, 'POST', { state: 'question', text: 'Makes sense. Before I touch it, please choose:', points: [{ text: 'Which colour is it?', choices: ['Violet', 'Blue'] }, { text: 'How many plans on it?\nWith many, nobody reads them.', choices: ['3', '5', 'No limit at all, as many as it takes'] }, { text: 'What is missing here?' }] });
    const page = await ctx.newPage(); await page.setViewportSize({ width: 1240, height: 1000 }); await page.goto('https://claude.ai/code/' + SID);
    await page.evaluate((x) => { sessions = x; render(); }, [SID, A, B].map((id, i) => ({ id, name: names[i] })).concat({ id: 'session_other', name: 'Something else' }));
    const card = page.locator('#claude-code-notes .card'), li = (id) => card.locator(`li[data-id="${id}"]`), pt = (id, i) => li(id).locator(`.pt[data-i="${i}"]`); await li(q.id).waitFor();
    const snap = async (name, el = card) => { if (!shots) return; await page.mouse.move(620, 990); await page.waitForTimeout(300); await el.screenshot({ path: path.join(shots, name + '.png') }); };

    // ---- the list
    const row = (sid) => page.locator(`.dframe-sidebar a[href="/code/${sid}"]`).first(), text = (sid) => row(sid).getAttribute('data-ccn-line');
    ok(await until(async () => await text(A) === 'Went on without you · 1 to check' && await text(B) === 'Went on without you · 1 to check'), 'the list says who went on without the person, and how much there is to check: ' + await text(A));
    await as(A)('/status', 'POST', { state: 'idle', since: Date.now(), said: 'round 12 is over' }); await page.waitForTimeout(5500); ok(await text(A) === 'Went on without you · 1 to check', 'also when its work is done: what it decided comes first');
    ok(await text(SID) === 'Waiting for you · Makes sense. Before I touch it, please choose:', 'and who is stopped: ' + await text(SID));
    const box = async (sid) => row(sid).boundingBox(), rows = []; for (const s of [SID, A, B, 'session_other']) rows.push(await box(s));
    ok(rows.every((r, i) => !i || r.y >= rows[i - 1].y + rows[i - 1].height) && rows.slice(0, 3).every((r) => r.height === 48) && rows[3].height === 32, 'the rows of the list make room and do not overlap: ' + rows.map((r) => r.height));
    const fits = await page.evaluate((ids) => ids.map((id) => { const a = document.querySelector(`.dframe-sidebar a[href="/code/${id}"]`), s = getComputedStyle(a, '::after'), c = document.createElement('canvas').getContext('2d'); c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`; return Math.round(parseFloat(s.width) - c.measureText(a.dataset.ccnLine).width); }), [A, B]);
    ok(fits.every((x) => x >= 0), 'their line fits in the list whole, with this much to spare (px): ' + fits);
    if (shots) await page.screenshot({ path: path.join(shots, 'list.png'), clip: { x: 0, y: 0, width: 288, height: 225 } });

    // ---- nothing runs out of the card or under its scroll bar, at any width, on either side
    const inside = () => page.evaluate(() => { const r = document.querySelector('#claude-code-notes').shadowRoot, ul = r.querySelector('ul'), out = []; if (ul.scrollWidth > ul.clientWidth) out.push('the list scrolls sideways'); for (const l of ul.querySelectorAll('li')) { const b = l.getBoundingClientRect(), bar = getComputedStyle(l, '::before'); if (parseFloat(bar.height) < b.height - 26) out.push('the bar is short'); if (b.right > ul.getBoundingClientRect().left + ul.clientLeft + ul.clientWidth + 1) out.push('under the scroll bar'); for (const e of l.querySelectorAll('.pt button,.pt .q,.pt .field,.st,.txt')) { const x = e.getBoundingClientRect(); if (x.width && (x.right > b.right || x.left < b.left + 8 || x.bottom > b.bottom)) out.push(e.textContent.slice(0, 30)); } } return out; });
    const wide = async (w) => { await page.evaluate((w) => { let s = document.querySelector('#w'); if (!s) { s = document.createElement('style'); s.id = 'w'; document.head.append(s); } s.textContent = `.rail{width:${w}px !important}main{min-width:0}`; }, w); await page.waitForTimeout(150); };
    for (const w of [240, 300, 430, 560]) { await wide(w); const bad = await inside(); ok(!bad.length, `everything stays inside the notes, ${w} wide ${bad.join(' | ')}`); if (w === 240) await snap('narrow'); }
    await card.locator('.where').click(); await page.locator('#claude-code-notes-menu').getByText('Left panel').click(); await page.waitForTimeout(500);
    ok(!(await inside()).length, 'and in the session list'); if (shots) await page.screenshot({ path: path.join(shots, 'left.png'), clip: { x: 0, y: 0, width: 288, height: 1000 } });
    await card.locator('.where').click(); await page.locator('#claude-code-notes-menu').getByText('Right panel').click(); await wide(430);

    // ---- what is answered does not move the list from under the mouse
    const top = () => page.evaluate(() => { const u = document.querySelector('#claude-code-notes').shadowRoot.querySelector('ul'); return [u.scrollTop, u.scrollHeight - u.clientHeight].map(Math.round); });
    const agree = (id) => pt(id, 0).locator('[data-say]').first();
    await agree(two.id).scrollIntoViewIfNeeded(); await agree(two.id).hover(); await page.waitForTimeout(300); const [t0] = await top();
    await agree(two.id).click(); ok(await until(async () => await li(two.id).getByText('you agreed ✓').isVisible()), 'what was decided is agreed with in a click');
    const [t1, end] = await top(); ok(t0 > 0 && t1 === Math.min(t0, end), `and the notes stay scrolled where they were (${t0} -> ${t1}, the end is at ${end})`);
    ok(!(await one(two.id)).sent && await li(two.id).getByText('you agreed ✓').isVisible() && await until(async () => await text(B) === null), 'it does not wake the session, and the list has nothing more to say');
    if (shots) await page.evaluate(() => { const s = document.createElement('style'); s.textContent = '.card.dock{max-height:none !important}'; document.querySelector('#claude-code-notes').shadowRoot.append(s); });
    await pt(two.id, 0).locator('.chg').click(); await agree(two.id).waitFor(); ok(true, 'and it can be changed again');
    await snap('1');

    // ---- several questions: answered one by one, sent together
    await pt(q.id, 0).getByText('Violet').click(); await pt(q.id, 0).getByText('✓ Violet').waitFor();
    ok(await li(q.id).getByText('stopped until you answer, 2 to go').isVisible(), 'a question of three says how many are left');
    await pt(q.id, 1).locator('textarea').click(); await page.keyboard.type('4, but one for each team'); await page.waitForTimeout(5500);
    ok(await pt(q.id, 1).locator('textarea').inputValue() === '4, but one for each team', 'what is being typed survives the page\'s own updates'); await snap('2');
    await page.locator('main').click(); await page.waitForTimeout(5500); ok(await pt(q.id, 1).locator('textarea').inputValue() === '4, but one for each team', 'also when it is left half way');
    await pt(q.id, 1).locator('textarea').press('Enter'); await pt(q.id, 1).getByText('✓ 4, but').waitFor();
    ok((await one(q.id)).sent.state === 'question', 'nothing is sent before the last answer');
    await pt(q.id, 2).locator('textarea').fill('Nothing, it is fine'); await pt(q.id, 2).locator('textarea').press('Enter');
    ok(await until(async () => (await one(q.id)).sent.state === 'sent'), 'the last one sends them all'); const said = (await one(q.id)).sent.thread.at(-1).text;
    ok(said.includes('→ Violet') && said.includes('→ 4, but one for each team') && said.includes('→ Nothing, it is fine'), 'each with its question');

    // ---- not so: it goes to the session at once, also with another button than the first
    const own = pt(see.id, 0).locator('textarea'), go = pt(see.id, 0).locator('.go');
    ok(await agree(see.id).isVisible() && !(await go.isVisible()), 'nothing typed: the button is Agree');
    await own.fill('They are one company, count them as one'); await own.scrollIntoViewIfNeeded();
    ok(!(await agree(see.id).isVisible()) && await go.isVisible(), 'words typed: it is Send, so no click can throw them away'); await snap('typed', li(see.id));
    await page.locator('main').click(); await page.waitForTimeout(5500); ok(await go.isVisible(), 'also after the page updated itself');
    await own.fill(''); ok(await agree(see.id).isVisible() && !(await go.isVisible()), 'emptied: it is Agree again');
    await own.fill('They are one company, count them as one'); await go.click();
    ok(await until(async () => { const s = (await one(see.id)).sent; return s?.to === A && s.state === 'sent' && s.thread[0].text === 'They are one company, count them as one'; }), 'in their own words: it goes to the session that decided it, at once');
    await agree(two.id).click(); await li(two.id).getByText('you agreed ✓').waitFor(); await snap('3');
    await pt(two.id, 0).locator('.chg').click(); await pt(two.id, 0).getByText('You choose').click();
    ok(await until(async () => (await one(two.id)).sent?.thread[0].text === 'You choose'), 'and so does any other button than the first');
    // a folded group speaks for its threads
    await page.locator('.ccn-fold').first().click(); await as(B)('/notes', 'POST', { see: true, by: 'claude', text: 'Took the prices of last month.' });
    ok(await until(async () => await text(SID) === names[2] + ': Went on without you · 1 to check'), 'a folded group says which of its threads went on: ' + await text(SID));
    ok(!(await inside()).length, 'and it all still fits');
    await page.evaluate(() => document.documentElement.classList.add('light')); await page.waitForTimeout(300); await snap('light');
  } finally { clearInterval(beat); }
});
