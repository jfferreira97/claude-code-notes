// What each session is doing, under its name in the list; how full the plan is, and who used it.
const fs = require('fs'), path = require('path'), shots = process.env.SHOTS;
const A = 'session_e2eA', B = 'session_e2eB', C = 'session_e2eC';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID, DATA }) => {
  const json = async (r) => (await r).json(), H = 3600e3, now = Date.now(), iso = (ms) => new Date(ms).toISOString();
  const until = async (fn, ms = 8000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }] });

  // ---- the records of Claude Code, as it writes them
  const rec = (file, folder, list) => { const p = path.join(DATA, 'records', file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.appendFileSync(p, list.map(([id, ago, out, model = 'claude-opus-5-6']) => JSON.stringify({ type: 'assistant', cwd: folder, timestamp: iso(now - ago), message: { id, model, usage: { input_tokens: 0, output_tokens: out } } }) + '\n').join('')); };
  rec('shop/11111111-aaaa.jsonl', '/work/shop', [['m1', H, 100], ['m1', H, 300], ['m2', 30 * H, 5000]]); // one answer written twice; one of yesterday
  rec('shop/11111111-aaaa/subagents/x.jsonl', '/work/shop/api', [['m3', H, 300]]);
  rec('api/22222222-bbbb.jsonl', '/work/api', [['m4', H, 200]]);
  rec('t1/a.jsonl', path.join(require('os').tmpdir(), 'mailer-Ab12Cd'), [['m5', H, 100]]);
  rec('t2/b.jsonl', path.join(require('os').tmpdir(), 'mailer-Xy98Zw'), [['m6', H, 100]]);
  const limits = (five, at, resets = now + 2 * H) => ({ limitsAt: at, limits: [{ kind: 'five_hour', percentUsed: five, resetsAt: iso(resets) }, { kind: 'seven_day', percentUsed: 41, resetsAt: iso(now + 60 * H) }] });
  const say = (sid, b) => as(sid)('/status', 'POST', b);
  await say(SID, { state: 'working', since: now - 5 * 60000, said: 'Moving the checkout to the new payment service, step 3 of 5', local: '11111111-aaaa', ...limits(82, now - 1000) });
  await say(A, { state: 'idle', since: now - 12 * 60000, said: 'orders API is live', needs: 'choose which of the two databases to keep', local: '22222222-bbbb', ...limits(60, now - 90000) });
  await say(B, { state: 'stopped', since: now - 60000, until: now + 2 * H });
  await say(C, { state: 'idle', since: now - 3 * H, said: 'landing page published' });
  const usage = async () => json(raw('/usage'));
  await until(async () => !(await usage()).reading);
  const u = await usage(), five = Object.fromEntries(u.used.five_hour.map((r) => [r.name, r.share])), week = u.used.seven_day;
  ok(u.windows.find((w) => w.kind === 'five_hour').percent === 82, 'the newest reading of the plan counts, whichever session it came from');
  ok(five['Shop (master)'] === 60 && five.Backend === 20, 'an answer counts once, and a session\'s agents count as the session: ' + JSON.stringify(five));
  ok(five.mailer === 20 && u.used.five_hour.find((r) => r.name === 'mailer').program === true, 'a program that starts Claude in a new folder each time is one program');
  ok(week[0].id === SID && week[0].share > 90, 'the week counts what the five hours do not');
  fs.writeFileSync(path.join(DATA, 'records/api/22222222-bbbb.jsonl'), ''); rec('api/22222222-bbbb.jsonl', '/work/api', [['m4', H, 200], ['m7', H, 1000]]);

  // ---- on the page
  const page = await ctx.newPage(); await page.goto('https://claude.ai/code/' + A);
  await as(A)('/inbox?tokens=120000'); for (const s of [SID, B, C]) await as(s)('/inbox?tokens=182000');
  const beat = setInterval(() => { for (const s of [SID, A, B, C]) as(s)('/inbox?tokens=182000').catch(() => {}); }, 3000);
  await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: 'session_other', name: 'Something else' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }]);
  const line = (sid) => page.locator(`.dframe-sidebar a[href="/code/${sid}"]`).first(), text = (sid) => line(sid).getAttribute('data-ccn-line');
  ok(await until(async () => /step 3 of 5 · 5 min$/.test(await text(SID))), 'the list says what a session is doing, and for how long: ' + await text(SID));
  ok(await text(A) === 'Needs you: choose which of the two databases to keep' && await line(A).getAttribute('data-ccn-mood') === 'needs', 'and what it needs from the person');
  ok(await until(async () => /^Out of usage, goes on by itself at /.test(await text(B))), 'and that the usage ran out: ' + await text(B));
  ok(await until(async () => await text(C) === 'landing page published · 3 h'), 'and what it finished');
  ok(await text('session_other') === null, 'a session outside the groups is left as it is');
  const box = async (sid) => line(sid).boundingBox(), [a, b, c, o] = [await box(SID), await box(A), await box(B), await box('session_other')];
  ok(a.height === 48 && o.height === 32 && b.y >= a.y + a.height && c.y >= b.y + b.height, `rows make room and do not overlap (${a.height}, ${o.height})`);
  const li = async (sid) => page.locator(`.dframe-sidebar li:has(a[href="/code/${sid}"])`).first().boundingBox(), high = await li(A);
  ok(high.height === 48 && Math.abs(high.y - b.y) < 1 && c.y - b.y >= 48, 'the row\'s own background takes the line in, and the next name starts below it');
  await page.addStyleTag({ content: '#list .df-drag-shiftable{height:33px !important}' }).then((h) => h.evaluate((e) => { e.id = 'tight'; }));
  await say(C, { state: 'idle', since: now - 4 * H, said: 'landing page published' }); // the rows are measured when something they say changes
  ok(await until(async () => await text(A) === null && (await box(A)).height === 32), 'where the page makes no room, nothing is drawn over the names');
  await page.reload(); await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: 'session_other', name: 'Something else' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }]);
  await as(B)('/notes', 'POST', { text: 'pick a colour', to: B, by: 'person' }).then((n) => as(B)(`/notes/${n.id}/state`, 'POST', { state: 'question', text: 'Blue or green?' }));
  ok(await until(async () => /^Needs you: an answer in note #/.test(await text(B))), 'a question in a note needs the person too');
  // pinned: the threads are drawn under the master from the other section
  await page.evaluate((id) => { pinned = [id]; render(); }, SID);
  ok(await until(async () => { const [m, x, y, z] = [await box(SID), await box(A), await box(B), await box(C)]; return Math.abs(x.y - m.y - m.height) < 6 && Math.abs(y.y - x.y - x.height) < 6 && Math.abs(z.y - y.y - y.height) < 6; }), 'with the master pinned the taller rows still follow one another');
  await page.evaluate(() => { pinned = []; render(); });
  if (shots) await page.screenshot({ path: path.join(shots, 'status.png') });
  const fold = page.locator('.ccn-fold').first(); await page.goto('https://claude.ai/code/' + C); await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: B, name: 'Mobile app' }, { id: C, name: 'Website' }]);
  await fold.click(); ok(await until(async () => /^Backend needs you: /.test(await text(SID))), 'a folded group still says who is waiting'); await fold.click();

  const card = page.locator('#claude-code-notes .card'), pop = page.locator('#claude-code-notes-menu .menu'), use = card.locator('.usage'); await use.waitFor();
  ok(await use.innerText() === '82%' && /high/.test(await use.getAttribute('class')), 'the notes show how full the plan is');
  await use.click(); await pop.waitFor(); const t = await pop.innerText();
  ok(/5 hours[\s\S]*back at[\s\S]*82%[\s\S]*Week[\s\S]*41%/.test(t) && /Shop \(master\)/.test(t) && /mailer program/.test(t), 'and, on a click, both windows and who used them');
  if (shots) await page.screenshot({ path: path.join(shots, 'usage.png') });
  await pop.locator('[data-span=seven_day]').click(); await pop.locator('[data-span=seven_day][aria-pressed=true]').waitFor(); ok(true, 'the week has its own list');
  // a long conversation: when it will be compacted, doing it now, and what came of it
  await page.keyboard.press('Escape'); await say(C, { state: 'idle', since: now, said: 'landing page published', compactsAt: now + 12 * 60000 });
  await as(C)('/sheet', 'PUT', { text: '# The website; now on the landing page' });
  const sheets = card.locator('.sheets'); await until(async () => { await sheets.click(); if (await pop.count() && /compacts itself at/.test(await pop.innerText())) return true; await page.keyboard.press('Escape'); await page.waitForTimeout(800); return false; });
  ok(/182k long\. If nobody uses it, it compacts itself at \d/.test(await pop.innerText()), 'the sheet says how long the conversation is and when it is compacted');
  if (shots) await page.screenshot({ path: path.join(shots, 'compact.png') });
  await pop.locator('.now').click();
  let told; await until(async () => (told = await say(C, { state: 'idle', said: 'x' })).compact); ok(told.compact === true && !(await say(C, { state: 'idle' })).compact, '"Compact now" reaches the session, once');
  await say(C, { state: 'idle', said: 'landing page published', compacted: { at: now - 3 * 60000, from: 298000 } });
  ok(await until(async () => /^Compacted, it was 298k, now 182k · \d min$/.test(await text(C))), 'and the list says what came of it: ' + await text(C));
  await say(C, { state: 'idle', compacted: { at: now - 60000, from: 298000, why: 'the sheet was not written' } });
  ok(await until(async () => /^Not compacted: the sheet was not written/.test(await text(C))), 'or why it was not: ' + await text(C));
  await say(C, limits(97, now - 500, now - 10)); ok((await usage()).windows.find((w) => w.kind === 'five_hour').percent === 0, 'once a window is over it is not shown as full');
  clearInterval(beat);
});
