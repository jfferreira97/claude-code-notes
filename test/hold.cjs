// A note that waits for a certain time: not over, nothing for the person to do, and back at work by itself when the time comes.
const path = require('path'), shots = process.env.SHOTS, B = 'session_e2eApi';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID }) => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 7000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await nap(100); } return false; };
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop' }, { id: B, name: 'Backend API' }] });
  const m = as(SID), b = as(B), one = async (id) => (await m('/notes')).find((n) => n.id === id), inbox = async () => (await b('/inbox?tokens=1000')).map((n) => n.id).join();
  const state = (id, state, text, more) => raw(`/s/${B}/notes/${id}/state`, 'POST', { state, text, ...more }), at = (ms) => new Date(Date.now() + ms).toISOString();
  const send = (text, more) => m('/notes', 'POST', { text, by: 'person', to: B, ...more });
  await inbox(); const timer = setInterval(inbox, 4000);

  const n = await send('Compare the two searches for a day, then switch'), next = await send('Announce the new search', { after: true });
  await state(n.id, 'working');
  for (const [more, why] of [[{}, 'no time'], [{ until: 'tomorrow' }, 'words for a time'], [{ until: at(-1000) }, 'a time that has passed'], [{ until: at(90 * 86400e3) }, 'a time too far away']]) ok((await state(n.id, 'waiting', 'x', more)).status === 400 && (await one(n.id)).sent.state === 'working', 'refused: ' + why);
  ok((await state(n.id, 'waiting', '', { until: at(9e5) })).status === 400, 'refused: without saying what it waits for');
  await state(n.id, 'waiting', 'The test ends then.', { until: at(26 * 3600e3) });
  ok((await one(n.id)).sent.state === 'waiting' && await inbox() === '', 'it waits, and the session is left alone');
  const held = (await one(next.id)).sent; ok(held.held && held.state === 'sent', 'the note that comes after it is not started and not given up');
  const free = await send('Something else'); ok(await inbox() === free.id && (await one(free.id)).sent.before === 1, 'other notes go on: only the one that was sent counts as before it, not the one that waits');
  await state(free.id, 'done', 'ok', { checked: 'x' });

  const page = await ctx.newPage(); page.setDefaultTimeout(8000); await page.goto('https://claude.ai/code/' + SID);
  const li = (id) => page.locator(`li[data-id="${id}"]`), words = (id) => li(id).innerText(), colour = (id) => li(id).locator('.st').first().evaluate((e) => getComputedStyle(e).color);
  await li(n.id).waitFor();
  ok(/waits until \d.*, then goes on by itself/.test(await words(n.id)), 'the note says until when, and that it goes on by itself');
  const bad = await send('Broken'); await state(bad.id, 'notdone', 'It failed.'); const q = await send('Asked'); await state(q.id, 'question', 'Blue or green?'); await li(q.id).waitFor(); await until(async () => /stopped until/.test(await words(q.id)));
  const [grey, red, amber] = [await colour(n.id), await colour(bad.id), await colour(q.id)]; ok(new Set([grey, red, amber]).size === 3, 'neither red nor amber');

  // answered while it waits
  await li(n.id).locator('.more').click(); await li(n.id).locator('.reply').fill('Switch now'); await li(n.id).locator('.reply').press('Enter');
  ok(await until(async () => (await one(n.id)).sent.state === 'sent') && !(await one(n.id)).sent.until && (await inbox()).includes(n.id), 'the person can have it go on at once');
  ok(await until(async () => /The test ends then/.test(await words(n.id)) && /you: Switch now/.test(await words(n.id))), 'the last answer stays in sight with what the person said after it');

  // its time comes
  await state(n.id, 'waiting', 'Half an hour more.', { until: at(1500) }); ok(!(await inbox()).includes(n.id), 'not before its time');
  await nap(1700); const back = (await b('/inbox')).find((x) => x.id === n.id); ok(back?.sent.until && back.sent.state === 'waiting', 'when its time comes the session gets it again, and is told why');
  await state(n.id, 'received'); await state(n.id, 'working'); ok(!(await one(n.id)).sent.until && !(await inbox()).includes(n.id), 'once');
  await state(n.id, 'done', 'Switched.', { checked: 'both answered the same' }); ok((await inbox()).includes(next.id), 'done: the one after it starts');

  // only the last answer
  ok(await until(async () => /Switched/.test(await words(n.id))) && !/Half an hour|The test ends/.test(await words(n.id)) && /Show 3 earlier/.test(await words(n.id)), 'only the last answer is shown');
  await li(n.id).locator('.old.lnk').click(); ok(/The test ends[^]*Switch now[^]*Half an hour[^]*Switched/.test(await words(n.id)), 'the ones before it are a click away, in order');
  await li(n.id).locator('.old.lnk').click(); ok(!/Half an hour/.test(await words(n.id)), 'and fold again');

  // closed while others wait for it
  const c = await send('Wait'), d = await send('After it', { after: true }); await state(c.id, 'waiting', 'x', { until: at(9e5) }); await m(`/notes/${c.id}?by=person`, 'DELETE');
  ok((await one(d.id)).sent.held && (await one(c.id)).sent.cancel, 'closed while it waits: called off, and the one after it is held until the session has answered (test/cancel.cjs)');
  await m(`/notes/${c.id}?by=person`, 'DELETE'); ok((await one(d.id)).sent.state === 'notdone', 'closed again: the one after it says that it was not started');
  clearInterval(timer);
});
