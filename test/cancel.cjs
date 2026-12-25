// Calling off what waits for its time: it stops at once, its session answers what is given up (or asks first), and nothing disappears.
const path = require('path'), shots = process.env.SHOTS, B = 'session_e2eApi';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SERVER, SID }) => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 7000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn()) return true; await nap(100); } return false; };
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop' }, { id: B, name: 'Backend API' }] });
  const m = as(SID), b = as(B), one = async (id) => (await m('/notes')).find((n) => n.id === id), inbox = async () => (await b('/inbox?tokens=1000')).map((n) => n.id).join();
  const state = (id, state, text, more) => raw(`/s/${B}/notes/${id}/state`, 'POST', { state, text, ...more }), at = (ms) => new Date(Date.now() + ms).toISOString(), DAY = 26 * 3600e3;
  const send = (text, more) => m('/notes', 'POST', { text, by: 'person', to: B, ...more }), last = (n) => n.sent.thread.at(-1);
  const planned = (text, ms = DAY, more) => b('/notes', 'POST', { text, by: 'claude', until: at(ms), why: 'Whether the new search replaces the old one', plan: 'node compare.js, then read out.txt', ...more });
  await inbox(); let timer = setInterval(inbox, 4000);

  // ---- a session plans something by itself: a note
  for (const [u, why] of [['tomorrow', 'words for a time'], [at(-1000), 'a time that has passed'], [at(90 * 86400e3), 'a time too far away']]) ok((await raw(`/s/${B}/notes`, 'POST', { text: 'x', until: u })).status === 400, 'refused: ' + why);
  const a = await planned('Look at the comparison of the two searches');
  ok(a.sent.state === 'waiting' && a.sent.to === B && a.why && a.plan && await inbox() === '', 'what a session plans for later is a note of its own that waits, with what it is for and its plan');
  const page = await ctx.newPage(); page.setDefaultTimeout(8000); await page.goto('https://claude.ai/code/' + SID);
  const li = (id) => page.locator(`li[data-id="${id}"]`), words = (id) => li(id).innerText(), has = (id, re) => until(async () => re.test(await words(id))), colour = (id) => li(id).evaluate((e) => getComputedStyle(e, '::before').backgroundColor);
  await li(a.id).waitFor();
  ok(/waits until/.test(await words(a.id)) && /What for: Whether the new search/.test(await words(a.id)), 'on the page of the other sessions too, with what it is for');
  ok(!/compare\.js/.test(await words(a.id)), 'the plan is folded'); await li(a.id).locator('.plan').click(); ok(/Plan: node compare\.js/.test(await words(a.id)), 'and a click opens it'); await li(a.id).locator('.plan').click(); ok(!/compare\.js/.test(await words(a.id)), 'and folds it');
  ok((await raw(`/s/${B}/notes/${a.id}?by=claude`, 'DELETE')).status === 409 && (await one(a.id)).sent.state === 'waiting', 'a session cannot take it away without a word');
  ok((await state(a.id, 'cancelled', 'gone')).status === 400 && (await one(a.id)).sent.state === 'waiting', 'nor call it off by itself');

  // ---- the person closes it
  const next = await send('Announce the new search', { after: true }); await li(next.id).waitFor(); ok(await has(next.id, /waiting until #/), 'another note waits for it');
  await li(a.id).hover(); await li(a.id).locator('.x').click(); await li(a.id).locator('.callo').waitFor();
  ok(/Cancel what was set for/.test(await words(a.id)) && new RegExp('Not started either: #' + next.id).test(await words(a.id)), 'closing it asks first, and names the note that falls with it');
  if (shots) await page.screenshot({ path: path.join(shots, 'cancel-ask.png') });
  await li(a.id).locator('.reason').fill('We keep the old'); await nap(6500); ok(await li(a.id).locator('.reason').inputValue() === 'We keep the old', 'what is being typed survives the notes being read again');
  await li(a.id).locator('.keep').click(); ok(!await li(a.id).locator('.callo').count() && (await one(a.id)).sent.state === 'waiting' && (await one(a.id)).sent.until === a.sent.until, 'Keep it: nothing changed');
  await li(a.id).locator('.off1').click(); ok(await li(a.id).locator('.reason').inputValue() === '', 'and it starts empty the next time'); await li(a.id).locator('.reason').press('Escape'); ok(!await li(a.id).locator('.callo').count(), 'Escape keeps it too');
  await li(a.id).locator('.off1').click(); await li(a.id).locator('.reason').fill('We keep the old search anyway'); await li(a.id).locator('.callit').click();
  ok(await until(async () => (await one(a.id)).sent.state === 'sent'), 'Cancel it: it does not happen any more');
  let n = await one(a.id); ok(!n.sent.until && n.sent.cancel.until === a.sent.until && last(n).cancel && last(n).text === 'We keep the old search anyway' && await inbox() === a.id, 'and the session has it at once, with the reason and the time it was set for');
  ok(await has(a.id, /cancelling, its session answers/) && /you: cancel it\. We keep the old search anyway/.test(await words(a.id)), 'the note says so');
  ok((await one(next.id)).sent.state === 'sent' && (await one(next.id)).sent.held, 'what waited for it is still held while they talk about it');

  // ---- the session asks first, the person keeps it
  await state(a.id, 'received'); await state(a.id, 'working'); await state(a.id, 'question', 'Without it nobody knows if the new one loses results.', { choices: ['Cancel it anyway', 'Keep it as it was'] });
  ok(await has(a.id, /loses results/) && await li(a.id).locator('[data-say]').count() === 2 && (await one(a.id)).sent.cancel, 'the session asks before it lets go: what is lost, and two buttons');
  if (shots) await page.screenshot({ path: path.join(shots, 'cancel-question.png') });
  await li(a.id).locator('[data-say="Keep it as it was"]').click(); ok(await until(async () => (await inbox()) === a.id), 'the answer goes back to it');
  ok(await until(async () => !await li(a.id).locator('[data-say]').count() && !/stopped until|cancelling/.test(await words(a.id))), 'and the note does not go on saying that it is being cancelled');
  await state(a.id, 'waiting', 'Kept, for the same time.', { until: a.sent.until }); n = await one(a.id);
  ok(n.sent.state === 'waiting' && !n.sent.cancel && n.why === a.why && n.plan === a.plan && n.sent.until === a.sent.until, 'kept: it waits as before, with what it is for');

  // ---- cancelled for good
  await until(async () => /Kept, for the same/.test(await words(a.id))); await li(a.id).locator('.off1').click(); await li(a.id).locator('.reason').press('Enter'); ok(await until(async () => (await one(a.id)).sent.state === 'sent') && last(await one(a.id)).text === '', 'no reason is needed; Enter does it');
  await state(a.id, 'working'); ok((await state(a.id, 'cancelled', '')).status === 400, 'the session has to say what is given up');
  await state(a.id, 'cancelled', 'Stopped. The old search stays.'); n = await one(a.id);
  ok(n.sent.state === 'notdone' && n.sent.cancel.over && await has(a.id, /cancelled/) && /The old search stays/.test(await words(a.id)) && !/not done/.test(await words(a.id)), 'then it says cancelled, and not that something failed');
  ok(/Not started: it waited for #\w+, which was cancelled/.test(last(await one(next.id)).text) && await has(next.id, /API · cancelled/), 'and the one after it is not started, says why, and is cancelled too, not failed');
  const bad = await send('Broken'); await state(bad.id, 'notdone', 'It failed.'); const good = await send('Fine'); await state(good.id, 'done', 'ok', { checked: 'x' }); const kept = await m('/notes', 'POST', { text: 'some day', by: 'person' }); const w = await planned('Another look'); for (const x of [bad, good, kept, w]) await li(x.id).waitFor(); await has(good.id, /done/); await has(bad.id, /not done/);
  ok(new Set(await Promise.all([a, bad, good, kept, w].map((x) => colour(x.id)))).size === 5, 'with a colour of its own');
  if (shots) await page.screenshot({ path: path.join(shots, 'cancel-over.png') });
  await li(a.id).hover(); await li(a.id).locator('.x').click(); await li(a.id).locator('.yes').click(); ok(await until(async () => !(await one(a.id)), 9000), 'closed like any other note once it is over');

  // ---- wanted after all
  await m(`/notes/${w.id}/cancel`, 'POST', { text: 'no' }); await state(w.id, 'cancelled', 'Stopped.'); await m(`/notes/${w.id}/answer`, 'POST', { text: 'do it after all' }); n = await one(w.id);
  ok(n.sent.state === 'sent' && !n.sent.cancel && await inbox() === w.id, 'an answer in a cancelled note has it go on'); await state(w.id, 'done', 'Same results.', { decided: 'The new one replaces it.', checked: '400 searches' });
  ok(await has(w.id, /Same results\.[^]*Decided: The new one replaces it\.[^]*Checked: 400 searches/) && /What for: Whether/.test(await words(w.id)), 'done: what it was for, what happened, what was decided, how it was checked');
  if (shots) await page.screenshot({ path: path.join(shots, 'cancel-done.png') });

  // ---- by hand: slid to the left
  const s = await planned('Slide me'); await li(s.id).waitFor(); await li(s.id).scrollIntoViewIfNeeded(); const box = await li(s.id).locator('.txt').boundingBox();
  await page.mouse.move(box.x + 150, box.y + 6); await page.mouse.down(); await page.mouse.move(box.x + 100, box.y + 6, { steps: 4 }); await page.mouse.move(box.x - 40, box.y + 6, { steps: 8 });
  ok(/Cancel/.test(await page.locator('.under .lb').innerText()), 'slid to the left it says Cancel'); await page.mouse.up();
  ok(await until(async () => await li(s.id).locator('.callo').count() === 1) && (await one(s.id)).sent.state === 'waiting', 'and it asks too: nothing is gone yet'); await li(s.id).locator('.keep').click();

  // ---- the ways round it
  const old = await planned('Closed by an extension from before'); let r = await (await raw(`/s/${SID}/notes/${old.id}?by=person`, 'DELETE')).json();
  ok(r.cancelled && (await one(old.id)).sent.cancel && (await inbox()).includes(old.id), 'closed by an older extension: it is cancelled and answered too, not gone without a word');
  await raw(`/s/${SID}/notes/${old.id}?by=person`, 'DELETE'); ok(!(await one(old.id)) && !(await inbox()).includes(old.id), 'closed a second time, while its session has not answered: gone for good');
  ok((await raw(`/s/${SID}/notes/${good.id}/cancel`, 'POST', {})).status === 409, 'only what waits for its time can be called off');
  const soon = await planned('Soon', 1500); await m(`/notes/${soon.id}/cancel`, 'POST', { text: 'no need' }); await nap(1800); n = (await b('/inbox')).find((x) => x.id === soon.id);
  ok(n?.sent.cancel && !n.sent.until, 'when its time passes after that, the session still has it as cancelled, not as due');
  await state(soon.id, 'working'); await state(soon.id, 'notdone', '(the turn ended with an error)'); ok(await until(async () => /not done/.test(await words(soon.id))), 'a session that breaks off while it answers says not done, not cancelled');
  const job = await send('Do it now'); ok((await state(job.id, 'cancelled', 'x')).status === 400, 'a session cannot call off a note the person sent');
  const mv = await planned('Moved to another session'); await m(`/notes/${mv.id}/send`, 'POST', { to: SID, by: 'person' }); n = await one(mv.id); ok(n.sent.to === SID && n.why && n.plan && !n.sent.until, 'sent to another session it takes along what it is for and the plan');

  // ---- its line in the list, and its session offline
  for (const x of [job, next, mv, soon]) await raw(`/s/${SID}/notes/${x.id}?by=person`, 'DELETE'); await nap(20);
  const spoke = { spoke: 0 }; await b('/status', 'POST', { state: 'working', since: Date.now(), ...spoke }); const c = await planned('Third look'); await m(`/notes/${c.id}/cancel`, 'POST', {}); await state(c.id, 'cancelled', 'Stopped.'); await nap(20); await b('/status', 'POST', { state: 'idle', since: Date.now(), from: Date.now() - 1000, said: 'x', ...spoke });
  const line = () => page.evaluate((id) => document.querySelector(`.dframe-sidebar a[href="/code/${id}"]`)?.getAttribute('data-ccn-line'), B); await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop' }, { id: B, name: 'Backend API' }]);
  await inbox(); ok(await until(async () => /^Cancelled.*Third look/.test(await line() || '')), 'under the name of the session: ' + await line());
  const off = await planned('While it is away'); clearInterval(timer); await m(`/notes/${off.id}/cancel`, 'POST', {}); await li(off.id).waitFor(); ok(await until(async () => /cancelled, the session answers when it is back/.test(await words(off.id)), 30000), 'offline: the note says it is cancelled, and that the answer comes later');

  // ---- the phone page is the same card
  await inbox(); timer = setInterval(inbox, 4000); const p = await planned('On the phone'); const ph = await ctx.newPage(); ph.setDefaultTimeout(8000); await ph.setViewportSize({ width: 390, height: 844 }); await ph.goto(SERVER + '/code/' + SID); const pl = ph.locator(`li[data-id="${p.id}"]`); await pl.waitFor();
  await pl.locator('.off1').click(); await pl.locator('.reason').fill('not now'); if (shots) await ph.screenshot({ path: path.join(shots, 'cancel-phone.png') }); await pl.locator('.callit').click();
  ok(await until(async () => last(await one(p.id)).text === 'not now' && (await one(p.id)).sent.state === 'sent'), 'on the phone page too');
  clearInterval(timer);
});
