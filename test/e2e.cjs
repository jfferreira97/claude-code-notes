// End-to-end check: the real extension in Chromium on a stand-in claude.ai session page, against the real server.
//   node test/e2e.cjs  [SERVER=http://127.0.0.1:8260]
// Claude adds a note (as the mod does) -> it shows on the page -> the person edits it, adds one, closes one
// -> each shows up as an event the mod relays to Claude. Leaves nothing behind (its own test session id).
const { chromium } = require('playwright');
const path = require('path');
const os = require('os');
const fs = require('fs');

const SERVER = process.env.SERVER || 'http://127.0.0.1:8260';
const SID = 'session_e2etest' + Date.now().toString(36);
const EXT = path.join(__dirname, '..', 'extension');
const api = async (p, method = 'GET', body) => (await fetch(SERVER + '/s/' + SID + p, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json();
const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) process.exitCode = 1; };

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ccn-'));
  const ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.CHROME || 'C:/apps/chrome-for-testing/chrome-win64/chrome.exe', headless: true, ignoreDefaultArgs: ['--disable-extensions'], args: ['--disable-features=DisableLoadExtensionCommandLineSwitch', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
  try {
    let [sw] = ctx.serviceWorkers(); if (!sw) sw = await ctx.waitForEvent('serviceworker');
    if (!process.env.USE_CONFIG) await sw.evaluate((s) => chrome.storage.sync.set({ server: s }), SERVER);
    // a stand-in for the claude.ai session page: the content script only needs the URL
    await ctx.route('https://claude.ai/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html><body style="background:#262624;height:100vh"><h3 style="color:#ccc">claude.ai stand-in</h3></body></html>' }));
    const note = await api('/notes', 'POST', { text: 'in 2 days: decide on the VIP alerts', by: 'claude' });
    const page = await ctx.newPage();
    await page.goto('https://claude.ai/code/' + SID);
    const card = page.locator('#claude-code-notes .card');
    await card.waitFor({ timeout: 10000 });
    ok(await card.getByText('in 2 days: decide on the VIP alerts').isVisible(), 'a note Claude added shows on the session page');

    await card.locator('.txt').first().click();
    await page.keyboard.press('End'); await page.keyboard.type(' (or later)'); await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    ok((await api('/notes'))[0]?.text === 'in 2 days: decide on the VIP alerts (or later)', 'the person edits it in place');

    await card.locator('.add input').fill('ask about the banner'); await card.locator('.add input').press('Enter');
    await page.waitForTimeout(800);
    ok((await api('/notes')).some((n) => n.text === 'ask about the banner' && n.by === 'person'), 'the person adds a note');

    await page.screenshot({ path: path.join(__dirname, '..', 'docs', 'screenshot.png') });
    // resize from the left edge and the bottom-right corner
    const b0 = await card.boundingBox();
    await page.mouse.move(b0.x + 2, b0.y + b0.height / 2); await page.mouse.down(); await page.mouse.move(b0.x - 98, b0.y + b0.height / 2, { steps: 5 }); await page.mouse.up();
    const b1 = await card.boundingBox();
    await page.mouse.move(b1.x + b1.width - 5, b1.y + b1.height - 5); await page.mouse.down(); await page.mouse.move(b1.x + b1.width + 10, b1.y + b1.height + 115, { steps: 5 }); await page.mouse.up();
    const b2 = await card.boundingBox();
    ok(Math.round(b1.width - b0.width) === 100 && Math.round(b1.x + b1.width) === Math.round(b0.x + b0.width), 'resizes from the left edge (right side stays)');
    ok(Math.round(b2.width - b1.width) === 15 && Math.round(b2.height - b1.height) === 120 && Math.round(b2.x) === Math.round(b1.x), 'resizes from a corner (left side stays)');
    await page.waitForTimeout(4500); // a refresh redraws the card: the size stays
    const b3 = await card.boundingBox();
    ok(Math.round(b3.width) === Math.round(b2.width) && Math.round(b3.height) === Math.round(b2.height), 'keeps its size across a refresh');

    const row = card.locator(`li[data-id="${note.id}"]`);
    const onServer = async () => (await api('/notes')).some((n) => n.id === note.id);
    await row.locator('.x').click();
    ok(await row.getByText('Close?').isVisible(), 'closing asks first');
    await row.locator('.no').click();
    ok(await row.locator('.x').isVisible() && await onServer(), 'No keeps the note');
    await row.locator('.x').click(); await row.locator('.yes').click();
    ok(!(await row.count()) && await card.locator('.undo').isVisible() && await onServer(), 'Yes hides it with an Undo, the server still has it');
    await card.locator('.undo button').click();
    ok(await row.isVisible() && await onServer(), 'Undo brings it back');
    await row.locator('.x').click(); await row.locator('.yes').click();
    await page.waitForTimeout(7000);
    ok(!(await onServer()) && !(await card.locator('.undo').count()), 'the person closes a note (after the undo time)');

    const ev = (await api('/events?after=0')).events.map((e) => e.kind).join(',');
    ok(ev === 'edited,added,closed', 'Claude is told: ' + ev);

    await page.goto('https://claude.ai/new');
    await page.waitForTimeout(1500);
    ok(!(await page.locator('#claude-code-notes').count()), 'no card outside a session page');
  } finally {
    await ctx.close();
    for (const ext of ['.json', '.events.jsonl']) fs.rmSync(path.join(__dirname, '..', 'data', SID + ext), { force: true });
  }
})();
