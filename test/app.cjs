// The page for a phone (app/): the real server gives it, the extension's own files run in it, and fingers do what a mouse does.
const fs = require('fs'), path = require('path'), shots = process.env.SHOTS;
const A = 'session_e2eA', B = 'session_e2eB', C = 'session_e2eC', ALONE = 'session_e2eAlone';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID, SERVER }) => {
  const until = async (fn, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  const now = Date.now(), all = [SID, A, B, C, ALONE], beat = () => Promise.all(all.map((s) => as(s)('/inbox?tokens=52000')));
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend API' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }] });
  await beat(); setInterval(() => beat().catch(() => {}), 3000).unref();
  await as(ALONE)('/sheet', 'PUT', { text: 'Holiday plans: looks after the trip.\nmore' });
  await as(A)('/status', 'POST', { state: 'working', since: now - 5 * 60000, said: 'Moving the checkout to the new payment service, step 3 of 5' });
  await as(C)('/status', 'POST', { state: 'idle', since: now + 1000, said: 'landing page published' });
  const q = await as(B)('/notes', 'POST', { text: 'Which screen comes first after the login?', by: 'claude', ask: true, choices: ['Orders', 'Offers'] });
  const see = await as(A)('/notes', 'POST', { text: 'I kept the old prices until January.\nThe new list is not signed yet. To undo it: one line in the settings.', by: 'claude', see: true });
  const mine = await as(SID)('/notes', 'POST', { text: 'Check how the new checkout did', by: 'person' });

  // ---- who may ask
  const from = (origin, p = '/groups') => raw(p, 'GET', undefined, { origin }).then((r) => r.status);
  ok(await from(SERVER) === 200 && await from('https://evil.example') === 403 && await from(SERVER.replace(/\d+$/, '1')) === 403, 'the server\'s own page may ask it, no other page may');
  ok((await raw('/app/../server/server.mjs')).status === 404 && (await raw('/app/extension/config.json')).status === 404, 'only the page\'s own files are given out');

  // ---- an iPhone
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page), errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await cdp.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1' });
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true }); await page.setViewportSize({ width: 372, height: 740 }); await page.emulateMedia({ colorScheme: process.env.LIGHT ? 'light' : 'dark' });
  await page.addInitScript(() => { window.went = []; window.navigation?.addEventListener('navigate', (e) => { if (e.destination.url.startsWith('claude:')) { went.push(e.destination.url); e.preventDefault(); } }); });
  await page.route('**/groups', async (r) => { await new Promise((x) => setTimeout(x, 1200)); await r.continue(); }, { times: 1 });
  await page.goto(SERVER + '/');
  ok(await until(async () => await page.locator('#list a').count() === 5) && await page.evaluate(() => location.pathname) === '/code/' + SID, 'the first group is chosen, also when it is the last to arrive');
  const shot = async (name) => { if (shots) await page.screenshot({ path: path.join(shots, `app-${name}.png`) }); };
  const line = (sid) => page.locator(`#list a[href="/code/${sid}"]`), notes = page.locator('#claude-code-notes li'), li = (n) => page.locator(`#claude-code-notes li[data-id="${n.id}"]`);
  ok(await until(async () => await notes.count() === 3), 'the notes of the group are there');
  ok(await page.locator('[data-ccn-role=master]').count() === 1 && await page.locator('[data-ccn-role=thread]').count() === 3, 'and its sessions, as a tree');
  const heads = await page.locator('.sb-head button').evaluateAll((l) => l.map((b) => [b.className.includes('ccn-group'), !!b.querySelector('i'), !!b.querySelector('svg')].join()));
  ok(heads.join(' ') === 'false,true,false true,true,true false,true,false', 'the button to group sessions is beside the one that refreshes, each with its own picture');
  const mid = await page.locator('.sb-head button').evaluateAll((l) => l.map((b) => { const r = b.getBoundingClientRect(), i = (b.querySelector('svg') || b.querySelector('i')).getBoundingClientRect(); return Math.round(i.top + i.height / 2 - r.top - r.height / 2); }));
  ok(mid.every((d) => d === 0), 'and all three on one line: ' + mid);
  await page.locator('.ccn-group').click(); const menu = await page.locator('.menu[role=menu]').boundingBox();
  ok(menu.x >= 8 && menu.x + menu.width <= 372 - 8, `its menu is inside the screen (${Math.round(menu.x)} to ${Math.round(menu.x + menu.width)})`); await page.locator('.ccn-group').click(); ok(await page.locator('.menu[role=menu]').count() === 0, 'and the same button closes it');
  ok(await until(async () => await line(ALONE).count() === 1) && /Holiday plans/.test(await line(ALONE).innerText()), 'a session in no group is in the list too, by its name');
  ok(await until(async () => /^Working 5 min/.test(await line(A).getAttribute('data-ccn-line') || '')) && /^Waiting for you · Which screen/.test(await line(B).getAttribute('data-ccn-line') || ''), 'and what each one is doing or needs');
  const ago = (sid) => page.locator(`[data-ago="${sid}"]`).textContent();
  await as(ALONE)('/status', 'POST', { state: 'idle', since: now - 3 * 3600e3 - 60000, said: 'x' });
  ok(await until(async () => await ago(ALONE) === '3 h', 14000) && await ago(C) === 'now' && await ago(A) === '', 'and when each one last answered');
  await as(ALONE)('/status', 'POST', { state: 'working', since: now }); const works = page.locator('[data-ago].run');
  ok(await until(async () => await works.count() === 2, 14000) && /^Working/.test(await line(ALONE).getAttribute('data-line')), 'one that works has a dot, and one in no group its line too');
  const edge = await page.evaluate(() => { const c = document.getElementById('claude-code-notes').shadowRoot.querySelector('.card').getBoundingClientRect(), [n, a] = ['li', '.add .field'].map((q) => document.getElementById('claude-code-notes').shadowRoot.querySelector(q).getBoundingClientRect()); return [n.left - c.left, c.right - n.right, a.left - c.left, c.right - a.right].map(Math.round).join(); });
  ok(edge === '7,7,7,7', 'the notes and the box stand as far from both edges: ' + edge);
  await page.waitForTimeout(500); await shot('home');
  const box = await page.locator('#claude-code-notes').boundingBox(), rows = await page.locator('.dframe-nav-scroll').boundingBox();
  ok(box.y >= rows.y + rows.height - 1 && box.y + box.height <= 740 && box.height >= 740 * 0.5, `the list above, the notes below, nothing outside the screen (${Math.round(rows.height)} + ${Math.round(box.height)})`);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing is wider than the screen');

  // ---- fingers
  const touch = async (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const swipe = async (x, y, dx, dy, hold = 0) => { await touch('touchStart', x, y); if (hold) await page.waitForTimeout(hold); for (let i = 1; i <= 12; i++) { await touch('touchMove', x + dx * i / 12, y + dy * i / 12); await page.waitForTimeout(16); } await touch('touchEnd'); };
  const tap = async (loc) => { let b; await until(async () => (b = await loc.boundingBox()), 3000); await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2).catch(async () => { await touch('touchStart', b.x + b.width / 2, b.y + b.height / 2); await touch('touchEnd'); }); };

  await tap(line(C).locator('xpath=../button')); await until(async () => (await page.evaluate(() => went.length)) > 0);
  ok((await page.evaluate(() => went[0])) === 'claude://code/' + C, 'the button of a session opens it in the Claude app');
  await page.evaluate(() => { went.length = 0; }); await tap(page.locator('[data-new] button')); ok(await until(async () => (await page.evaluate(() => went[0])) === 'claude://code/new'), 'the plus starts a new session there');
  ok(await until(async () => await line(C).getAttribute('data-ccn-line') === null), 'and what it finished counts as read');
  ok(await page.evaluate(() => location.pathname) !== '/code/' + C, 'without leaving the notes');
  await tap(li(q).getByText('Orders'));
  ok(await until(async () => (await as(B)('/notes')).find((n) => n.id === q.id)?.points[0].answer?.text === 'Orders'), 'a question is answered with a touch');
  await until(async () => /to-(sent|received)/.test(await li(q).getAttribute('class'))); await page.waitForTimeout(400); // answered, it moves down the list
  await tap(li(see).locator('.own-t')); await page.keyboard.type('No, use the new ones'); await tap(li(see).locator('.go').last().or(li(see).locator('.pt .go')).first());
  ok(await until(async () => (await as(A)('/notes')).find((n) => n.id === see.id)?.sent?.thread[0]?.text === 'No, use the new ones'), 'or in the person\'s own words');
  await page.evaluate(() => document.activeElement?.blur()); await page.waitForTimeout(400);

  let b = await li(mine).locator('.txt').boundingBox(); await touch('touchStart', b.x + 40, b.y + 8); await touch('touchEnd'); await page.waitForTimeout(60); await touch('touchStart', b.x + 40, b.y + 8); await touch('touchEnd');
  ok(await until(async () => await li(mine).locator('.txt[contenteditable]').count() === 1, 2000), 'two quick touches on a note edit it');
  await page.keyboard.type(' today'); await page.keyboard.press('Enter');
  ok(await until(async () => (await as(SID)('/notes')).find((n) => n.id === mine.id)?.text === 'Check how the new checkout did today'), 'and it is saved');
  await page.waitForTimeout(400); b = await li(mine).boundingBox();
  await swipe(b.x + 60, b.y + 12, 160, 4);
  ok(await until(async () => await page.locator('#claude-code-notes-menu .menu button[data-to]').count() === 4, 2000), 'slid to the right, a note is sent: the sessions to choose from open'); await shot('send');
  await tap(page.locator(`#claude-code-notes-menu .menu button[data-to="${C}"]`));
  ok(await until(async () => (await as(SID)('/notes')).find((n) => n.id === mine.id)?.sent?.to === C), 'and the chosen one has it');
  await page.waitForTimeout(500); b = await li(mine).boundingBox(); await swipe(b.x + 220, b.y + 12, -170, 4);
  ok(await until(async () => await page.locator('#claude-code-notes .undo').count() === 1, 2000), 'slid to the left it is closed, with an undo'); await tap(page.locator('#claude-code-notes .undo button'));
  ok(await until(async () => await li(mine).count() === 1, 2000), 'which brings it back');
  const order = () => notes.evaluateAll((l) => l.map((x) => x.dataset.id).join()), was = await order(); await page.waitForTimeout(400); b = await notes.first().boundingBox();
  await swipe(b.x + 60, b.y + 12, 0, 150, 480);
  ok(await until(async () => await order() !== was, 2000), 'held first and then moved down, it takes another place');

  await as(ALONE)('/status', 'POST', { state: 'idle', name: 'Holiday in May' });
  ok(await until(async () => /Holiday in May/.test(await line(ALONE).innerText()), 14000), 'a session that says its own name is called by it');

  // ---- what a session asked in the conversation, which is not on this page: a question like the others
  const since = Date.now(), long = 'The page is ready.\n\nWhich of the two do you want on the button, <b>blue</b> or green?', say = (o) => as(ALONE)('/status', 'POST', { state: 'idle', since, spoke: since - 5000, said: 'page ready', needs: 'Blue or green?', words: long, name: 'Holiday in May', ...o });
  await say(); await tap(line(ALONE).locator('[data-plain-title]')); const asked = page.locator('#claude-code-notes li[data-id="ask-' + ALONE + '"]');
  ok(await until(async () => await asked.count() === 1, 14000) && await asked.evaluate((el) => el.classList.contains('to-question')) && /^Blue or green\?[^]*<b>blue<\/b> or green\?$/.test(await asked.locator('.txt').innerText()), 'a question from the conversation is a question in the notes, with all that was said');
  ok(!(await as(ALONE)('/notes')).length, 'the extension, beside the conversation, does not get it twice');
  await tap(asked.locator('.own-t')); await page.keyboard.type('Blue, please'); await shot('asked'); await tap(asked.locator('.pt .go'));
  ok(await until(async () => (await as(ALONE)('/inbox')).some((n) => n.ask && n.text === 'Blue or green?' && n.sent.thread[0].text === 'Blue, please')), 'answered there, the session gets it with its question');
  await say(); ok(await until(async () => await asked.count() === 0), 'and it is not asked again');
  ok((await raw(`/s/${ALONE}/notes/ask-${ALONE}/point`, 'POST', { i: 0, text: 'again' })).status === 404 && (await raw(`/s/${SID}/notes/ask-${ALONE}`, 'DELETE')).status === 404, 'nor answered twice, nor from another group');
  await say({ since: Date.now(), needs: 'And the font?', words: undefined }); await until(async () => await asked.count() === 1); await raw(`/s/${ALONE}/notes/ask-${ALONE}?by=person`, 'DELETE');
  ok(await until(async () => await asked.count() === 0), 'closed without an answer, it is gone too');
  await say({ since: Date.now(), needs: undefined, words: undefined }); for (const n of await as(ALONE)('/notes')) await as(ALONE)('/notes/' + n.id + '?by=person', 'DELETE'); await page.waitForTimeout(400);

  // ---- another group's notes, and the keyboard
  await as(ALONE)('/notes', 'POST', { text: 'book the train', by: 'claude' });
  await tap(line(ALONE).locator('[data-plain-title]')); ok(await until(async () => await notes.count() === 1 && /book the train/.test(await notes.first().innerText())), 'a touch on a session shows its notes');
  const add = page.locator('#claude-code-notes .add textarea'); await tap(add); await page.keyboard.type('and the hotel'); await page.setViewportSize({ width: 372, height: 420 }); await page.waitForTimeout(300);
  ok(await line(ALONE).isHidden() && (await add.boundingBox()).y < 420 && await add.inputValue() === 'and the hotel', 'with the keyboard up the notes have the whole room'); await shot('keyboard');
  await page.keyboard.press('Enter'); await page.setViewportSize({ width: 372, height: 740 });
  ok(await until(async () => (await as(ALONE)('/notes')).some((n) => n.text === 'and the hotel' && n.by === 'person')) && await until(async () => await line(ALONE).isVisible()), 'a new note is saved, and the list is back');
  await page.reload(); ok(await until(async () => await notes.count() === 2), 'opened again, it is where the person left it');
  await raw('/groups/' + (await (await raw('/groups')).json())[0].id, 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend, renamed' }, { id: B, name: 'Mobile app' }] });
  ok(await until(async () => /Backend, renamed/.test(await line(A).innerText())), 'a change in the groups shows by itself');
  await page.waitForTimeout(1500); ok((await (await raw('/groups')).json())[0].sessions[1].name === 'Backend, renamed', 'and the page never writes a name back');
  ok(!Object.keys(await (await raw('/page')).json()).length, 'nor says anything about claude.ai\'s page');
  const icon = await ctx.newPage(), dev = await ctx.newCDPSession(icon); await icon.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  await dev.send('Emulation.setDeviceMetricsOverride', { width: 372, height: 760, screenWidth: 372, screenHeight: 805, deviceScaleFactor: 1, mobile: false }); await icon.goto(SERVER + '/');
  ok(await until(async () => await icon.locator('.cds-root').evaluate((el) => Math.round(el.getBoundingClientRect().height)) === 760 && await icon.locator('.df-bottom-tray').evaluate((el) => el.offsetHeight) === 8), 'opened from its icon nothing is cut off, and no more room is lost below'); await icon.close();
  const lost = await ctx.newPage(); await lost.route(/\/(groups|sessions|s\/)/, (r) => r.abort()); await lost.goto(SERVER + '/');
  ok(await until(async () => /Is Tailscale on/.test(await lost.locator('#list').innerText())), 'with no server it says so'); await lost.unroute(/\/(groups|sessions|s\/)/);
  ok(await until(async () => await lost.locator('#list a').count() > 2, 14000), 'and comes back by itself');
  ok(!errs.length, 'no errors on the page' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));

});
