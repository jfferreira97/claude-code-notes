// Starts what both halves of the test need: the real server on a spare port with an empty data folder, and the real extension
// in Chromium on a stand-in claude.ai session page (page.html).
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');

module.exports = async (test) => {
  const SERVER = 'http://127.0.0.1:' + (8300 + Math.floor(Math.random() * 600)), EXT = path.join(__dirname, '..', 'extension');
  const [dir, DATA] = ['ccn-', 'ccn-data-'].map((p) => fs.mkdtempSync(path.join(os.tmpdir(), p)));
  const raw = (p, method = 'GET', body, headers = {}) => fetch(SERVER + p, { method, headers: { 'content-type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  const as = (sid) => async (p, method, body) => (await raw('/s/' + sid + p, method, body)).json();
  const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) process.exitCode = 1; };
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT: new URL(SERVER).port, DATA, NOTES_QUIET: '1', NOTES_RECORDS: path.join(DATA, 'records'), NOTES_FORK_CMD: `"${process.execPath}" "${path.join(__dirname, 'opener.cjs')}"`, OPENED: path.join(DATA, 'opened.log') }, stdio: ['ignore', 'ignore', 'inherit'] });
  let ctx;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(SERVER + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    ctx = await chromium.launchPersistentContext(dir, { executablePath: process.env.CHROME || 'C:/apps/chrome-for-testing/chrome-win64/chrome.exe', headless: true, viewport: { width: 1100, height: 700 }, deviceScaleFactor: 2, ignoreDefaultArgs: ['--disable-extensions'], args: ['--disable-features=DisableLoadExtensionCommandLineSwitch', `--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`] });
    ctx.setDefaultTimeout(8000);
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
    await sw.evaluate((s) => chrome.storage.sync.set({ server: s }), SERVER);
    await ctx.route('https://claude.ai/**', (r) => r.fulfill({ contentType: 'text/html', body: fs.readFileSync(path.join(__dirname, 'page.html'), 'utf8') }));
    await test({ ctx, ok, raw, as, SERVER, DATA, opened: Object.assign(() => { try { return fs.readFileSync(path.join(DATA, 'opened.log'), 'utf8').trim().split('\n'); } catch { return []; } }, { file: path.join(DATA, 'opened.log') }), SID: 'session_e2eMaster' });
  } catch (e) { ok(false, String(e.message).split('\n').slice(0, 4).join(' ')); console.error(e.stack); }
  finally {
    await ctx?.close(); srv.kill();
    for (const d of [dir, DATA]) try { fs.rmSync(d, { recursive: true, force: true }); } catch { /* Chrome still letting go of it */ }
  }
};
