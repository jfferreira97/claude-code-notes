// The sheet of a session; forks: opened on purpose, given a note, closed with it; notes that wait for one another.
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

  // ---- a fork, from the page
  const page = await ctx.newPage();
  await page.goto('https://claude.ai/code/' + A);
  await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop (master)' }, { id: A, name: 'Backend' }, { id: B, name: 'Mobile app' }]);
  const card = page.locator('#claude-code-notes .card'), pop = page.locator('#claude-code-notes-menu .menu'); await card.waitFor();
  await card.locator('.sheets').click();
  ok(/never lose an order/.test(await pop.locator('.sheet').innerText()), 'the sheet can be read on the page');
  if (shots) await page.screenshot({ path: path.join(shots, 'sheet.png') });
  await card.locator('.sheets').click();
  await card.locator('.add textarea').fill('Rename a button'); await card.locator('.add .go').click();
  ok(await pop.locator('button').last().getAttribute('data-fork') === '1' && !await pop.locator('.big').count(), 'a short note can go to a fork, last in the list');
  await page.keyboard.press('Escape');
  await card.locator('.add textarea').fill('Move the whole checkout to the new payment service. '.repeat(12)); await card.locator('.add .go').click();
  ok(await pop.locator('button').first().getAttribute('data-fork') === '1' && await pop.locator('.big').isVisible(), 'for a long one the fork is suggested first');
  if (shots) await page.screenshot({ path: path.join(shots, 'suggest.png') });
  await pop.locator('[data-fork]').click();
  await pop.getByText('Backend fork 1').waitFor();
  ok(/starts from the sheet, written just now/.test(await pop.innerText()) && !opened().length, 'it says what will open and from what, and opens nothing yet');
  if (shots) await page.screenshot({ path: path.join(shots, 'confirm.png') });
  await pop.locator('.cancel').click();
  ok(!opened().length && (await sessions()).length === 3 && await card.locator('.add textarea').inputValue() !== '', 'Cancel opens nothing and keeps the text');
  await card.locator('.add .go').click(); await pop.locator('[data-fork]').click(); await pop.locator('.do').click();
  await card.getByText('opening the fork…').waitFor();
  ok(true, 'the note says the fork is opening');
  ok(await until(async () => (await sessions()).some((x) => x.id === F1 && x.fork.of === A && !x.opening)), 'the fork joins the group');
  ok(opened()[0] === `open|${A}|1|Backend fork 1|` && (await sessions()).map((x) => x.id).join() === [SID, A, F1, B].join(), 'beside the session it came from');
  const [job] = await as(F1)('/inbox');
  ok(job?.text.startsWith('Move the whole checkout'), 'and has the note in its inbox');
  ok((await as(F1)('/sheet')).text === s.text, 'it reads the sheet of the session it came from');
  ok((await raw(`/s/${F1}/sheet`, 'PUT', { text: 'mine' })).status === 409, 'it cannot replace that sheet');
  await as(F1)('/sheet', 'POST', { text: 'The checkout uses the new payment service.' });
  ok(/## From the forks\n- .*Backend fork 1: The checkout uses/.test((await as(A)('/sheet')).text) && (await as(A)('/events?after=0')).events.some((e) => e.kind === 'news'), 'but adds a line to it, and the session hears of it');

  await page.evaluate((x) => { sessions.splice(2, 0, x); render(); }, { id: F1, name: 'Backend fork 1' }); await page.waitForTimeout(5300);
  const x = async (id) => (await page.locator(`[data-row-key="code:${id}"] a > *`).first().boundingBox()).x;
  ok(await x(F1) > await x(A) && await x(A) > await x(SID), 'in the list it sits one step under its session');
  if (shots) await page.screenshot({ path: path.join(shots, 'tree.png') });
  const [g] = await json(raw('/groups'));
  await raw('/groups/' + g.id, 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop (master)' }, { id: B, name: 'Mobile app' }, { id: A, name: 'Backend' }] });
  ok((await sessions()).find((y) => y.id === F1)?.fork?.n === 1 && (await raw('/groups/' + g.id, 'DELETE')).status === 409, 'editing the group keeps the fork, and the group cannot go while one is open');

  // a second one takes the next number, a third is refused
  await card.locator('.fork').click(); await pop.locator('[data-new]').click(); await pop.getByText('Backend fork 2').waitFor(); await pop.locator('.do').click();
  ok(await until(async () => (await sessions()).some((y) => y.id === 'session_e2eFork2')), 'a fork can be opened without a note, with the next number');
  await page.waitForTimeout(500);
  await card.locator('.fork').click(); await pop.locator('[data-new]').click(); await pop.locator('.do').click(); await pop.locator('.bad').waitFor();
  ok(/2 forks are open already/.test(await pop.locator('.bad').innerText()), 'no more than the machine takes, and it says so');
  await pop.locator('.cancel').click();

  // done: closing its note closes it
  await as(F1)(`/notes/${job.id}/state`, 'POST', { state: 'done', text: 'Moved.' });
  const li = card.locator(`li[data-id="${job.id}"]`); await li.getByText('done ✓').waitFor();
  await li.locator('.x').click();
  ok(await li.getByText('Close it and its fork?').isVisible(), 'closing its last note says the fork closes too');
  await li.locator('.yes').click();
  ok(await until(async () => !(await sessions()).some((y) => y.id === F1), 12000) && opened().includes(`close|${A}|1|Backend fork 1|${F1}`), 'and it does');
  await page.waitForTimeout(5300); // the page asks for the groups every 5 s
  await card.locator('.fork').click(); await pop.locator('[data-close]').click(); await pop.locator('.do').click();
  ok(await until(async () => (await sessions()).length === 3), 'a fork can be closed by hand');

  // one that does not open says so in the note
  require('fs').writeFileSync(opened.file + '.fail', '');
  const bad = await as(A)('/notes', 'POST', { text: 'another job', by: 'person' });
  await as(A)('/forks', 'POST', { note: bad.id });
  ok(await until(async () => (await as(A)('/notes')).find((y) => y.id === bad.id).sent?.state === 'notdone') && (await as(A)('/notes')).find((y) => y.id === bad.id).sent.thread.at(-1).text.includes('not enough memory') && (await sessions()).length === 3, 'one that does not open leaves no trace but the reason, in the note');
});
