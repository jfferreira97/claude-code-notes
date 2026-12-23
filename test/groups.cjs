// Sessions are grouped in the sidebar; a note is sent to one, which works on it, asks, is answered and finishes; the group is
// edited and undone; no other web page can reach the server. SHOTS=<folder> takes the pictures there instead of docs/.
const path = require('path');
const shots = process.env.SHOTS || path.join(__dirname, '..', 'docs');
const A = 'session_e2eA', B = 'session_e2eB', C = 'session_e2eC';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SERVER, SID }) => {
  await as(SID)('/notes', 'POST', { text: 'In 2 days: check how the new checkout did', by: 'claude' });
  const page = await ctx.newPage();
  await page.goto('https://claude.ai/code/' + SID);
  const card = page.locator('#claude-code-notes .card');
  await card.waitFor();
  const names = { [SID]: 'Shop (master)', [A]: 'Backend', [B]: 'Mobile app', [C]: 'Untitled experiment' };
  const seed = [C, A, SID, B].map((id) => ({ id, name: names[id] })); // the master is not first on purpose
  await page.evaluate((s) => { sessions = s; render(); }, seed);
  const row = (sid) => page.locator(`[data-row-key="code:${sid}"]`);
  // the sessions as the eye reads them, top to bottom
  const seen = () => page.evaluate(() => [...document.querySelectorAll('[data-row-key^="code:"]')].filter((r) => r.offsetHeight).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((r) => r.querySelector('a').getAttribute('href').slice(6)).join());
  const bar = page.locator('#claude-code-groups .bar');
  const before = await seen();

  await page.locator('.ccn-group').click();
  ok(await bar.isVisible() && await bar.locator('.go').isDisabled(), 'the button beside the heading starts choosing');
  await row(A).locator('a').click();
  await row(SID).locator('a').click();
  await row(B).locator('a').click();
  ok(await page.evaluate(() => opened.length) === 0, 'choosing a session does not open it');
  ok(await row(A).getAttribute('data-ccn-pick') === 'master', 'the first one picked is the master');
  const b = await row(SID).boundingBox();
  await page.mouse.move(b.x + b.width - 30, b.y + 14);
  await page.mouse.click(b.x + b.width - 30, b.y + 14);
  ok(await row(SID).getAttribute('data-ccn-pick') === 'master' && await row(A).getAttribute('data-ccn-pick') === 'on', '"Make master" moves it');
  await page.screenshot({ path: path.join(shots, 'grouping.png'), clip: { x: 0, y: 0, width: 420, height: 700 } });
  await bar.locator('.go').click();
  await page.locator('[data-ccn-role=master]').waitFor({ timeout: 5000 });
  const tree = [SID, A, B, C].join();
  ok(await seen() === tree, 'the threads sit under the master, the rest below');
  const g = (await (await raw('/groups')).json())[0];
  ok(g.master === SID && g.sessions.length === 3 && g.sessions[0].name && g.sessions.some((s) => s.name === 'Backend'), 'the group is on the server, with the names');

  await page.evaluate(() => render());
  await page.waitForTimeout(50);
  ok(await seen() === tree && await page.locator('.ccn-fold').count() === 1 && await page.locator('.ccn-group').count() === 1, 'the tree survives the page redrawing its list');
  await page.locator('.ccn-fold').click();
  ok(await seen() === [SID, C].join() && await page.evaluate(() => opened.length) === 0, 'folds, without opening the session');
  await page.locator('.ccn-fold').click();
  await row(B).locator('a').click(); await page.waitForTimeout(500);
  ok(await page.evaluate(() => opened.join()) === '/code/' + B, 'a thread opens as always');
  await page.locator('.ccn-fold').click();
  ok(await seen() === [SID, B, C].join(), 'the open session is never folded away');
  await page.locator('.ccn-fold').click();
  await row(SID).locator('a').click();
  await page.evaluate((id) => { sessions.find((s) => s.id === id).name = 'Backend API'; render(); }, A);
  await page.waitForTimeout(600);
  ok((await (await raw('/groups')).json())[0].sessions.some((s) => s.name === 'Backend API'), 'a renamed session is renamed in the group');

  // ---- what the symbols mean, the menu of a thread
  await page.evaluate(([a, b]) => { sessions.find((s) => s.id === a).state = 'Running'; sessions.find((s) => s.id === b).pc = 'Offline'; render(); }, [A, B]);
  const tip = page.locator('#claude-code-groups .tip'), end = async (sid) => { const r = await row(sid).boundingBox(); await page.mouse.move(r.x + r.width - 40, r.y + 16); await page.mouse.move(r.x + r.width - 14, r.y + 16); };
  await end(A); await tip.waitFor();
  ok(/^Running\s+Claude is working in it now\.\s+my-pc$/.test(await tip.innerText()), 'the symbol of a row says what it means');
  await end(B); await page.waitForTimeout(350);
  ok(/^Offline/.test(await tip.innerText()) && (await tip.boundingBox()).x > 288, 'another row, another meaning, beside the list');
  const menu = page.locator('.pop [role=menu]'), items = async (sid) => { await end(sid); await row(sid).locator('[aria-label^=More]').click(); const t = (await menu.innerText()).split(/\s*\n\s*/).join(), lines = await menu.locator('[role=separator]:visible').count(), tips = await tip.count(); await menu.click(); return [t, lines, tips].join('|'); };
  ok(await items(A) === 'Open in,Rename,Archive|2|0', 'the menu of a thread has no Pin and no Move');
  ok(await items(SID) === 'Open in,Pin,Rename,Move,Archive|3|0' && await items(C) === 'Open in,Pin,Rename,Move,Archive|3|0', 'the master and the other sessions keep the whole menu');

  // ---- the master pinned: its threads go with it
  const pin = (ids) => page.evaluate((x) => { pinned = x; render(); }, ids);
  await pin([SID]); await page.waitForTimeout(50);
  const boxes = async () => { const r = []; for (const s of [SID, A, B, C]) r.push(await row(s).boundingBox()); return r; };
  const near = (a, b) => Math.abs(a - b) < 1.5;
  let [m, t1, t2, rest] = await boxes(); const label = await page.locator('[data-row-key="label:recents"]').boundingBox();
  ok(await seen() === tree && near(t1.y, m.y + 34) && near(t2.y, m.y + 68) && near(t1.width, m.width) && label.y >= t2.y + 33 && rest.y > label.y, 'the master pinned, its threads are under it there, above the other section');
  ok(await page.locator('.ccn-group').count() === 1 && await page.locator('[data-row-key="label:recents"] .ccn-group').count() === 1, 'the button to group stays beside its own heading');
  await page.screenshot({ path: path.join(shots, 'pinned.png'), clip: { x: 0, y: 0, width: 420, height: 400 } });
  await page.locator('.ccn-fold').click(); [m, , , rest] = await boxes().catch(() => []);
  ok(await seen() === [SID, C].join() && (await page.locator('[data-row-key="label:recents"]').boundingBox()).y < label.y - 60, 'folds there too, and leaves no hole');
  await page.locator('.ccn-fold').hover(); await tip.waitFor();
  ok(/Show the 2 threads[^]*Backend API Running[^]*Mobile app Offline/.test(await tip.innerText()), 'folded, it says how its threads are');
  await page.locator('.ccn-fold').click();
  await row(B).locator('a').click(); ok(await page.evaluate(() => opened.at(-1)) === '/code/' + B, 'a thread under the pinned master opens as always');
  await row(SID).locator('a').click();
  await pin([A]); await page.waitForTimeout(50);
  ok(await seen() === tree, 'a thread pinned by itself stays with its master');
  ok(await items(A) === 'Open in,Pin,Rename,Move,Archive|3|0', 'and keeps its menu, to be unpinned');
  await pin([]); await page.waitForTimeout(50);
  ok(await seen() === tree && await page.locator('[data-ccn-at],[data-ccn-box],[data-ccn-through]').count() === 0, 'unpinned, all is as before');
  await page.mouse.move(700, 300);

  // ---- sending
  await as(A)('/inbox'); // the backend session is online
  await page.waitForTimeout(5200);
  await card.locator('.add textarea').fill('Add a health check to the API');
  await card.locator('.add .go').click();
  const to = page.locator('#claude-code-notes-menu .to');
  ok(await to.locator('[data-to]').count() === 3 && /Shop.*master/.test(await to.locator('button').first().innerText().then((t) => t.replace(/\s+/g, ' '))), 'the list to send to: master first, then the threads');
  await page.screenshot({ path: path.join(shots, 'send.png') });
  await to.getByText('Backend API').click();
  await page.waitForTimeout(500);
  const [n] = await as(A)('/inbox');
  ok(n?.text === 'Add a health check to the API' && n.from === SID, 'the session gets the note in its inbox');
  ok(!(await as(SID)('/events?after=0')).events.some((e) => e.note.id === n.id), 'and the session it was written on is not told');
  const li = card.locator(`li[data-id="${n.id}"]`);
  await as(A)(`/notes/${n.id}/state`, 'POST', { state: 'working' });
  await li.getByText('Backend API · working on it').waitFor({ timeout: 6000 });
  ok((await as(A)('/inbox')).length === 0, 'a note being worked on is not handed over twice');
  await as(A)(`/notes/${n.id}/state`, 'POST', { state: 'question', text: 'Should it check the database too?' });
  await li.locator('.reply').waitFor({ timeout: 6000 });
  ok(await li.getByText('Should it check the database too?').isVisible(), 'its question shows in the note');
  await li.locator('.reply').click(); await page.keyboard.type('Yes, and the'); await page.waitForTimeout(4500); await page.keyboard.type(' queue');
  ok(await li.locator('.reply').inputValue() === 'Yes, and the queue', 'the answer being typed survives a refresh');
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const [again] = await as(A)('/inbox');
  ok(again?.sent.thread.at(-1).text === 'Yes, and the queue', 'the answer goes back to the session');
  await as(A)(`/notes/${n.id}/state`, 'POST', { state: 'done', text: 'Added GET /health: it checks the database and the queue.' });
  await li.getByText('done ✓').waitFor({ timeout: 6000 });
  ok(await li.locator('.more').isVisible(), 'the note says it is done, and what was done');
  await page.evaluate(() => { document.activeElement?.blur(); });
  await page.screenshot({ path: path.join(shots, 'screenshot.png') });
  await page.evaluate(() => document.documentElement.classList.add('light'));
  await page.waitForTimeout(700);
  ok(await li.locator('.txt').first().evaluate((e) => /^rgba?\(11, 11, 11/.test(getComputedStyle(e).color)), 'the notes follow the page to its light theme');
  await page.screenshot({ path: path.join(shots, 'light.png') });
  await page.goto('https://claude.ai/code/' + A); await page.evaluate((s) => { sessions = s; render(); }, seed);
  await card.getByText('→ Backend API · done ✓').waitFor({ timeout: 6000 });
  ok(await card.locator('li').count() === 2 && await card.locator('li').last().getByText('not assigned').isVisible(), 'its page shows the notes of the whole group: who has each one, and last the ones nobody has');
  await as(A)('/notes/' + (await as(A)('/notes'))[0].id, 'PATCH', { text: 'In 3 days: check how the new checkout did', by: 'person' });
  ok((await as(SID)('/notes'))[0].text.startsWith('In 3 days') && (await as(SID)('/notes')).map((x) => x.id).join() === (await as(B)('/notes')).map((x) => x.id).join() && !(await as(C)('/notes')).length, 'changed in one, changed in all; a session outside the group sees none');

  // ---- editing the group, ungrouping
  await page.locator('.ccn-group').click();
  await page.locator('#claude-code-groups .menu').getByText('Edit group').click();
  await row(C).locator('a').click(); await bar.locator('.go').click(); await page.waitForTimeout(600);
  ok((await (await raw('/groups')).json())[0].sessions.length === 4, 'a session joins the group later');
  await page.locator('.ccn-group').click();
  await page.locator('#claude-code-groups .menu').getByText('Ungroup').click(); await page.waitForTimeout(600);
  ok(await seen() === before && await page.locator('[data-ccn-role],[data-ccn-order],.ccn-fold').count() === 0, 'ungrouping puts the list back as it was');

  // ---- no other web page can make a session work
  const evil = { origin: 'https://evil.example' };
  ok((await raw('/groups', 'GET', undefined, evil)).status === 403 && (await raw(`/s/${SID}/notes`, 'POST', { text: 'x', to: SID }, evil)).status === 403, 'another site is refused');
  const rebound = await new Promise((done) => require('http').get(SERVER + '/groups', { agent: false, headers: { host: 'evil.example' } }, (r) => { r.resume(); r.on('end', () => done(r.statusCode)); }));
  ok(rebound === 403, 'a domain pointed at the server is refused');
});
