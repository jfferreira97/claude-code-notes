// A part of a group in the session list, on claude.ai and on the phone page: its sessions together, one step in, under a heading
// that folds. SHOTS=<folder> keeps pictures.
const path = require('path'), shots = process.env.SHOTS;
const S = (x) => 'session_e2e' + x, [A, B, C, D, E, F] = 'ABCDEF'.split('').map(S), OUT = S('Out');
require('./harness.cjs')(async ({ ctx, ok, raw, as, SERVER, SID }) => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn().catch(() => false)) return true; await nap(100); } return false; };
  const names = { [SID]: 'Shop (master)', [A]: 'Backend API', [B]: 'Orders', [C]: 'Website', [D]: 'Card payments', [E]: 'Refunds', [F]: 'Refunds, the March batch', [OUT]: 'Untitled experiment' };
  // Orders is the first of the part in the group; the part has an order of its own
  const group = await (await raw('/groups/new', 'PUT', { master: SID, sessions: [SID, A, B, C, D, E].map((id) => ({ id, name: names[id] })), parts: [{ name: 'Money', sessions: [D, E, B] }] })).json();
  const beat = () => Promise.all([SID, A, B, C, D, E, F].map((s) => as(s)('/inbox?tokens=52000'))); await beat(); setInterval(() => beat().catch(() => {}), 3000).unref();
  await as(E)('/forks', 'POST', { adopt: F, name: names[F] });
  await as(A)('/status', 'POST', { state: 'working', since: Date.now(), said: 'Moving the checkout' });
  const TREE = [SID, A, D, E, F, B, C];

  for (const where of ['extension', 'app']) {
    const page = await ctx.newPage(), say = (c, what) => ok(c, `${where}: ${what}`), errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const rows = [OUT, C, F, B, A, SID, E, D].map((id) => ({ id, name: names[id], inset: id === F ? 22 : 0 })); // the page has them in another order, and sets a fork in by itself
    if (where === 'app') { await page.setViewportSize({ width: 372, height: 800 }); await page.goto(SERVER + '/'); }
    else { await page.goto('https://claude.ai/code/' + SID); await page.evaluate((x) => { sessions = x; render(); }, rows); }
    const row = (sid) => page.locator(`[data-row-key="code:${sid}"]`), head = page.locator('.ccn-part'), told = () => head.locator('i').innerText().catch(() => '');
    const seen = () => page.evaluate(() => [...document.querySelectorAll('[data-row-key^="code:"] a')].filter((a) => a.offsetHeight).sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top).map((a) => a.getAttribute('href').slice(6)).join());
    const is = (list) => until(async () => (await seen()).replace(',' + OUT, '') === list.join()), left = (sid) => row(sid).locator('[data-plain-title]').evaluate((e) => e.getBoundingClientRect().left), top = async (l) => (await l.boundingBox()).y, end = async (l) => { const b = await l.boundingBox(); return b.y + b.height; };
    // nothing lies on top of anything else, and there are no holes
    const tidy = async (list) => { const b = []; for (const s of list) b.push(await row(s).boundingBox()); return b.every((x, i) => !i || Math.abs(x.y - b[i - 1].y - b[i - 1].height) < 2.5); };
    const pic = async (n) => { if (!shots) return; await page.mouse.move(page.viewportSize().width - 5, 5); await page.screenshot({ path: path.join(shots, `parts-${where}-${n}.png`), clip: { x: 0, y: 0, width: where === 'app' ? 372 : 300, height: 440 } }); };

    await head.waitFor();
    say(await is(TREE), 'the part is together where its first session was, in its own order, each fork after its session');
    say(await head.count() === 1 && await head.innerText() === 'Money' && await head.getAttribute('aria-expanded') === 'true', 'under one heading, with its name');
    say(Math.abs(await top(head) - await end(row(A))) < 2.5 && await end(head) <= await top(row(D).locator('a')) + 1, 'the heading has a place of its own, after the session before and above the first of the part');
    const [a, d, e, f, b, c] = [await left(A), await left(D), await left(E), await left(F), await left(B), await left(C)];
    say(d === a + 20 && e === d && b === d && c === a && f === d + 22, `one step in, and a fork one more (${[a, d, f].join(', ')})`);
    say(await tidy(TREE), 'no holes, and nothing on top of anything');
    await pic('open');

    await head.click();
    say(await is([SID, A, C]) && await head.isVisible() && await head.locator('b').innerText() === 'Money' && await tidy([SID, A, D, C]), 'a touch folds it to its heading, without a hole');
    say(where === 'app' || !(await page.evaluate(() => opened.length)), 'and opens no session');
    await as(E)('/status', 'POST', { state: 'idle', since: Date.now(), said: 'x', needs: 'which month first?' });
    say(await until(async () => /^Refunds: Waiting for you · which month first\?$/.test(await told())) && await tidy([SID, A, D, C]), 'folded, it says what one of them has for you');
    await pic('folded');
    await page.reload(); if (where === 'extension') await page.evaluate((x) => { sessions = x; render(); }, rows);
    say(await is([SID, A, C]) && /which month/.test(await told()), 'it stays folded on the next visit');
    if (where === 'extension') {
      await page.evaluate((s) => { history.pushState(null, '', '/code/' + s); render(); }, B);
      say(await is([SID, A, B, C]) && await tidy([SID, A, D, B, C]), 'the open session is never folded away');
      await page.evaluate((s) => { history.pushState(null, '', '/code/' + s); render(); }, D);
      say(await is([SID, A, D, C]) && await tidy([SID, A, D, C]), 'nor when the heading is in its own row');
      await page.evaluate((s) => { history.pushState(null, '', '/code/' + s); render(); }, SID);
    }
    await head.click();
    say(await is(TREE) && await until(() => row(E).locator('a[data-ccn-line]').count()) && !await head.locator('i').isVisible() && await tidy(TREE), 'open again, each says it for itself');

    // the whole group
    await page.locator('.ccn-fold').click(); say(await is([SID]) && !await head.count() && /Refunds: Waiting/.test(await row(SID).locator('a').getAttribute('data-ccn-line')), 'with the whole group folded there is no heading, and the master speaks for all');
    await page.locator('.ccn-fold').click(); say(await is(TREE) && await tidy(TREE), 'and it comes back');

    if (where === 'extension') {
      const pin = (ids) => page.evaluate((x) => { pinned = x; render(); }, ids);
      await pin([SID]); say(await is(TREE) && await tidy(TREE), 'the master pinned, its threads drawn there from another section: the same');
      await pic('pinned');
      await head.click(); say(await is([SID, A, C]) && await tidy([SID, A, D, C]), 'and it folds there too'); await head.click();
      await pin([D]); say(await is(TREE) && await tidy(TREE), 'and so with only the first of the part pinned');
      await pin([]); await is(TREE);
      // the menu to send to, and editing the group
      await page.locator('#claude-code-notes .add textarea').fill('x'); await page.locator('#claude-code-notes .add .go').click();
      say((await page.locator('#claude-code-notes-menu .to [data-to]').evaluateAll((l) => l.map((x) => x.dataset.to))).join() === TREE.join(), 'the list to send to has the same order');
      await page.keyboard.press('Escape');
      await page.locator('.ccn-group').click(); await page.locator('#claude-code-groups .menu').getByText('Edit group').click();
      say(!await head.count() && !await page.locator('[data-ccn-part],[data-ccn-head]').count(), 'while choosing sessions there is no heading');
      await page.locator('#claude-code-groups .bar .go').click(); await head.waitFor();
      const [g] = await (await raw('/groups')).json();
      say(g.parts?.[0].name === 'Money' && g.parts[0].sessions.join() === [D, E, B].join(), 'and saving the group keeps its part');
    }
    say(!errs.length, 'no errors on the page ' + errs.join(' '));
    await as(E)('/status', 'POST', { state: 'idle', since: Date.now(), said: 'x' }); await page.close();
  }
  await raw('/groups/' + group.id, 'PUT', { master: SID, sessions: [SID, A].map((id) => ({ id, name: names[id] })), parts: [] });
  const page = await ctx.newPage(); await page.goto('https://claude.ai/code/' + SID); await page.evaluate((x) => { sessions = x; render(); }, [A, SID].map((id) => ({ id, name: names[id] })));
  await page.locator('[data-ccn-role=thread]').waitFor(); ok(!await page.locator('.ccn-part').count(), 'without parts, a group is as it always was');
});
