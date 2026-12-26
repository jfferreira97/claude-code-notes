// The sheet of a session; forks: opened on purpose, given a note, closed on purpose; notes that wait for one another.
const path = require('path'), shots = process.env.SHOTS;
const A = 'session_e2eA', B = 'session_e2eB', F1 = 'session_e2eFork1';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID, opened }) => {
  const json = async (r) => (await r).json(), sessions = async () => (await json(raw('/groups')))[0]?.sessions || [];
  const until = async (fn, ms = 7000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: B, name: 'Mobile app' }] });

  // ---- the sheet
  ok((await as(A)('/sheet')).at === null, 'no sheet at first');
  await as(A)('/sheet', 'PUT', { text: '# The API of the shop; now on the new checkout\n\nWanted: "never lose an order".' });
  const s = await as(A)('/sheet');
  ok(s.text.startsWith('# The API') && s.at && s.name === 'Backend', 'a session keeps its sheet');
  const long = await raw(`/s/${A}/sheet`, 'PUT', { text: 'x'.repeat(8001) });
  ok(long.status === 400 && (await as(A)('/sheet')).text === s.text, 'one that is too long is refused, not cut');

  // ---- notes that wait
  const n1 = await as(SID)('/notes', 'POST', { text: 'one', to: B, by: 'person' }), n2 = await as(SID)('/notes', 'POST', { text: 'two', to: B, after: true, by: 'person' }), n3 = await as(SID)('/notes', 'POST', { text: 'three', to: B, by: 'person' });
  const ids = async (sid) => (await as(sid)('/inbox')).map((n) => n.id).join();
  ok(await ids(B) === [n1.id, n3.id].join(), 'a note sent "after" another is held back, the others are not');
  const see = async (id) => (await as(SID)('/notes')).find((n) => n.id === id).sent;
  ok((await see(n2.id)).held && (await see(n3.id)).before === 2, 'the page is told what waits, and how many are before');
  await as(B)(`/notes/${n1.id}/state`, 'POST', { state: 'question', text: 'Which one?' });
  ok(!(await ids(B)).includes(n2.id), 'a question keeps it waiting');
  await as(SID)(`/notes/${n1.id}/answer`, 'POST', { text: 'the first' });
  await as(B)(`/notes/${n1.id}/state`, 'POST', { state: 'notdone', text: 'No access.' });
  const stopped = await see(n2.id);
  ok(stopped.state === 'notdone' && stopped.thread.at(-1).text.includes('#' + n1.id), 'if the first is not done the second is not started, and says why');
  await as(SID)(`/notes/${n3.id}/send`, 'POST', { to: B }); const n4 = await as(SID)('/notes', 'POST', { text: 'four', to: B, after: true });
  await as(B)(`/notes/${n3.id}/state`, 'POST', { state: 'done', text: 'ok' });
  ok(await ids(B) === n4.id, 'if it is done the next one goes');
  for (const n of [n1, n2, n3, n4]) await as(SID)('/notes/' + n.id + '?by=claude', 'DELETE');

  // ---- and for the note of another session
  const send = (text, to, after) => as(SID)('/notes', 'POST', { text, to, after, by: 'person' }), set = (sid, n, state, text, checked) => as(sid)(`/notes/${n.id}/state`, 'POST', { state, text, checked });
  const p1 = await send('the refunds', A), p2 = await send('answer the customer', B, true), p3 = await send('tell the others', A, true);
  ok(await ids(B) === '' && (await see(p2.id)).after === p1.id, 'a note can wait for the one another session has');
  ok((await see(p3.id)).after === p2.id, 'the one before is the last one sent, also when the session has another of its own');
  await set(A, p1, 'done', 'All 14.', 'compared with the list of the bank');
  ok(await ids(B) === p2.id && (await see(p1.id)).thread.at(-1).checked.startsWith('compared'), 'it goes when that is done; how it was checked is kept');
  await set(B, p2, 'working'); const p4 = await send('close the case', A, true);
  await as(SID)('/notes/' + p3.id + '?by=claude', 'DELETE'); await as(SID)(`/notes/${p4.id}/send`, 'POST', { to: A, after: true });
  ok((await see(p4.id)).after === p2.id, 'without one of its own, the last one of the group');
  const p5 = await send('and archive it', A, true);
  await as(SID)('/notes/' + p2.id, 'DELETE');
  const st4 = await see(p4.id), st5 = await see(p5.id);
  ok(st4.state === 'notdone' && st4.thread.at(-1).text.includes('closed before it was done') && st5.state === 'notdone' && await ids(A) === '', 'closing an unfinished note does not let go of the ones that wait for it');
  await as(SID)(`/notes/${p4.id}/answer`, 'POST', { text: 'Do it anyway' });
  ok(await ids(A) === p4.id, 'an answer to one that was not started starts it');
  await as(SID)(`/notes/${p5.id}/send`, 'POST', { to: B }); await as(SID)(`/notes/${p4.id}/send`, 'POST', { to: A, after: true });
  const c5 = await see(p5.id), c4 = await see(p4.id); ok(!(c4.after === p5.id && c5.after === p4.id), 'two notes never wait for each other');
  { const was = (await as(SID)('/notes')).map((n) => n.id), want = [...was].reverse(); await raw(`/s/${B}/notes`, 'PUT', { order: [...want, 'nothere'] }); const got = await as(SID)('/notes'); ok(want.every((id, i) => got.find((n) => n.id === id).pos === i) && (await raw(`/s/${B}/notes`, 'PUT', {})).status === 400, 'the order the person gave the notes is kept, for the whole group'); }
  for (const n of [p1, p4, p5]) await as(SID)('/notes/' + n.id + '?by=claude', 'DELETE');

  // ---- a fork, from the page
  const page = await ctx.newPage();
  await page.goto('https://claude.ai/code/' + A);
  await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: B, name: 'Mobile app' }]);
  const card = page.locator('#claude-code-notes .card'), pop = page.locator('#claude-code-notes-menu .menu'); await card.waitFor();
  await card.locator('.add textarea').fill('Rename a button'); await card.locator('.add .go').click();
  ok(await pop.locator('button').last().getAttribute('data-fork') === '1' && !await pop.locator('.big').count(), 'a short note can go to a fork, last in the list');
  await page.keyboard.press('Escape');
  await card.locator('.add textarea').fill('Move the whole checkout to the new payment service. '.repeat(12)); await card.locator('.add .go').click();
  ok(await pop.locator('button').first().getAttribute('data-fork') === '1' && await pop.locator('.big').isVisible(), 'for a long one the fork is suggested first');
  if (shots) await page.screenshot({ path: path.join(shots, 'suggest.png') });
  await pop.locator('[data-fork]').click();
  await pop.getByText('under Backend').waitFor();
  ok(/starts from the sheet, written just now/.test(await pop.innerText()) && !opened().length, 'it says what will open and from what, and opens nothing yet');
  if (shots) await page.screenshot({ path: path.join(shots, 'confirm.png') });
  await pop.locator('.what').evaluate((el) => { el.textContent = 'More than it had when it opened. '.repeat(30); }); await page.waitForTimeout(150);
  ok(await pop.evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), 'the box stays inside the window when its text grows');
  await pop.locator('.cancel').click();
  ok(!opened().length && (await sessions()).length === 3 && await card.locator('.add textarea').inputValue() !== '', 'Cancel opens nothing and keeps the text');
  await card.locator('.add .go').click(); await pop.locator('[data-fork]').click(); await pop.locator('.do').click();
  await card.getByText('opening the fork…').waitFor();
  ok(true, 'the note says the fork is opening');
  ok(await until(async () => (await sessions()).some((x) => x.id === F1 && x.fork.of === A && !x.opening)), 'the fork joins the group');
  ok(opened()[0] === `open|${A}|1|Move the whole checkout to the new|` && (await sessions()).map((x) => x.id).join() === [SID, A, F1, B].join(), 'beside the session it came from');
  const [job] = await as(F1)('/inbox');
  ok(job?.text.startsWith('Move the whole checkout'), 'and has the note in its inbox');
  ok((await as(F1)('/sheet')).text === s.text, 'it reads the sheet of the session it came from');
  ok((await raw(`/s/${F1}/sheet`, 'PUT', { text: 'mine' })).status === 409, 'it cannot replace that sheet');
  await as(F1)('/sheet', 'POST', { text: 'The checkout uses the new payment service.' });
  ok(/## From the forks\n- .*Move the whole checkout to the new: The checkout uses/.test((await as(A)('/sheet')).text) && (await as(A)('/events?after=0')).events.some((e) => e.kind === 'news'), 'but adds a line to it, and the session hears of it');

  await page.evaluate((x) => { sessions.splice(2, 0, x); render(); }, { id: F1, name: 'Move the whole checkout to the new', inset: 33 }); await page.waitForTimeout(5300);
  const x = async (id) => (await page.locator(`[data-row-key="code:${id}"] a > *`).first().boundingBox()).x;
  ok(await x(F1) > await x(A) && await x(A) > await x(SID), 'in the list it sits one step under its session');
  const F2 = 'session_e2eFork2', left = async (id) => Math.round(await x(id) - await x(A));
  ok(await left(F1) === 20, 'by our own step, also where the page sets it in by itself: ' + await left(F1));
  if (shots) await page.screenshot({ path: path.join(shots, 'tree.png') });
  const [g] = await json(raw('/groups'));
  await raw('/groups/' + g.id, 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop (master)' }, { id: B, name: 'Mobile app' }, { id: A, name: 'Backend' }] });
  ok((await sessions()).find((y) => y.id === F1)?.fork?.n === 1 && (await raw('/groups/' + g.id, 'DELETE')).status === 409, 'editing the group keeps the fork, and the group cannot go while one is open');

  // a second one takes the next number, a third is refused
  await as(A)('/forks', 'POST', { name: 'Backend' });
  ok(await until(async () => (await sessions()).some((y) => y.id === F2 && y.name === 'Backend fork 2')), 'one without a note is called after its session, with the next number');
  await page.evaluate((x) => { sessions.push(x); render(); }, { id: F2, name: 'Backend fork 2' }); await page.waitForTimeout(5300);
  const top = async (id) => (await page.locator(`[data-row-key="code:${id}"]`).first().boundingBox()).y, [ya, y1, y2] = [await top(A), await top(F1), await top(F2)];
  ok(ya < y1 && y1 < y2 && y2 - ya < 90 && await left(F2) === 20, 'two forks sit side by side under it, wherever the page lists them');
  if (shots) await page.screenshot({ path: path.join(shots, 'tree.png') });
  await card.locator('.add textarea').fill('A third job'); await card.locator('.add .go').click(); await pop.locator('[data-fork]').click(); await pop.locator('.do').click(); await pop.locator('.bad').waitFor();
  ok(/2 forks are open already/.test(await pop.locator('.bad').innerText()), 'no more than the machine takes, and it says so');
  await pop.locator('.cancel').click();

  // done: closing its last note leaves it open, only the person closes it
  await as(F1)(`/notes/${job.id}/state`, 'POST', { state: 'done', text: 'Moved.' });
  const li = card.locator(`li[data-id="${job.id}"]`); await li.getByText('done ✓').waitFor();
  await li.locator('.x').click();
  ok(await li.locator('.ask').isVisible() && !/fork/i.test(await li.locator('.ask').innerText()), 'closing its last note asks about the note only');
  await li.locator('.yes').click();
  ok(await until(async () => !(await as(SID)('/notes')).some((n) => n.id === job.id), 12000), 'the note goes'); await new Promise((r) => setTimeout(r, 2000));
  ok((await sessions()).some((y) => y.id === F1) && !opened().some((o) => o.startsWith('close|')), 'and the fork stays open');
  await raw(`/s/${F1}/forks`, 'DELETE'); ok(!(await sessions()).some((y) => y.id === F1) && opened().includes(`close|${A}|1|Move the whole checkout to the new|${F1}`), 'closed on purpose, it closes');
  // the person deletes the conversation of the other on claude.ai: its session's mod is asked about it, and closes it
  ok((await as(A)('/status', 'POST', { state: 'idle' })).forks.includes(F2), 'the mod is told which forks are not running');
  await raw(`/s/${F2}/forks`, 'DELETE'); ok((await sessions()).length === 3, 'and one that is gone from claude.ai is closed');

  // one made from claude.ai's own menu: started by itself, under the session it came from
  const own = 'session_e2eOwn', was = opened().length;
  await as(A)('/forks', 'POST', { adopt: own, name: 'Backend (fork)' }); await as(A)('/forks', 'POST', { adopt: own, name: 'Backend (fork)' });
  ok(await until(() => opened().length > was) && opened().slice(was).join() === `open|${A}|1|Backend (fork)|${own}`, 'a fork made from the menu of claude.ai is started, once: ' + opened().slice(was));
  ok((await sessions()).map((x) => x.id).join().includes(A + ',' + own), 'and goes under the session it came from');
  await new Promise((r) => setTimeout(r, 1500)); await raw(`/s/${own}/forks`, 'DELETE');
  ok(!(await sessions()).some((x) => x.id === own), 'and closes like any other');

  // one that does not open says so in the note
  require('fs').writeFileSync(opened.file + '.fail', '');
  const bad = await as(A)('/notes', 'POST', { text: 'another job', by: 'person' });
  await as(A)('/forks', 'POST', { note: bad.id });
  ok(await until(async () => (await as(A)('/notes')).find((y) => y.id === bad.id).sent?.state === 'notdone') && (await as(A)('/notes')).find((y) => y.id === bad.id).sent.thread.at(-1).text.includes('not enough memory') && (await sessions()).length === 3, 'one that does not open leaves no trace but the reason, in the note');
});
