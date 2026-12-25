// The session side, with a stand-in for the engine and the real server: what is planned for later becomes a note, what the session is
// told when its time comes or when the person calls it off, and what it has to say in the end.
// The mod is TypeScript: it needs `typescript` where node finds it, and says so when it is not there.
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
let ts; try { ts = require('typescript'); } catch { console.log('FAIL typescript is not installed (NODE_PATH)'); process.exit(1); }
const ok = (cond, what) => { console.log((cond ? 'ok   ' : 'FAIL ') + what); if (!cond) process.exitCode = 1; };
const PORT = 9000 + Math.floor(Math.random() * 600), SERVER = 'http://127.0.0.1:' + PORT, DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'ccn-data-')), ME = 'session_later001', nap = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.mjs')], { env: { ...process.env, PORT, DATA, NOTES_QUIET: '1' }, stdio: ['ignore', 'ignore', 'inherit'] });
(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(SERVER + '/health'); break; } catch { await nap(100); } }
  // ---- the mod, and an engine that only remembers what it was asked
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', 'mod', 'hooks', 'register.tsx'), 'utf8').replace("'http://127.0.0.1:8260'", `'${SERVER}'`), { compilerOptions: { module: 'commonjs', target: 'es2022', jsx: 'react' } }).outputText;
  const kept = new Map(), box = { exports: {} }, engine = { atom: (k, v) => ({ k: k.key, v }), read: async ($, a) => (kept.has(a.k) ? kept.get(a.k) : a.v), update: async ($, a, f) => { kept.set(a.k, f(kept.has(a.k) ? kept.get(a.k) : a.v)); } };
  let clock = 0; class Clock extends Date { constructor(...a) { if (a.length) super(...a); else super(Date.now() + clock); } static now() { return Date.now() + clock; } }
  new Function('exports', 'require', 'module', 'Date', code)(box.exports, (m) => (m === 'claude-code' ? engine : require(m)), box, Clock);
  const hooks = [], prompts = [], tools = {}; let tick, down = false;
  box.exports.register((name, filter, fn) => hooks.push(fn ? { name, filter, fn } : { name, fn: filter }));
  const $ = { mcp: { call: async () => ({ content: [{ text: `{"id":"${ME}"}` }] }), connect: async () => undefined }, http: { fetch: async (u, o) => { if (down) throw new Error('down'); const r = await fetch(u, o); return { ok: r.ok, status: r.status, text: await r.text() }; } },
    session: { usage: async () => ({ context: { tokens: 1000 } }), id: async () => ME, messages: async () => [] }, prompt: { submit: async (p) => { prompts.push(p.text); } }, ui: { log() {} }, clock: { every: (ms, f) => { tick = f; }, sleep: nap },
    command: { register: async () => {} }, tool: { register: async (t) => { tools[t.name] = t; }, list: async () => Object.keys(tools).map((name) => ({ name })) } };
  const fits = (f, tool) => !f?.tool || (f.tool instanceof RegExp ? f.tool.test(tool) : f.tool === tool);
  const run = async (name, e, end) => { const hs = hooks.filter((h) => h.name === name && fits(h.filter, e.tool)); const at = (i) => (x) => (i < hs.length ? hs[i].fn($, x, at(i + 1)) : end(x)); return at(0)(e); };
  await run('session.start', {}, async () => ({}));
  const call = (tool, a) => run('tool.call', { tool, ...a }, async () => ({ ran: true })), note = (a) => run('tool.run', { tool: 'mcp__session-notes__note', ...a }, async () => ({}));
  const api = async (p, method = 'GET', body) => (await fetch(`${SERVER}/s/${ME}${p}`, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })).json(), one = async (id) => (await api('/notes')).find((n) => n.id === id);
  const next = async (n = prompts.length) => { tick(); for (let i = 0; i < 40 && prompts.length === n; i++) await nap(50); return prompts.slice(n).join('\n=====\n'); };
  const at = (ms) => new Date(Date.now() + ms).toISOString(), H = 3600e3;
  ok(tools.note.inputSchema.properties.why && tools.note.inputSchema.properties.plan && tools.note.inputSchema.properties.decided, 'the tool has what a planned note needs');

  // ---- the scheduling tools: one certain time goes in a note, the rest as before
  const RC = 'mcp__claude-code-remote__', local = (ms) => at(ms).slice(0, 19), d = new Date(Date.now() + 26 * H), cron = `${d.getMinutes()} ${d.getHours()} ${d.getDate()} ${d.getMonth() + 1} *`, near = new Date(Date.now() + 10 * 60e3);
  const zone = (ms, z) => new Date(Date.now() + ms).toLocaleString('sv-SE', { timeZone: z }).replace(' ', 'T') + `[${z}]`;
  for (const [tool, a, no, what] of [
    [RC + 'send_later', { at: at(26 * H), message: 'x' }, true, 'a message to itself tomorrow'], [RC + 'send_later', { delay_minutes: 330, message: 'x' }, true, 'in 330 minutes'], [RC + 'send_later', { delay_minutes: 5, message: 'x' }, false, 'in 5 minutes'], [RC + 'send_later', { delay_minutes: 60, message: 'x' }, false, 'in an hour'],
    [RC + 'send_later', { at: zone(3 * H, 'Europe/Lisbon'), message: 'x' }, true, 'at a time in Lisbon, 3 h from now'], [RC + 'send_later', { at: zone(20 * 60e3, 'Asia/Tokyo'), message: 'x' }, false, 'at a time in Tokyo, 20 min from now'], [RC + 'send_later', { at: zone(3 * H, 'America/Los_Angeles'), message: 'x' }, true, 'at a time in Los Angeles, 3 h from now'],
    [RC + 'create_trigger', { name: 'x', prompt: 'x', run_once_at: at(26 * H) }, true, 'a task that runs once'], [RC + 'create_trigger', { name: 'x', prompt: 'x', cron_expression: '47 8 * * *' }, false, 'a round every day'], [RC + 'update_trigger', { trigger_id: 't', run_once_at: at(26 * H) }, true, 'an old task put on one time'], [RC + 'update_trigger', { trigger_id: 't', enabled: false }, false, 'an old task switched off'],
    ['CronCreate', { cron, recurring: false, prompt: 'x' }, true, 'cron, once, tomorrow'], ['CronCreate', { cron: `${near.getMinutes()} ${near.getHours()} * * *`, recurring: false, prompt: 'x' }, false, 'cron, once, in 10 min'], ['CronCreate', { cron: '0 9 * * *', recurring: true, prompt: 'x' }, false, 'cron, every day'], [RC + 'send_later', { at: 'nonsense', message: 'x' }, false, 'a time nobody can read: the tool itself says so'], [RC + 'list_triggers', {}, false, 'looking at the tasks'],
  ]) { const r = await call(tool, a); ok(no ? /sticky note[^]*"waiting"/.test(r.deny || '') : r.ran, (no ? 'goes in a note: ' : 'as before: ') + what); }
  down = true; ok((await call(RC + 'send_later', { delay_minutes: 500, message: 'x' })).ran, 'with the notes server gone the tool works: better out of sight than not at all'); down = false;

  // ---- planning one
  const plan = { action: 'waiting', text: 'Compare the two searches.', until: at(26 * H), why: 'Whether the new search replaces the old one.', plan: 'node compare.js; agreed on Friday' };
  for (const [miss, re] of [['why', /"why"/], ['until', /"until"/], ['text', /text/]]) ok(re.test((await note({ ...plan, [miss]: undefined })).deny || ''), 'refused without ' + miss);
  ok(/time zone/.test((await note({ ...plan, until: '2027-01-31T21:40:00' })).deny || '') && /3000/.test((await note({ ...plan, plan: 'x'.repeat(3001) })).deny || '') && /too long/.test((await note({ ...plan, why: 'x'.repeat(451) })).deny || ''), 'and with a time without zone, a plan or a reason too long'); ok(!(await api('/notes')).length, 'none of those left a note');
  const made = await note(plan), id = made.result.match(/added note (\w+)/)[1]; let n = await one(id); ok(n.sent.state === 'waiting' && n.sent.to === ME && n.why === plan.why && n.plan === plan.plan && /comes back here/.test(made.result), 'planned: a note of its own');
  ok(!await next(), 'and it is left alone until then');

  // ---- its time comes
  const file = path.join(DATA, ME + '.json'), start = async (id) => { await run('turn.start', { text: prompts.at(-1), turnId: 't' + id }, async () => ({})); if ((await one(id)).sent.state !== 'working') ok(false, 'its turn did not start work on the note ' + id); };
  const due = await note({ ...plan, until: at(1200) }), id2 = due.result.match(/added note (\w+)/)[1]; await nap(1400); let said = await next();
  ok(said.includes(id2) && !said.includes(id) && said.includes(plan.why) && said.includes(plan.plan) && /time this note waited for has come/.test(said) && /"decided"/.test(said), 'at its time the session is told what it is, what it was for, its plan, and what the answer has to say'); await start(id2);
  ok(new RegExp(plan.why.slice(0, 20)).test((await note({ action: 'done', id: id2, text: 'Same results.', checked: '400 searches' })).deny || '') && (await one(id2)).sent.state === 'working', 'done without what follows from it: refused, with what it was for');
  await note({ action: 'done', id: id2, text: 'Same results.', checked: '400 searches', decided: 'The new one replaces it.' }); n = await one(id2); ok(n.sent.state === 'done' && n.sent.thread.at(-1).decided === 'The new one replaces it.' && n.sent.thread.at(-1).checked, 'with it: done');
  const plain = await api('/notes', 'POST', { text: 'Plain job', by: 'person', to: ME }); said = await next(); ok(!/"decided" what follows/.test(said), 'an ordinary note asks nothing of that'); await start(plain.id); ok(!(await note({ action: 'done', id: plain.id, text: 'ok', checked: 'x' })).deny, 'and is done without it');

  // ---- called off
  ok(/did not ask/.test((await note({ action: 'cancelled', id, text: 'x' })).deny || '') && /not removed/.test((await note({ action: 'remove', id })).deny || '') && (await one(id)).sent.state === 'waiting', 'the session can neither call it off nor remove it by itself');
  await api(`/notes/${id}/cancel`, 'POST', { text: 'We keep the old one' }); said = await next();
  ok(/cancelled what this note waited for/.test(said) && said.includes('We keep the old one') && said.includes(plan.why) && said.includes(plan.plan) && /what is really given up/.test(said) && /"question", once/.test(said) && !/go on with it now/.test(said), 'called off: the session is asked what is given up, with the reason, and not to do the work'); await start(id);
  await note({ action: 'question', id, text: 'Then nobody knows if it loses results.', choices: ['Cancel it anyway', 'Keep it'] }); n = await one(id); ok(n.sent.state === 'question' && n.points[0].choices.length === 2, 'it can ask before it lets go');
  await api(`/notes/${id}/point`, 'POST', { i: 0, text: 'Cancel it anyway' }); said = await next(); ok(/they have answered: do what they say now, without arguing again/.test(said) && said.includes('Cancel it anyway') && !/First work out/.test(said), 'answered: it does what they say, and does not ask again'); await start(id);
  await note({ action: 'cancelled', id, text: 'Stopped. The old search stays.' }); n = await one(id); ok(n.sent.state === 'notdone' && n.sent.cancel.over, 'and it is cancelled'); ok(!await next(), 'nothing more comes of it');
  const id3 = (await note({ ...plan, until: at(5 * H) })).result.match(/added note (\w+)/)[1]; await api(`/notes/${id3}/cancel`, 'POST', {}); said = await next(); ok(/gave no reason/.test(said), 'without a reason it is told that there is none'); await start(id3);
  ok(!(await note({ action: 'waiting', id: id3, text: 'Kept.', until: at(5 * H) })).deny && (await one(id3)).why === plan.why && !(await one(id3)).sent.cancel, 'kept: the reason it was for need not be said again');

  // ---- what a session knows of its notes at every turn
  const r = await run('prompt.compose', {}, async () => ({ sections: [] })); ok(r.sections.some((s) => s.text.includes(id3) && /waiting until/.test(s.text)), 'it knows what it has planned, after a /clear too');
})().catch((e) => ok(false, e.stack)).finally(async () => { srv.kill(); await nap(200); try { fs.rmSync(DATA, { recursive: true, force: true }); } catch { /* the server still letting go of it */ } process.exit(); });
