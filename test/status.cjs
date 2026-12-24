// What each session is doing, under its name in the list; how full the plan is, and who used it.
const fs = require('fs'), path = require('path'), shots = process.env.SHOTS;
const A = 'session_e2eA', B = 'session_e2eB', C = 'session_e2eC';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID, DATA }) => {
  const json = async (r) => (await r).json(), H = 3600e3, now = Date.now(), iso = (ms) => new Date(ms).toISOString();
  const until = async (fn, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }] });

  const say = (sid, b) => as(sid)('/status', 'POST', b);
  await say(SID, { state: 'working', since: now - 5 * 60000, said: 'Moving the checkout to the new payment service, step 3 of 5' });
  await say(A, { state: 'idle', since: now - 12 * 60000, said: 'orders API is live', needs: 'choose which of the two databases to keep' });
  await say(B, { state: 'stopped', since: now - 60000, until: now + 2 * H });
  await say(C, { state: 'idle', since: now - 3 * H, said: 'an old thing' });
  // ---- on the page
  const page = await ctx.newPage(); await page.goto('https://claude.ai/code/' + A);
  await as(A)('/inbox?tokens=120000'); for (const s of [SID, B, C]) await as(s)('/inbox?tokens=182000');
  await say(C, { state: 'idle', since: Date.now(), said: 'landing page published' });
  const beat = setInterval(() => { for (const s of [SID, A, B, C]) as(s)('/inbox?tokens=182000').catch(() => {}); }, 3000);
  await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: 'session_other', name: 'Something else' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }]);
  const line = (sid) => page.locator(`.dframe-sidebar a[href="/code/${sid}"]`).first(), text = (sid) => line(sid).getAttribute('data-ccn-line');
  ok(await until(async () => /^Working 5 min · Moving the checkout/.test(await text(SID))), 'the list says what a session is doing, and for how long: ' + await text(SID));
  ok(await text(A) === 'Waiting for you · choose which of the two databases to keep' && await line(A).getAttribute('data-ccn-mood') === 'needs', 'and what it needs from the person');
  ok(await until(async () => /^Out of usage, back /.test(await text(B))), 'and that the usage ran out: ' + await text(B));
  ok(await until(async () => await text(C) === 'Done · landing page published') && await line(C).getAttribute('data-ccn-mood') === 'done', 'and what it finished');
  ok(await text('session_other') === null, 'a session outside the groups is left as it is');
  const box = async (sid) => line(sid).boundingBox(), [a, b, c, o] = [await box(SID), await box(A), await box(B), await box('session_other')];
  ok(a.height === 48 && o.height === 32 && b.y >= a.y + a.height && c.y >= b.y + b.height, `rows make room and do not overlap (${a.height}, ${o.height})`);
  const li = async (sid) => page.locator(`.dframe-sidebar li:has(a[href="/code/${sid}"])`).first().boundingBox(), high = await li(A);
  ok(high.height === 48 && Math.abs(high.y - b.y) < 1 && c.y - b.y >= 48, 'the row\'s own background takes the line in, and the next name starts below it');
  await page.addStyleTag({ content: '#list .df-drag-shiftable{height:33px !important}' }).then((h) => h.evaluate((e) => { e.id = 'tight'; }));
  await say(C, { state: 'idle', since: now - 4 * H, said: 'x', until: 1 }); await say(B, { state: 'working', since: now, said: 'x' }); // the rows are measured when something they say changes
  ok(await until(async () => await text(A) === null && (await box(A)).height === 32), 'where the page makes no room, nothing is drawn over the names');
  await page.reload(); await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: 'session_other', name: 'Something else' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }]);
  await as(B)('/notes', 'POST', { text: 'pick a colour', to: B, by: 'person' }).then((n) => as(B)(`/notes/${n.id}/state`, 'POST', { state: 'question', text: 'Blue or green?' }));
  ok(await until(async () => await text(B) === 'Waiting for you · Blue or green?'), 'a question in a note is asked in the list, in its own words');
  // a note is what the line speaks of, and what is read is not said again
  const job = await as(C)('/notes', 'POST', { text: 'Website\nMake the landing page load faster', to: C, by: 'person' }), next = await as(C)('/notes', 'POST', { text: 'later', to: C, by: 'person' });
  await as(C)(`/notes/${job.id}/state`, 'POST', { state: 'working' }); await say(C, { state: 'working', since: Date.now(), said: 'reading files' });
  ok(await until(async () => await text(C) === 'Working, 1 next · Make the landing page load faster'), 'at work it says on which note, without the name of the session again, and how many wait: ' + await text(C));
  await as(C)(`/notes/${job.id}/state`, 'POST', { state: 'done', text: 'It loads in half the time.' }); await as(C)('/notes/' + next.id + '?by=claude', 'DELETE'); await say(C, { state: 'idle', since: Date.now(), said: 'replied to the note' });
  ok(await until(async () => await text(C) === 'Done · Make the landing page load faster'), 'done, it names the note until it was read: ' + await text(C));
  if (shots) await page.screenshot({ path: path.join(shots, 'status.png') });
  const card = page.locator('#claude-code-notes .card'); const order = async () => (await card.locator('li').allInnerTexts()).map((t) => t.split('\n')[0]).join('|');
  ok(await until(async () => /^pick a colour\|Website/.test(await order())), 'the notes: what waits for the person first, then what is to be read');
  await card.locator(`li[data-id="${job.id}"] .to-s`).click();
  ok(await until(() => new URL(page.url()).pathname === '/code/' + C), 'a note leads to its conversation');
  ok(await until(async () => await text(C) === null && (await box(C)).height === 32), 'and there it counts as read: only the name is left');
  await say(C, { state: 'idle', since: Date.now(), said: 'sheet written', quiet: true }); await page.waitForTimeout(5300);
  ok(await text(C) === null, 'its own housekeeping is not news');
  // pinned: the threads are drawn under the master from the other section
  await page.evaluate((id) => { pinned = [id]; render(); }, SID);
  ok(await until(async () => { const [m, x, y, z] = [await box(SID), await box(A), await box(B), await box(C)]; return Math.abs(x.y - m.y - m.height) < 6 && Math.abs(y.y - x.y - x.height) < 6 && Math.abs(z.y - y.y - y.height) < 6; }), 'with the master pinned the taller rows still follow one another');
  await page.evaluate(() => { pinned = []; render(); });
  const fold = page.locator('.ccn-fold').first(); await page.goto('https://claude.ai/code/' + C); await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }]);
  await fold.click(); ok(await until(async () => /^Backend: Waiting for you · /.test(await text(SID))), 'a folded group still says who is waiting'); await fold.click();

  let told; await raw(`/s/${C}/compact`, 'POST'); told = await say(C, { state: 'idle' }); ok(told.compact === true && !(await say(C, { state: 'idle' })).compact, 'a compaction that is asked for reaches the session, once');
  await say(A, { state: 'idle', since: Date.now(), said: 'read on the phone' }); await say(A, { state: 'idle', read: true });
  ok(!(await json(raw('/groups')))[0].sessions.find((s) => s.id === A).status.done, 'what was read on another device is read here too');
  clearInterval(beat);
});
