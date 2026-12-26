// The small things: nothing that was written is lost, the list goes on while the person writes, an answer is seen to be taken, addresses
// are links, and a session opened for a note shows that note. On claude.ai and on the phone page, with a server that can go away.
const path = require('path'), shots = process.env.SHOTS, B = 'session_e2eB', C = 'session_e2eC';
require('./harness.cjs')(async ({ ctx, ok, raw, as, SID, SERVER }) => {
  const nap = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (fn, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await fn().catch(() => false)) return true; await nap(80); } return false; };
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop' }, { id: B, name: 'API' }, { id: C, name: 'Site' }] });
  const beat = () => Promise.all([SID, B, C].map((s) => as(s)('/inbox?tokens=1000'))); await beat(); const timer = setInterval(() => beat().catch(() => {}), 3000);
  const add = (text, more = {}, s = SID) => as(s)('/notes', 'POST', { text, by: 'claude', ...more }), all = () => as(SID)('/notes'), sw = ctx.serviceWorkers()[0];
  for (const what of process.argv[2] ? [process.argv[2]] : ['extension', 'app']) { // one of them alone: node test/comfort.cjs app
    const page = await ctx.newPage(), errs = [], app = what === 'app', say = (c, t) => ok(c, `${what}: ${t}`), url = (s) => (app ? SERVER : 'https://claude.ai') + '/code/' + s; page.on('pageerror', (e) => errs.push(e.message));
    let gone = false, slow = 0; // the server away, or far
    if (app) { await page.setViewportSize({ width: 372, height: 800 }); await page.route((u) => /^\/s\//.test(u.pathname), async (r) => { if (gone) return r.abort(); if (slow && r.request().method() !== 'GET') await nap(slow); return r.continue().catch(() => {}); }); }
    else await sw.evaluate(() => chrome.storage.local.set({ mode: 'left' }));
    const away = async (x) => { gone = x; if (!app) await sw.evaluate((s) => chrome.storage.sync.set({ server: s }), x ? 'http://127.0.0.1:9' : SERVER); };
    const host = page.locator('#claude-code-notes'), box = host.locator('.add textarea'), li = (n) => host.locator(`li[data-id="${n.id}"]`), go = async (s) => { await page.goto(url(s)); if (!app) await page.evaluate((x) => { sessions = x; render(); }, [{ id: SID, name: 'Shop' }, { id: B, name: 'API' }, { id: C, name: 'Site' }]); await box.waitFor(); };
    const there = async (t) => (await all()).filter((n) => n.text === t).length;
    const first = await add('one of ' + what); await go(SID); await li(first).waitFor();

    // ---- the server is away: what was written stays
    const text = `written on the bus (${what})`; await away(true); await box.click(); await page.keyboard.type(text); await page.keyboard.press('Enter');
    say(await until(async () => await box.inputValue() === text && await host.locator('.err').count() === 1), 'a note that could not be saved is back in the box, and it says why');
    await away(false); await box.click(); await page.keyboard.press('Enter'); say(await until(async () => await there(text) === 1 && await box.inputValue() === ''), 'and the next Enter saves it, once');
    await box.click(); await page.keyboard.type('fast 1 ' + what); await page.keyboard.press('Enter'); await page.keyboard.type('fast 2 ' + what); await page.keyboard.press('Enter');
    say(await until(async () => await there('fast 1 ' + what) === 1 && await there('fast 2 ' + what) === 1), 'two in a row, without waiting, are both there');
    await box.blur(); await li(first).locator('.txt').dblclick(); await page.keyboard.press('End'); await page.keyboard.type(', changed'); await away(true); await page.keyboard.press('Enter');
    say(await until(async () => await li(first).locator('.txt[contenteditable]').count() === 1 && /, changed$/.test(await li(first).locator('.txt').innerText())), 'an edit that could not be saved is open again, with what was written');
    await away(false); await li(first).locator('.txt').press('Enter'); say(await until(async () => await there(`one of ${what}, changed`) === 1), 'and saves then');

    // ---- the list goes on while the cursor is in a box
    await box.click(); await page.keyboard.type('half a no'); const late1 = await add('came while writing ' + what);
    say(await until(async () => await li(late1).count() === 1) && await box.evaluate((x) => x.getRootNode().activeElement === x && x.value === 'half a no' && x.selectionStart === 9), 'a new note shows while another is being written, and the cursor stays');
    const q = await add('Which colour? ' + what, { ask: true, choices: ['Blue', 'Green'] }), own = li(q).locator('.own-t'); await own.waitFor(); await own.click(); await page.keyboard.type('neither, r'); await own.evaluate((x) => { x.kept = 1; });
    const late2 = await add('came while answering ' + what, { ask: true }); say(await until(async () => await li(late2).count() === 1) && await own.evaluate((x) => x.kept === 1 && x.getRootNode().activeElement === x && x.value === 'neither, r'), 'also while an answer is, and its box is never replaced');
    await page.keyboard.type('ed'); say(await own.inputValue() === 'neither, red', 'the typing goes on where it was');
    if (shots) await host.screenshot({ path: path.join(shots, `comfort-${what}.png`) });

    // ---- how many wait
    say(await until(async () => await host.locator('.head .you').innerText() === '2'), 'the heading counts the two that wait'); await host.locator('.fold').click(); say(await host.locator('.head .you').innerText() === '2', 'folded too'); await host.locator('.fold').click();

    // ---- another session, and a reload
    await page.waitForTimeout(100); await go(B); say(await box.inputValue() === '', 'another session has a box of its own'); await box.click(); await page.keyboard.type('for the API'); await go(SID);
    say(await until(async () => await box.inputValue() === 'half a no' && await own.inputValue() === 'neither, red'), 'after a reload, what was half written is there: the note and the answer');
    await page.locator(`a[href="/code/${B}"]`).first().click(); say(await until(async () => await box.inputValue() === 'for the API'), 'each session keeps its own'); await box.fill('');
    await page.locator(`a[href="/code/${SID}"]`).first().click(); say(await until(async () => await box.inputValue() === 'half a no'), 'also from one to the other in the list'); await box.fill('');

    // ---- an answer is seen to be taken
    await own.fill(''); if (app) slow = 1500; else await sw.evaluate(() => { const f = globalThis.fetch; globalThis.was = f; globalThis.fetch = async (u, o) => { if (o?.method === 'POST') await new Promise((r) => setTimeout(r, 1500)); return f(u, o); }; });
    await li(q).locator('[data-say]').nth(1).click(); const pt = li(q).locator('.pt');
    say(await until(async () => await pt.evaluate((x) => x.classList.contains('sending') && getComputedStyle(x).pointerEvents === 'none' && x.querySelector('.picked').textContent === 'Green' && +getComputedStyle(x.querySelector('[data-say]:not(.picked)')).opacity < .5 && getComputedStyle(x.querySelector('.picked')).opacity === '1'), 700), 'the answer that was pressed stands out at once, and nothing can be pressed twice');
    say(await until(async () => (await all()).find((n) => n.id === q.id).points[0].answer?.text === 'Green' && !await host.locator('.sending').count()), 'and it arrives'); slow = 0; if (!app) await sw.evaluate(() => { globalThis.fetch = globalThis.was; });

    // ---- links
    const l = await add('see https://example.com/a?b=1&c=2. and (https://example.com/x) <b>no</b> javascript:alert(1)'), links = li(l).locator('.txt a'); await links.first().waitFor();
    say(JSON.stringify(await links.evaluateAll((x) => x.map((a) => [a.getAttribute('href'), a.target, a.rel]))) === JSON.stringify(['https://example.com/a?b=1&c=2', 'https://example.com/x'].map((h) => [h, '_blank', 'noopener noreferrer'])) && /\. and \(https:\/\/example\.com\/x\) <b>no<\/b> javascript/.test(await li(l).locator('.txt').innerText()), 'addresses are links, without the end of the sentence, and nothing else is');
    await ctx.route('https://example.com/**', (r) => r.fulfill({ body: 'ok' })); const [tab] = await Promise.all([ctx.waitForEvent('page'), links.first().click()]); say(/example\.com\/a/.test(tab.url()) || await until(async () => /example\.com\/a/.test(tab.url())), 'a click opens one in a new tab'); await tab.close();
    if (!app) { const n = ctx.pages().length, b = await links.first().boundingBox(); await page.mouse.move(b.x + 20, b.y + 6); await page.mouse.down(); await page.mouse.move(b.x + 60, b.y + 6, { steps: 6 }); await page.mouse.up(); await nap(500); say(ctx.pages().length === n, 'sliding the note by a link does not open it'); }

    // ---- from the session to its note
    for (let i = 0; i < 12; i++) await add('filler ' + i + ' ' + what, { by: 'person' }, C);
    const v = await add('Kept the old one ' + what, { see: true }, C); await as(SID)('/notes', 'PUT', { order: [...(await all()).filter((n) => n.id !== v.id).map((n) => n.id), v.id] });
    const seen = () => li(v).evaluate((x) => { const u = x.parentNode; return x.classList.contains('here') && x.offsetTop >= u.scrollTop - 1 && x.offsetTop < u.scrollTop + u.clientHeight; });
    await page.locator(`a[href="/code/${C}"]`).first().click(); say(await until(seen, 4000), 'a session that went on without you, opened, shows the note that says so'); if (shots) await host.screenshot({ path: path.join(shots, `comfort-here-${what}.png`) });
    say(await until(async () => !await host.locator('.here').count(), 5000), 'which lights up only for a moment'); await host.locator('ul').evaluate((u) => { u.scrollTop = 0; }); await page.locator(`a[href="/code/${C}"]`).first().click(); say(await until(seen, 2000), 'and again with another click on it');
    const d = await as(SID)('/notes', 'POST', { text: 'finish it ' + what, by: 'person', to: B }); await as(B)(`/notes/${d.id}/state`, 'POST', { state: 'done', text: 'it is up' }); const st = async () => (await (await raw('/groups')).json())[0].sessions.find((s) => s.id === B).status;
    say(await until(async () => (await st())?.done?.note === d.id), 'the server says which note a session finished'); await nap(5500); await page.locator(`a[href="/code/${B}"]`).first().click(); say(await until(() => li(d).evaluate((x) => x.classList.contains('here')), 4000), 'and that one lights up when the session is opened');

    // ---- closed is closed, also when the page goes away before the Undo does
    const c = await add('to be closed ' + what); await li(c).waitFor(); await li(c).hover(); await li(c).locator('.x').click(); await li(c).locator('.yes').click(); await host.locator('.undo').waitFor(); await page.goto('about:blank');
    say(await until(async () => !await there('to be closed ' + what), 2500), 'closed, and the page left at once: it stays closed');
    await go(SID); await box.fill(''); const w = await add('being changed ' + what); await li(w).locator('.txt').dblclick(); await page.keyboard.press('End'); await page.keyboard.type(', then left'); await page.goto('about:blank');
    say(await until(async () => await there(`being changed ${what}, then left`) === 1, 2500), 'a note left in the middle of an edit is saved as it was');
    say(!errs.length, 'no errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : '')); await page.close();
    for (const n of await all()) await as(SID)(`/notes/${n.id}?by=person`, 'DELETE');
  }
  clearInterval(timer);
});
