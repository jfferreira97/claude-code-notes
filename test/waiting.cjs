// What waits for the person, in the list: until they answered it, and not longer.
const path = require('path'), shots = process.env.SHOTS;
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID }) => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, ms = 7000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await nap(100); } return false; };
  const names = ['Asked in the chat', 'Asked, then a round ran', 'Asked, you wrote back', 'Asked in a note', 'Answered in the note', 'Closed the note', 'Asked, round, you opened it', 'Another session answered', 'Two notes in a row', 'Asked in a note, then a round', 'Asked, another note closed', 'Asked, went offline', 'Asked, not started again yet', 'A choice to pick', 'Asked, then cleared', 'Asked, usage ran out', 'Two questions, one answered', 'Two questions, both answered', 'Asked, round, seen on the phone', 'Asked again, something else', 'Asked, you wrote during the round', 'Picked, at work again'];
  const S = names.map((name, i) => ({ id: 'session_wait' + String(i + 1).padStart(2, '0'), name })), id = (n) => S[n - 1].id;
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop (master)' }, ...S] });
  const spoke = {}, say = (n, b) => as(id(n))('/status', 'POST', { spoke: spoke[n] || 0, ...b });
  // a turn as the mod tells it: at work, then over, with claude.ai's summary of that turn alone
  const turn = async (n, during, { said, needs, person } = {}) => {
    const from = Date.now(); if (person) spoke[n] = from - 1;
    await say(n, { state: 'working', since: from }); await during?.(); await nap(15);
    const since = Date.now(); await say(n, { state: 'idle', since, from, said, needs }); await nap(15);
  };
  const note = (n, text) => as(id(n))('/notes', 'POST', { text, to: id(n), by: 'person' }), state = (n, x, state, text) => as(id(n))(`/notes/${x.id}/state`, 'POST', { state, text });
  const asks = { said: 'page ready', needs: 'blue or green?' }, round = { said: 'round finished, 52 checks passed' };
  const beat = async () => { for (const s of [{ id: SID }, ...S.filter((s) => s.id !== id(12))]) await as(s.id)('/inbox?tokens=1000').catch(() => {}); };
  await beat(); const timer = setInterval(beat, 4000);

  await turn(1, null, { ...asks, person: true });
  await turn(2, null, { ...asks, person: true }); await turn(2, null, round);
  await turn(3, null, { ...asks, person: true }); await turn(3, null, { said: 'button is green', person: true });
  let x = await note(4, 'Colour of the button'); await turn(4, () => state(4, x, 'question', 'Blue or green?'), { needs: 'answer "Blue or green?" in the note' });
  x = await note(5, 'Colour of the button'); await turn(5, () => state(5, x, 'question', 'Blue or green?'), { needs: 'answer "Blue or green?" in the note' });
  await as(id(5))(`/notes/${x.id}/answer`, 'POST', { text: 'green', by: 'person' }); await turn(5, () => state(5, x, 'done', 'green'), { said: 'note answered' });
  x = await note(6, 'Shape of the button'); await turn(6, () => state(6, x, 'question', 'Round or square?'), { needs: 'answer "Round or square?" in the note' });
  await as(id(6))('/notes/' + x.id, 'DELETE');
  await turn(7, null, { ...asks, person: true }); await turn(7, null, round);
  await turn(8, null, { ...asks, person: true }); await turn(8, null, { said: 'another session says green' });
  x = await note(9, 'First job'); await turn(9, () => state(9, x, 'done', 'ok')); await turn(9, null, { said: 'the second job, asked in the chat', person: true });
  x = await note(10, 'Colour of the button'); await turn(10, () => state(10, x, 'question', 'Blue or green?'), { needs: 'answer in the note' }); await turn(10, null, round);
  x = await note(11, 'Tidy up'); await turn(11, () => state(11, x, 'done', 'ok')); await turn(11, null, { ...asks, person: true }); await as(id(11))('/notes/' + x.id, 'DELETE');
  await turn(12, null, { ...asks, person: true });
  for (const b of [{ state: 'idle', since: Date.now(), ...asks }]) await as(id(13))('/status', 'POST', b); // a session still on the mod from before

  await say(14, { state: 'working', since: Date.now(), said: 'x', blocked: 'Round or square?' });
  await turn(15, null, { ...asks, person: true }); spoke[15] = Date.now(); await say(15, { state: 'idle' });
  await turn(16, null, { ...asks, person: true }); await turn(16, null, round); await say(16, { state: 'stopped', since: Date.now(), until: Date.now() + 3600e3 });
  const two = { state: 'question', text: 'Two things', points: [{ text: 'Colour?', choices: ['Blue', 'Green'] }, { text: 'Size?', choices: ['Big', 'Small'] }] }, pick = (n, x, i, text) => as(id(n))(`/notes/${x.id}/point`, 'POST', { i, text });
  for (const n of [17, 18]) { x = await note(n, 'The button'); await turn(n, () => as(id(n))(`/notes/${x.id}/state`, 'POST', two), { needs: 'answer in the note' }); await pick(n, x, 0, 'Blue'); if (n === 18) { await pick(n, x, 1, 'Big'); await turn(n, () => state(n, x, 'done', 'made'), { said: 'made' }); } }
  await turn(19, null, { ...asks, person: true }); await turn(19, null, round); await say(19, { state: 'idle', since: Date.now(), ...round, read: true });
  await turn(20, null, { ...asks, person: true }); await turn(20, null, { said: 'x', needs: 'and which font?' });
  await turn(21, null, { ...asks, person: true }); await turn(21, () => { spoke[21] = Date.now(); }, { said: 'button is green' });
  await say(22, { state: 'working', since: Date.now(), blocked: 'Round or square?' }); await say(22, { state: 'working', since: Date.now(), said: 'drawing it' });

  const page = await ctx.newPage(); await page.setViewportSize({ width: 1100, height: 1250 }); await page.goto('https://claude.ai/code/' + SID);
  const all = [{ id: SID, name: 'Shop (master)' }, ...S]; await page.evaluate((x) => { sessions = x; render(); }, all);
  const text = (n) => page.locator(`.dframe-sidebar a[href="/code/${id(n)}"]`).first().getAttribute('data-ccn-line');
  await until(() => text(1)); await nap(600);
  const waits = 'Waiting for you · blue or green?', is = async (n, want, what) => { const t = await text(n), good = want instanceof RegExp ? want.test(t || '') : t === want; ok(good, `${n}. ${what}: ${t}`); };
  if (shots) await page.locator('.dframe-sidebar').screenshot({ path: path.join(shots, 'waiting.png') });
  await is(1, waits, 'asked in the conversation');
  await is(2, waits, 'a round on a schedule does not answer it');
  await is(3, 'Done · button is green', 'the person wrote back');
  await is(4, 'Waiting for you · Blue or green?', 'asked in a note');
  await is(5, 'Done · Colour of the button', 'answered in the note');
  await is(6, /^(Done.*|)$/, 'the note was closed, nothing waits');
  await is(7, waits, 'before the person opens it');
  await is(8, waits, 'another session does not answer for the person');
  await is(9, 'Done · the second job, asked in the chat', 'done names the last job, not the note before it');
  await is(10, 'Waiting for you · Blue or green?', 'a question in a note stays through a round');
  await is(11, waits, 'closing another note does not answer it');
  await is(12, waits, 'asked, and offline since');
  await is(13, waits, 'a session with the mod from before');
  await is(14, 'Waiting for you · Round or square?', 'stands still in the middle of its work until a choice is made');
  await is(15, /^(Done.*|)$/, 'cleared: the question went with the conversation');
  await is(16, waits, 'the usage ran out after it');
  await is(17, /^Waiting for you/, 'one of two answered');
  await is(18, 'Done · The button', 'both answered');
  await is(19, null, 'seen on another device after the round');
  await is(20, 'Waiting for you · and which font?', 'the newest question is the one shown');
  await is(21, 'Done · button is green', 'the person wrote while a round was running');
  await is(22, /^Working.*drawing it$/, 'the choice was made: at work again');
  const fold = page.locator('.ccn-fold').first(); await fold.click();
  ok(await until(async () => /Waiting for you/.test(await page.locator(`.dframe-sidebar a[href="/code/${SID}"]`).first().getAttribute('data-ccn-line') || '')), 'a folded group says that someone waits'); await fold.click(); await until(() => text(7));
  await page.locator(`.dframe-sidebar a[href="/code/${id(7)}"]`).first().click(); await page.mouse.move(500, 300);
  ok(await until(async () => await text(7) === null), '7. seen after the round, it does not stay on for ever: ' + await text(7));
  await page.locator(`.dframe-sidebar a[href="/code/${id(1)}"]`).first().click(); await page.mouse.move(520, 310); await nap(1500);
  await is(1, waits, 'only opened, with no other turn since: it still waits');
  await as(id(13))('/status', 'POST', { state: 'idle', since: Date.now(), said: 'x' }); ok(await until(async () => await text(13) !== waits), '13. and it goes with the next turn, as before');
  clearInterval(timer);
});
