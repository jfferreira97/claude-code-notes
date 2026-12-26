// claude-code-notes server: sticky notes per Claude Code session, and groups of sessions. No dependencies.
// The Chrome extension (on claude.ai/code) and the Claude Code mod (in the session) both talk to it.
// Every change the person makes is also logged as an event, which the mod relays to Claude.
//
//   node server/server.mjs            PORT=8260 HOST=127.0.0.1 DATA=./data NOTES_TOKEN=(optional) NOTES_HOSTS=(extra host names, comma separated)
//
// GET    /s/:sid/notes                             -> the notes of its whole group, oldest first (`from`: the session it was written in, when
//                                                     another); in no group, its own. Any session of the group can change any of them.
// POST   /s/:sid/notes            { text, by, to } -> note (with `to`, it is sent to that session at once)
// PATCH  /s/:sid/notes/:id        { text, by }     -> note
// DELETE /s/:sid/notes/:id?by=person               -> { ok }   one that waits for its time is cancelled instead, see below
// POST   /s/:sid/notes/:id/send   { to, by }       -> note   that session starts working on it
// POST   /s/:sid/notes/:id/answer { text }         -> note   the person answers; the session gets it again
// POST   /s/:sid/notes/:id/point  { i, text }      -> note   the person answers one of the things a note asks; no text takes it back
// POST   /s/:sid/notes/:id/state  { state, text }  -> note   the session's side: received, working, done, question, notdone,
//                                                             or waiting with { until }: it comes back to the session by itself then
// POST   /s/:sid/notes/:id/cancel  { text }        -> note   the person calls off what waits for its time; its session answers "cancelled", or asks
//        a new note with { until, why, plan } waits for that time in the session itself
//        "send" and a new note take { after: true }: it waits until the last unfinished note that was sent is done
// PUT    /s/:sid/notes            { order: [id] }  -> { ok }   the person put the notes in this order (kept on each as `pos`)
// GET    /s/:sid/inbox?tokens=N&busy=1             -> notes sent to this session that it has not picked up yet (and how full it is)
// GET    /s/:sid/sheet                             -> { of, name, text, at, shared }   the session's sheet (a fork's: the one of the session it came from)
// PUT    /s/:sid/sheet            { text }         -> the same   replaces it (kept as data/<sid>.sheet.md, the old ones in .sheets.jsonl)
//                                 { text, stay }   -> the same   a fork that stays: from now on a lasting session, and this is its own sheet
//                                 { text, shared } -> the same   replaces the main sheet, of the part of the group it is in (`shared` in the answer)
// POST   /s/:sid/sheet            { text }         -> the same   adds one line under "From the forks"
// POST   /s/:sid/forks            { name, note | text } -> { id, name }   opens a fork: a new session that starts from the sheet; the note goes to it
// POST   /s/:sid/forks            { adopt, name }  one the person opened from claude.ai's own menu: it goes under this session, and is started
// DELETE /s/:sid/forks                             -> { ok }   closes this session, which is a fork
// GET    /config                                   -> { forks, max, lang }   forks need NOTES_FORK_CMD, see README
// GET    /s/:sid/events?after=N                    -> { events: [{ n, at, kind, note, before }], last }
//
// POST   /s/:sid/status  { state, since, from, said, needs, until, quiet, read, background, spoke, blocked, name, words }   what its mod says of the session
// GET    /s/:sid/notes?asked=1                     -> also what sessions asked in the conversation and still wait for, each as a question with the id
//                                                     ask-<session>: answered (point) it becomes a real note, closed it is not asked any more
// POST   /s/:sid/seen                              -> { ok }   the person looked at the session
// GET    /groups                                   -> [{ id, master, sessions: [{ id, name, online }] }]
// PUT    /groups/:id              { master, sessions: [{ id, name }], parts: [{ id, name, sessions: [id] }] }   (id "new" makes one; parts: sessions of it
//                                 that belong closer together and share a main sheet; left out, they stay as they are) -> group
// DELETE /groups/:id                               -> { ok }
// GET    /page                                     -> { part: { ok, bad } }   when each part of the extension was last seen working on
//                                                     claude.ai's page, and since when it is not, with the shape of the page there
// POST   /page                    { version, ok, bad } -> { ok }   the extension's own check (extension/page.js)
// PATCH  /sessions/:sid           { name }         -> { ok }   a session was renamed on claude.ai
// GET    /sessions                                 -> [{ id, name, online, status }]   the sessions that are in no group
// GET    /                                         -> the notes and the groups as a page for a phone (app/)
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync, existsSync, renameSync, statSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

const PORT = +(process.env.PORT || 8260);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = resolve(process.env.DATA || join(import.meta.dirname, '..', 'data'));
const TOKEN = process.env.NOTES_TOKEN || '';
const HOSTS = (process.env.NOTES_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
const FORK_CMD = process.env.NOTES_FORK_CMD || '';
const LANG = /^pt/i.test(process.env.NOTES_LANG || '') ? 'pt' : 'en'; // of the pages
const FORKS_MAX = +(process.env.NOTES_FORKS_MAX || 2);
mkdirSync(DATA, { recursive: true });

const now = () => new Date().toISOString();
const newId = () => randomBytes(3).toString('hex');
const readJson = (f, none) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return none; } };
const writeJson = (f, v) => { writeFileSync(f + '.tmp', JSON.stringify(v, null, 1)); renameSync(f + '.tmp', f); };

// ---- notes: one file per session, all of them in memory (this process is the only writer)
const SID = /^[\w-]{4,80}$/;
const file = (sid, ext) => join(DATA, sid + ext);
const store = new Map();
for (const f of readdirSync(DATA)) { const m = f.match(/^([\w-]{4,80})\.json$/); if (m) store.set(m[1], readJson(join(DATA, f), [])); }
const load = (sid) => store.get(sid) || [];
const save = (sid, notes) => { store.set(sid, notes); writeJson(file(sid, '.json'), notes); };
// a note stays in the file of the session it was written in; the others see, and change, that same record
const incoming = (sid) => [...store].filter(([owner]) => owner !== sid)
  .flatMap(([owner, notes]) => notes.filter((n) => n.sent?.to === sid).map((n) => ({ ...n, from: owner })));
// the sessions of a group share their notes
const visible = (sid) => {
  const mates = new Set(groups.find((g) => g.sessions.some((s) => s.id === sid))?.sessions.map((s) => s.id).filter((x) => x !== sid));
  return [...load(sid), ...[...mates].flatMap((m) => load(m).map((n) => ({ ...n, from: m }))), ...incoming(sid).filter((n) => !mates.has(n.from))]
    .sort((a, b) => a.at.localeCompare(b.at));
};
// a session does its notes one by one, in the order they were sent; one sent "after" another waits until that one is done, also when
// another session has it
// the kinds of notes, from the same list the pages read
const KINDS = new Function(readFileSync(join(import.meta.dirname, '..', 'extension', 'words.js'), 'utf8') + ';return ccnWords.kinds')();
const OPEN = Object.keys(KINDS).filter((k) => KINDS[k].open);
// nothing to do before a certain time: it is not over, so what comes after it stays put, and then it goes back to its session
const WAIT_MAX = 60 * 86400e3, due = (n) => n.sent.state === 'waiting' && Date.parse(n.sent.until) <= Date.now();
const every = () => [...store.values()].flat();
const queueOf = (to) => every().filter((n) => n.sent?.to === to && OPEN.includes(n.sent.state)).sort((a, b) => a.sent.at.localeCompare(b.sent.at));
const shelve = (note, b) => { for (const k of ['why', 'plan']) if (clean(b[k])) note[k] = clean(b[k]); }; // what its result is for, and what the session told itself to do then
const held = (n) => { const b = n.sent.after && every().find((x) => x.id === n.sent.after); return !!b?.sent && b.sent.state !== 'done'; };
// the one before: the last unfinished note that was sent, whichever session has it; never one that waits for this one
const waitsFor = (n, id) => { for (let x = n, i = 0; x?.sent?.after && i < 50; i++) { if (x.sent.after === id) return true; const next = x.sent.after; x = every().find((y) => y.id === next); } return false; };
const lastOpen = (sid, to, but) => {
  const free = (n) => n.id !== but && !(but && waitsFor(n, but));
  return [...new Set([...visible(sid), ...queueOf(to)])].filter((n) => OPEN.includes(n.sent?.state) && free(n)).sort((a, b) => a.sent.at.localeCompare(b.sent.at)).at(-1)?.id;
};
// what the page shows of the queue: how many are before this one, and which one it waits for
const inLine = (n) => {
  if (!n.sent || !['sent', 'received'].includes(n.sent.state)) return n;
  const q = queueOf(n.sent.to), i = q.findIndex((x) => x.id === n.id);
  return { ...n, sent: { ...n.sent, before: q.slice(0, Math.max(0, i)).filter((x) => !['question', 'waiting'].includes(x.sent.state)).length, held: held(n) } };
};
const ownerOf = (sid, id) => { const n = visible(sid).find((x) => x.id === id); return n && (n.from || sid); };

const events = (sid) => existsSync(file(sid, '.events.jsonl'))
  ? readFileSync(file(sid, '.events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
// only the person's changes become events: Claude already knows what it did itself
const log = (sid, kind, note, by, before) => {
  if (by === 'claude') return;
  const n = events(sid).length + 1;
  appendFileSync(file(sid, '.events.jsonl'), JSON.stringify({ n, at: now(), kind, note, before }) + '\n');
};
// who hears a change: the session a note was sent to, otherwise the session it is pinned to
const hears = (owner, note) => note.sent?.to || owner;

// ---- groups: which sessions belong together, and which one is the master
const GROUPS = join(DATA, 'groups.index.json'); // the dots keep it apart from any session id
let groups = readJson(GROUPS, []);
const saveGroups = () => {
  // a part is made of lasting sessions of its group
  for (const g of groups) if (g.parts) { for (const p of g.parts) p.sessions = p.sessions.filter((id) => g.sessions.some((s) => s.id === id && !s.fork)); g.parts = g.parts.filter((p) => p.sessions.length); if (!g.parts.length) delete g.parts; }
  writeJson(GROUPS, groups);
};
const seen = new Map(); // session id -> { at, tokens, busy }: when its mod last asked for its inbox, and what it said of itself
const online = (sid) => Date.now() - (seen.get(sid)?.at || 0) < 20000;
const withOnline = (g) => ({ ...g, sessions: g.sessions.map((s) => ({ ...s, online: online(s.id), tokens: seen.get(s.id)?.tokens || undefined, status: statusOf(s.id) })) });
// what each session is doing, as its mod says; a question in a note waits for the person too
const status = new Map();
const compactNow = new Set(), toArchive = new Map(); // asked on the page: given to the session's mod with its next word

// what the person has not seen yet: when the last work of each session ended, and when they last looked at it or wrote in it
const READ = join(DATA, 'read.index.json'), read = { from: Date.now(), seen: {}, ended: {}, owed: {}, settled: {}, ...readJson(READ, {}) };
// Asked in the conversation, it waits for the person until they write there: the next turn is often not theirs (a round on a
// schedule, another session), and claude.ai's summary then speaks only of that one. Once such a turn has gone by, opening the
// session is enough: they have seen it, and nothing stays on for ever. What was asked in a note is said by the note.
const look = (sid) => { read.seen[sid] = Date.now(); if (read.owed[sid]?.at < status.get(sid)?.since) delete read.owed[sid]; writeJson(READ, read); };
const asksNoMore = (n) => { if (n?.sent?.state === 'question') { read.settled[n.sent.to] = Date.now(); writeJson(READ, read); } }; // answered or closed: nothing waits there any more
function owes(sid, s, spoke) {
  const was = read.owed[sid], asked = every().some((n) => n.sent?.to === sid && n.sent.state === 'question' && Date.parse(n.sent.thread.findLast((t) => t.by === 'claude')?.at || n.sent.at) >= (s.from || 0));
  let owed = was && spoke > was.at ? undefined : was;
  if (s.state === 'idle' && s.needs && s.since && !asked && s.since > spoke && s.since > (read.settled[sid] || 0) && owed?.at !== s.since) owed = { at: s.since, text: s.needs, words: s.words };
  if (owed !== was) { if (owed) read.owed[sid] = owed; else delete read.owed[sid]; writeJson(READ, read); }
}
const oneLine = (x) => clean(x).replace(/\s+/g, ' ').slice(0, 200) || undefined;
const OVER = ['done', 'notdone'];
function statusOf(sid) {
  const failed = member(sid)?.failed; // a fork that no machine took
  if (failed) return { state: 'idle', needs: 'it did not start: ' + failed };
  const { state = 'idle', since, said, until, background, blocked, needs = read.owed[sid]?.text } = status.get(sid) || {};
  const mine = every().filter((n) => n.sent?.to === sid), of = (s) => mine.find((n) => n.sent.state === s);
  const word = (n) => n?.sent.thread.findLast((t) => t.by === 'claude'), at = (n) => (OVER.includes(n.sent.state) ? Date.parse(word(n)?.at) || 0 : 0);
  const job = (n) => { const [a, ...more] = (n?.text || '').split('\n'); return oneLine(more.length && a.trim() === member(sid)?.name ? more.join(' ') : n?.text || ''); }; // a fork is named after the first line: not said twice
  const ask = of('question'), queued = mine.filter((n) => ['sent', 'received'].includes(n.sent.state)).length;
  const out = { state, since, needs, until, background: background || undefined, queued: queued || undefined, ask: ask ? oneLine(word(ask)?.text || ask.text) : blocked, on: state === 'working' ? job(of('working')) || said : undefined };
  out.see = load(sid).filter((n) => n.see && !n.sent).flatMap((n) => n.points || [{}]).filter((p) => !p.answer).length || undefined;
  // done and not looked at yet: the note it was for says best what it was, else claude.ai's own words
  const ended = read.ended[sid]; out.last = Math.max(ended?.at || 0, (state !== 'working' && since) || 0) || undefined; // when it last answered
  const end = Math.max(ended?.at || 0, ...mine.map(at));
  if (state === 'idle' && end > (read.seen[sid] || read.from)) {
    const note = mine.filter((n) => at(n) && (ended?.from && end === ended.at ? at(n) >= ended.from : end - at(n) < 120_000)).sort((a, b) => at(b) - at(a))[0];
    out.done = { at: end, text: note ? job(note) : ended?.said, note: note?.id, not: (note?.sent.state === 'notdone' && !note.sent.cancel) || undefined, cancelled: !!note?.sent.cancel || undefined };
  }
  return out;
}
// What a session asked in its conversation, for a page that does not show the conversation: as a question in a note, the short words
// first and all that it said under them. Answered, it is one: that is what its mod knows how to hand over.
const ASK = 'ask-', near = (sid) => groups.find((g) => g.sessions.some((s) => s.id === sid))?.sessions.map((s) => s.id) || [sid];
const askedOf = (sid) => { const o = read.owed[sid], at = o && new Date(o.at).toISOString(), t = o && statusOf(sid); return o && t.state !== 'working' && !t.ask ? { id: ASK + sid, text: o.words && o.words !== o.text ? o.text + '\n\n' + o.words : o.text, at, by: 'claude', ask: true, points: [{}], sent: { to: sid, by: 'claude', state: 'question', at, thread: [], before: 0 } } : undefined; };
async function askedRoute(req, res, sid, of, action) {
  const asked = near(sid).includes(of) && askedOf(of); if (!asked) return send(res, 404, { error: 'it is not asked any more' });
  const over = () => { delete read.owed[of]; read.settled[of] = read.seen[of] = Date.now(); writeJson(READ, read); };
  if (req.method === 'DELETE') { over(); return send(res, 200, { ok: true }); }
  if (req.method !== 'POST' || !['point', 'answer'].includes(action)) return send(res, 400, { error: 'it can only be answered or closed' });
  const text = clean((await body(req)).text), at = now(); if (!text) return send(res, 400, { error: 'text' });
  const note = { ...asked, id: newId(), text: read.owed[of].text, at, points: [{ answer: { text, at } }], sent: { to: of, by: 'claude', state: 'sent', at, thread: [{ by: 'person', points: true, text, at }] } };
  save(of, [...load(of), note]); over();
  send(res, 200, note);
}
async function statusRoute(req, res, sid) {
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const b = await body(req), num = (n) => (Number.isFinite(n) ? n : undefined);
  const s = { state: ['working', 'stopped', 'compacting'].includes(b.state) ? b.state : 'idle', since: num(b.since), said: oneLine(b.said), needs: oneLine(b.needs), until: num(b.until), background: num(b.background), from: num(b.from), blocked: oneLine(b.blocked), name: oneLine(b.name), words: clean(b.words) || undefined };
  if (num(b.spoke) !== undefined) { owes(sid, s, b.spoke); delete s.needs; } // a mod from before this says only what it needs now
  status.set(sid, s);
  const was = read.ended[sid];
  if (s.state === 'idle' && s.since && !b.quiet && (was?.at !== s.since || (s.said && s.said !== was.said))) { read.ended[sid] = { at: s.since, said: s.said, from: s.from }; writeJson(READ, read); }
  if (b.read && statusOf(sid).done) look(sid); // claude.ai says it was opened, here or on another device
  // its forks that are not running: the mod can ask claude.ai whether they still exist
  const forks = (groups.find((g) => g.sessions.some((x) => x.id === sid))?.sessions || []).filter((x) => x.fork?.of === sid && !x.opening && !online(x.id)).map((x) => x.id);
  send(res, 200, { ok: true, compact: compactNow.delete(sid) || undefined, archive: toArchive.get(sid), forks });
  toArchive.delete(sid);
}
const inGroups = (sid) => groups.some((g) => g.sessions.some((s) => s.id === sid));
const member = (sid) => groups.flatMap((g) => g.sessions).find((s) => s.id === sid);

// ---- sheets: the memory of a session, on one page. It outlives the conversation: the mod puts it back when one starts, after a
// summary, and in every fork.
const SHEET_MAX = 8000, SHARED_MAX = 4000, NEWS = '## From the forks';
const lastsFor = (sid) => member(sid)?.fork?.of || sid; // a fork has no sheet of its own
const partOf = (sid) => groups.flatMap((g) => g.parts || []).find((p) => p.sessions.includes(sid));
const readSheet = (key) => { const f = file(key, '.sheet.md'), has = existsSync(f); return { text: has ? readFileSync(f, 'utf8') : '', at: has ? statSync(f).mtime.toISOString() : null }; };
const sheet = (sid) => {
  const of = lastsFor(sid), p = partOf(of);
  return { of, name: member(of)?.name, ...readSheet(of), shared: p && { name: p.name, ...readSheet('part-' + p.id) } };
};
function writeSheet(sid, text) {
  const old = readSheet(sid), f = file(sid, '.sheet.md');
  if (old.text) appendFileSync(file(sid, '.sheets.jsonl'), JSON.stringify({ at: old.at, text: old.text }) + '\n');
  writeFileSync(f + '.tmp', text + '\n'); renameSync(f + '.tmp', f);
}
async function sheetRoute(req, res, sid) {
  if (req.method === 'GET') return send(res, 200, sheet(sid));
  // the size counts in every conversation that starts with it, so a long one is refused instead of cut
  const b = await body(req), text = String(b.text ?? '').replace(/\r/g, '').trim();
  if (!text) return send(res, 400, { error: 'text' });
  if (req.method === 'PUT' && b.shared) {
    const p = partOf(lastsFor(sid)), from = member(sid)?.name || sid;
    if (!p) return send(res, 409, { error: 'this session is in no part of a group: it shares no main sheet' });
    if (text.length > SHARED_MAX) return send(res, 400, { error: `too long: ${text.length} characters, the most is ${SHARED_MAX}` });
    writeSheet('part-' + p.id, text);
    for (const x of p.sessions) if (x !== sid) news(x, `${from} changed the main sheet of "${p.name}": read it with the sheet tool before relying on the one you started with`);
  } else if (req.method === 'PUT') {
    if (b.stay && member(sid)?.fork && text.length <= SHEET_MAX) try { await stayFork(sid); } catch (e) { return send(res, 500, { error: e.message }); }
    if (member(sid)?.fork) return send(res, 409, { error: 'the sheet belongs to the session this fork came from: add a line to it instead' });
    if (text.length > SHEET_MAX) return send(res, 400, { error: `too long: ${text.length} characters, the most is ${SHEET_MAX}` });
    writeSheet(sid, text);
  } else if (req.method === 'POST') {
    const of = lastsFor(sid), old = sheet(of).text.trim(), from = member(sid)?.name || sid;
    const line = `- ${now().slice(0, 16).replace('T', ' ')} UTC, ${from}: ${text.replace(/\s*\n\s*/g, ' ').slice(0, 600)}`;
    writeSheet(of, (old.includes(NEWS) ? old : (old ? old + '\n\n' : '') + NEWS) + '\n' + line);
    if (of !== sid) news(of, `${from} added to your sheet: ${text.slice(0, 600)}`);
  } else return send(res, 405, { error: 'method' });
  send(res, 200, sheet(sid));
}
const news = (sid, text) => appendFileSync(file(sid, '.events.jsonl'), JSON.stringify({ n: events(sid).length + 1, at: now(), kind: 'news', note: { id: '', text } }) + '\n');

// ---- forks: a session for one job, opened from a lasting one. It starts from that session's sheet, not from its conversation.
// How a session is started belongs to the machine: NOTES_FORK_CMD does it. It is told what to do in FORK_ACTION (open, close, stay),
// FORK_OF, FORK_N, FORK_NAME and FORK_SESSION (to open: only when claude.ai made it already), and says "session_…" on a line of its own when open, or "error: why".
const opener = (action, vars) => new Promise((ok, no) => {
  const p = spawn(FORK_CMD, { shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, FORK_ACTION: action, ...vars } });
  let out = '';
  const timer = setTimeout(() => { p.kill(); no(new Error('it took too long')); }, 180000);
  const end = (fn, v) => { clearTimeout(timer); p.stdout.destroy(); fn(v); };
  // not the end of the output: what it starts may keep that open
  p.stdout.on('data', (c) => { out += c; const m = out.match(/^(session_\w+)\s*$/m), e = out.match(/^error: (.+)$/m); if (e) end(no, new Error(e[1].trim())); else if (m && action === 'open') end(ok, m[1]); });
  p.on('error', (e) => end(no, e));
  p.on('exit', (code) => setTimeout(() => (action !== 'open' && !code ? end(ok) : end(no, new Error('it did not start (code ' + code + ')'))), 300));
});
const dropMember = (sid) => { for (const g of groups) g.sessions = g.sessions.filter((s) => s.id !== sid); groups = groups.filter((g) => g.sessions.length > 1 && g.sessions.some((s) => s.id === g.master)); saveGroups(); };
// every note sent to a session, wherever it was written: change(note) and save
const eachSentTo = (sid, change) => { for (const [owner, notes] of [...store]) { const mine = notes.filter((n) => n.sent?.to === sid); if (mine.length) { mine.forEach(change); save(owner, notes); } } };
const stopNote = (why) => (n) => { if (OPEN.includes(n.sent.state)) { n.sent.state = 'notdone'; n.sent.thread.push({ by: 'claude', text: why, at: now() }); stopWaiting(n.id); } };
// the ones that waited for a note that was not done are not started, and say why
const CALLED_OFF = 'which was cancelled';
function stopWaiting(id, why = 'which was not done') {
  for (const [owner, notes] of [...store]) for (const n of notes.filter((x) => x.sent?.after === id && x.sent.state === 'sent')) { stopNote(`Not started: it waited for #${id}, ${why}.`)(n); if (why === CALLED_OFF) n.sent.cancel = { at: now(), over: now() }; save(owner, notes); }
}
// the first words of the note, as a name (it goes through a command line: letters, digits and plain punctuation only)
const jobOf = (t) => clean(clean(t).split('\n')[0].replace(/[^\p{L}\p{N} .,_-]+/gu, ' ')).replace(/^[-. ]+/, '').replace(/^(.{0,38}\S)\s.*$/, (all, a) => (all.length > 40 ? a : all)).slice(0, 48);
async function forkRoute(req, res, sid) {
  if (!FORK_CMD) return send(res, 501, { error: 'forks are not set up on this server (NOTES_FORK_CMD)' });
  if (req.method === 'DELETE') {
    if (!member(sid)?.fork) return send(res, 400, { error: 'this session is not a fork' });
    try { await closeFork(sid); return send(res, 200, { ok: true }); } catch (e) { return send(res, 500, { error: e.message }); }
  }
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const b = await body(req), of = lastsFor(sid), text = clean(b.text);
  if (b.adopt) return adopt(res, of, b);
  if (groups.flatMap((g) => g.sessions).filter((s) => s.fork).length >= FORKS_MAX) return send(res, 409, { error: `${FORKS_MAX} forks are open already, close one first` });
  const owner = b.note && ownerOf(sid, b.note);
  if (b.note && !owner) return send(res, 404, { error: 'no such note' });
  let g = groups.find((x) => x.sessions.some((s) => s.id === of));
  if (!g) { g = { id: newId(), master: of, sessions: [{ id: of, name: clean(b.name).slice(0, 200) || of }] }; groups.push(g); }
  const taken = g.sessions.filter((s) => s.fork?.of === of).map((s) => s.fork.n);
  let n = 1; while (taken.includes(n)) n++;
  const fork = { id: 'opening-' + newId(), name: jobOf(owner ? load(owner).find((x) => x.id === b.note).text : text) || `${member(of).name} fork ${n}`, fork: { of, n }, opening: true };
  g.sessions.splice(g.sessions.findIndex((s) => s.id === of) + 1 + taken.length, 0, fork); // beside the session it came from
  saveGroups();
  // the note waits in the fork's name until it is up
  const sent = { to: fork.id, by: who(b.by), state: 'sent', at: now(), thread: [] };
  if (owner) { const notes = load(owner), note = notes.find((x) => x.id === b.note); note.sent = { ...sent, thread: note.sent?.thread || [] }; save(owner, notes); }
  else if (text) save(sid, [...load(sid), { id: newId(), text, at: now(), by: who(b.by), sent }]);
  send(res, 200, { id: fork.id, name: fork.name });
  const was = fork.id;
  try {
    const id = await opener('open', { FORK_OF: of, FORK_N: String(n), FORK_NAME: fork.name });
    for (const x of groups) x.sessions = x.sessions.filter((s) => s === fork || s.id !== id);
    fork.id = id; delete fork.opening; saveGroups();
    eachSentTo(was, (x) => { x.sent.to = id; });
  } catch (e) {
    console.log(now(), 'fork not opened:', e.message);
    eachSentTo(was, (x) => { x.sent.name = fork.name; stopNote('The fork did not open: ' + e.message)(x); });
    dropMember(was);
  }
}
// claude.ai's own menu makes a fork too, with the whole conversation in it. It waits for a machine to take it, and the session it
// came from is busy being itself: so it is started here like any other. It keeps its place in the list also when that fails.
async function adopt(res, of, b) {
  const g = groups.find((x) => x.sessions.some((s) => s.id === of));
  if (!SID.test(b.adopt) || !g) return send(res, 400, { error: 'no such session' });
  if (member(b.adopt)) return send(res, 200, { id: b.adopt });
  const all = groups.flatMap((x) => x.sessions).filter((s) => s.fork), taken = all.filter((s) => s.fork.of === of).map((s) => s.fork.n);
  let n = 1; while (taken.includes(n)) n++;
  const fork = { id: b.adopt, name: clean(b.name).slice(0, 200) || `${member(of).name} fork ${n}`, fork: { of, n, whole: true } }; // whole: it has the conversation, not only the sheet
  g.sessions.splice(g.sessions.findIndex((s) => s.id === of) + 1 + taken.length, 0, fork);
  saveGroups(); send(res, 200, { id: fork.id });
  if (all.length >= FORKS_MAX) fork.failed = `${FORKS_MAX} forks are open already, close one first`;
  else try { await opener('open', { FORK_OF: of, FORK_N: String(n), FORK_NAME: fork.name, FORK_SESSION: fork.id }); } catch (e) { fork.failed = e.message; }
  if (fork.failed) console.log(now(), 'fork not started:', fork.failed);
  saveGroups();
}
// it turned into lasting work: from now on a session like the others, in the same place, with the same conversation
async function stayFork(sid) {
  const s = member(sid);
  if (s.opening) throw new Error('it is still opening');
  await opener('stay', { FORK_OF: s.fork.of, FORK_N: String(s.fork.n), FORK_NAME: s.name, FORK_SESSION: sid });
  delete s.fork; delete s.failed; saveGroups();
}
async function closeFork(sid) {
  const s = member(sid);
  if (s.opening) throw new Error('it is still opening');
  await opener('close', { FORK_OF: s.fork.of, FORK_N: String(s.fork.n), FORK_NAME: s.name, FORK_SESSION: sid });
  eachSentTo(sid, (n) => { n.sent.name = s.name; stopNote('The fork was closed before it finished this.')(n); });
  // what it pinned itself stays with the session it came from
  const own = load(sid); if (own.length) { save(s.fork.of, [...load(s.fork.of), ...own]); save(sid, []); }
  toArchive.set(s.fork.of, [...(toArchive.get(s.fork.of) || []), sid]); // its conversation leaves claude.ai's list
  dropMember(sid);
}
// one that was opening when the server stopped is not known here any more
for (const s of groups.flatMap((g) => g.sessions).filter((x) => x.opening)) { eachSentTo(s.id, stopNote('The notes server stopped while the fork was opening.')); dropMember(s.id); }

// ---- the page for a phone: its own few files, and the extension's, which run in it as they are
const HERE = join(import.meta.dirname, '..'), TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', png: 'image/png', webmanifest: 'application/manifest+json' };
const APP = new Map([['/', 'app/index.html'], ...['app.js', 'app.css', 'chrome.js', 'icon.png', 'manifest.webmanifest'].map((f) => ['/app/' + f, 'app/' + f]), ...['words.js', 'shared.js', 'page.js', 'content.js', 'sidebar.js'].map((f) => ['/app/extension/' + f, 'extension/' + f])]);
function appFile(res, path) {
  const f = APP.get(/^\/code\/session_\w+$/.test(path) ? '/' : path); if (!f) return false;
  let data; try { data = readFileSync(join(HERE, f)); } catch { return false; }
  res.writeHead(200, { 'content-type': TYPES[f.split('.').pop()], 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" });
  res.end(data); return true;
}
// the sessions in no group, by the name their mod gives, else by the first words of their sheet
const nameOf = (sid) => status.get(sid)?.name || sheet(sid).text.match(/^([^\n:]{2,60}):/)?.[1] || 'Session ' + sid.slice(-6);
const alone = () => [...new Set([...seen.keys(), ...store.keys()])].filter((sid) => sid.startsWith('session_') && !inGroups(sid) && (online(sid) || load(sid).length))
  .map((id) => ({ id, name: nameOf(id), online: online(id), status: statusOf(id) }));

// A sent note makes a session work, so no web page may reach this server: a browser puts the page's origin on such a request
// (only the extension's own passes, and that of the page this server gives itself), and a page that points its own domain at this
// address is known by the Host it asks for.
const allowed = (req) => {
  const origin = req.headers.origin;
  if (origin && !origin.startsWith('chrome-extension://') && !['http://', 'https://'].some((p) => origin === p + req.headers.host)) return false;
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  return /^(localhost|[\d.]+|\[[\da-f:]+\]|[\w-]+|[\w.-]+\.ts\.net)$/.test(host) || HOSTS.includes(host);
};

const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const body = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => { s += c; if (s.length > 100000) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(s || '{}') || {}); } catch { ok({}); } }); });
// line breaks are kept (a note can be a paragraph or a list), up to 4000 characters
const clean = (t) => String(t ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
// what the person answers with a click or in their own words, one by one: each a text and the buttons that fit it, or none
const choicesOf = (list) => { const l = (Array.isArray(list) ? list : []).map((c) => clean(c).slice(0, 60)).filter(Boolean).slice(0, 4); return l.length ? l : undefined; };
const pointsOf = (list) => { const l = (Array.isArray(list) ? list : []).slice(0, 5).map((p) => ({ text: clean(p?.text), choices: choicesOf(p?.choices) })).filter((p) => p.text); return l.length ? l : undefined; };
// decided without the person ("see"): the first button is what the session went on with
const AGREE = 'Agree', SEE_MAX = 3, SETTLE_MS = +(process.env.NOTES_SETTLE_MS ?? 600_000), wentOnWith = (p) => p.choices?.[0] || AGREE;
const agreed = (n) => n.see && !n.sent && n.points.every((p) => p.answer);
// one the person agreed with goes away by itself, once the sheet of its session was written with that in it
const settle = (sid) => { const at = sheet(sid).at, old = load(sid), left = old.filter((n) => !agreed(n) || Date.now() - Math.max(...n.points.map((p) => Date.parse(p.answer.at))) < SETTLE_MS || (at && n.points.some((p) => p.answer.at > at))); if (left.length < old.length) save(sid, left); };
const who = (by) => (by === 'claude' ? 'claude' : 'person');
const STATES = Object.keys(KINDS).filter((k) => !['sent', 'see', 'kept'].includes(k)); // what a session can say of a note it has

async function groupRoutes(req, res, id) {
  if (req.method === 'GET' && !id) return send(res, 200, groups.map(withOnline));
  if (req.method === 'PUT' && id) {
    const b = await body(req);
    const sessions = (Array.isArray(b.sessions) ? b.sessions : []).filter((s) => SID.test(s?.id || '')).slice(0, 50)
      .map((s) => ({ id: s.id, name: clean(s.name).slice(0, 200) || s.id, ...(({ fork, opening, failed }) => ({ fork, opening, failed }))(member(s.id) || {}) }));
    // an open fork stays with the session it came from
    for (const f of groups.find((g) => g.id === id)?.sessions.filter((s) => s.fork) || []) if (sessions.some((s) => s.id === f.fork.of) && !sessions.some((s) => s.id === f.id)) sessions.push(f);
    if (new Set(sessions.map((s) => s.id)).size !== sessions.length || sessions.length < 2) return send(res, 400, { error: 'a group is two or more sessions' });
    if (!sessions.some((s) => s.id === b.master)) return send(res, 400, { error: 'the master must be one of them' });
    const at = groups.findIndex((g) => g.id === id);
    if (at < 0 && id !== 'new') return send(res, 404, { error: 'no such group' });
    if (groups.some((g, i) => i !== at && g.sessions.some((s) => sessions.some((x) => x.id === s.id)))) return send(res, 409, { error: 'a session is already in another group' });
    const parts = Array.isArray(b.parts) ? b.parts.slice(0, 20).map((p) => ({ id: groups[at]?.parts?.find((x) => x.id === p?.id)?.id || newId(), name: clean(p?.name).slice(0, 80), sessions: (Array.isArray(p?.sessions) ? p.sessions : []).filter((x) => sessions.some((s) => s.id === x)) })) : groups[at]?.parts;
    if (parts?.some((p) => !p.name) || new Set(parts?.flatMap((p) => p.sessions)).size !== (parts?.flatMap((p) => p.sessions).length || 0)) return send(res, 400, { error: 'a part has a name, and a session is in one part only' });
    const g = { id: at < 0 ? newId() : id, master: b.master, sessions, ...(parts?.length ? { parts } : {}) };
    if (at < 0) groups.push(g); else groups[at] = g;
    saveGroups();
    return send(res, 200, withOnline(g));
  }
  if (req.method === 'DELETE' && id && groups.find((g) => g.id === id)?.sessions.some((s) => s.fork)) return send(res, 409, { error: 'close its forks first' });
  if (req.method === 'DELETE' && id) { groups = groups.filter((g) => g.id !== id); saveGroups(); return send(res, 200, { ok: true }); }
  send(res, 405, { error: 'method' });
}

// ---- does the extension still understand claude.ai's page? It looks for itself, and what it finds is kept here
const PAGE = join(DATA, 'page.index.json');
async function pageRoute(req, res) {
  const parts = readJson(PAGE, {});
  if (req.method === 'GET') return send(res, 200, parts);
  if (req.method !== 'POST') return send(res, 405, { error: 'method' });
  const b = await body(req), at = now(), key = (k) => /^[a-z-]{1,40}$/.test(k || '');
  for (const k of (Array.isArray(b.ok) ? b.ok : []).filter(key)) parts[k] = { ok: at };
  for (const p of (Array.isArray(b.bad) ? b.bad : []).filter((p) => key(p?.key))) {
    const old = parts[p.key];
    parts[p.key] = { ok: old?.ok, bad: { since: old?.bad?.since || at, last: at, version: clean(b.version).slice(0, 20), what: clean(p.what).slice(0, 200), shape: String(p.shape || '').slice(0, 6000) } };
  }
  writeJson(PAGE, parts);
  send(res, 200, { ok: true });
}

// The person cancels what was to happen at a certain time. It does not happen, from this moment on, and the session that was to do it
// is told at once: it answers what is given up, or asks first when that is more than the person may have seen.
function cancel(note, text = '') {
  note.sent.cancel = { at: now(), until: note.sent.until };
  note.sent.thread.push({ by: 'person', text, cancel: true, at: now() });
  note.sent.state = 'sent'; note.sent.until = note.sent.after = undefined;
}
async function noteAction(req, res, owner, i, action) {
  const b = await body(req), notes = load(owner), note = notes[i], before = structuredClone(note);
  if (action === 'send') {
    if (!SID.test(b.to || '')) return send(res, 400, { error: 'to' });
    if (b.to !== owner && !inGroups(b.to)) return send(res, 400, { error: 'that session is in no group' });
    if (note.sent && note.sent.to !== b.to && note.sent.state !== 'done') log(note.sent.to, 'closed', note, 'person');
    note.sent = { to: b.to, by: who(b.by), state: 'sent', at: now(), thread: note.sent?.thread || [], after: b.after ? lastOpen(owner, b.to, note.id) : undefined };
  } else if (action === 'answer') {
    const text = clean(b.text);
    if (!note.sent || !text) return send(res, 400, { error: note.sent ? 'text' : 'this note was not sent' });
    if (note.sent.state === 'notdone') note.sent.cancel = undefined; // it was cancelled, and is wanted after all
    note.sent.thread.push({ by: 'person', text, at: now() }); note.sent.state = 'sent'; note.sent.after = note.sent.until = undefined; // an answer means: go on, whatever it waited for
  } else if (action === 'cancel') {
    if (note.sent?.state !== 'waiting') return send(res, 409, { error: 'only what waits for a time can be cancelled' });
    cancel(note, clean(b.text));
  } else if (action === 'state') {
    if (!note.sent || !STATES.includes(b.state)) return send(res, 400, { error: 'state' });
    const text = clean(b.text), until = Date.parse(b.until);
    if (b.state === 'cancelled' && !(text && note.sent.cancel)) return send(res, 400, { error: note.sent.cancel ? 'text: what is given up' : 'only the person cancels: they did not ask for it' });
    if (b.state === 'waiting' && !(text && until > Date.now() && until < Date.now() + WAIT_MAX)) return send(res, 400, { error: 'waiting needs a text, and a time to come (until) in the next 60 days' });
    note.sent.until = b.state === 'waiting' ? new Date(until).toISOString() : undefined;
    if (text) note.sent.thread.push({ by: 'claude', text, decided: (b.state === 'done' && clean(b.decided)) || undefined, checked: (b.state === 'done' && clean(b.checked)) || undefined, at: now() });
    if (b.state === 'waiting') shelve(note, b);
    if (['waiting', 'done', 'notdone'].includes(b.state)) note.sent.cancel = undefined; // it is kept, or over
    if (b.state === 'cancelled') { note.sent.cancel.over = now(); b.state = 'notdone'; } // over without a result, like any that is not done, but because the person said so
    note.sent.state = b.state; if (b.state === 'question') note.points = pointsOf(b.points) || (choicesOf(b.choices) ? [{ choices: choicesOf(b.choices) }] : undefined);
    if (b.state === 'notdone') { save(owner, notes); stopWaiting(note.id, note.sent.cancel ? CALLED_OFF : undefined); }
  } else if (action === 'point') {
    const p = note.points?.[b.i], text = clean(b.text), asks = note.sent?.state === 'question';
    if (!p || !(asks || (note.see && !note.sent))) return send(res, 400, { error: 'nothing to answer there' });
    const was = agreed(note);
    p.answer = text ? { text, at: now() } : undefined;
    if (was && !agreed(note)) news(owner, `took back what they agreed with in note ${note.id}, so it is not confirmed: "${note.text}"`);
    // the answers go back together, after the last one. When the person agrees with all a session decided, it need not be woken.
    if (note.points.every((x) => x.answer) && (asks || note.points.some((x) => x.answer.text !== wentOnWith(x)))) {
      const said = { by: 'person', points: true, at: now(), text: note.points.map((x, i) => (note.points.length > 1 ? `${i + 1}. ${x.text}\n→ ` : '') + x.answer.text).join('\n') };
      if (asks) { note.sent.thread.push(said); note.sent.state = 'sent'; } else note.sent = { to: owner, by: 'person', state: 'sent', at: now(), thread: [said] };
    } else if (agreed(note)) log(owner, 'agreed', note, 'person');
  } else return send(res, 404, { error: 'not found' });
  if (note.sent?.state !== 'question') asksNoMore(before);
  save(owner, notes);
  send(res, 200, note);
}

createServer(async (req, res) => {
  if (!allowed(req)) return send(res, 403, { error: 'origin' });
  const url = new URL(req.url, 'http://x');
  if (req.method === 'GET' && appFile(res, url.pathname)) return; // nothing of the person's is in these files
  if (TOKEN && req.headers['x-notes-token'] !== TOKEN) return send(res, 401, { error: 'token' });
  const [, s, sid, what, id, action] = url.pathname.split('/');
  if (!process.env.NOTES_QUIET && req.method !== 'GET') console.log(now(), req.method, url.pathname);
  if (url.pathname === '/health') return send(res, 200, { ok: true });
  if (s === 'groups') return groupRoutes(req, res, sid);
  if (s === 'page') return pageRoute(req, res);
  if (s === 'config') return send(res, 200, { forks: !!FORK_CMD, max: FORKS_MAX, lang: LANG });
  if (s === 'sessions' && req.method === 'GET' && !sid) return send(res, 200, alone());
  if (s === 'sessions' && req.method === 'PATCH') {
    const name = clean((await body(req)).name).slice(0, 200);
    const mine = groups.flatMap((g) => g.sessions).filter((x) => x.id === sid);
    if (name && mine.some((x) => x.name !== name)) { for (const x of mine) x.name = name; saveGroups(); }
    return send(res, 200, { ok: true });
  }
  if (s !== 's' || !SID.test(sid || '')) return send(res, 404, { error: 'not found' });
  if (what === 'events' && req.method === 'GET') {
    const all = events(sid), after = +(url.searchParams.get('after') || 0);
    return send(res, 200, { events: all.filter((e) => e.n > after), last: all.length });
  }
  if (what === 'inbox' && req.method === 'GET') {
    seen.set(sid, { at: Date.now(), tokens: Math.round((+url.searchParams.get('tokens') || 0) / 1000) * 1000, busy: url.searchParams.get('busy') === '1' });
    return send(res, 200, [...load(sid).filter((n) => n.sent?.to === sid), ...incoming(sid)].filter((n) => (['sent', 'received'].includes(n.sent.state) || due(n)) && !held(n)).sort((a, b) => a.sent.at.localeCompare(b.sent.at)));
  }
  if (what === 'status') return statusRoute(req, res, sid);
  if (what === 'seen' && req.method === 'POST') { look(sid); return send(res, 200, { ok: true }); }
  if (what === 'compact' && req.method === 'POST') { if (member(sid)?.fork) return send(res, 400, { error: 'a fork is closed, not compacted' }); if (!online(sid)) return send(res, 409, { error: 'the session is offline' }); compactNow.add(sid); return send(res, 200, { ok: true }); }
  if (what === 'sheet') return sheetRoute(req, res, sid);
  if (what === 'forks') return forkRoute(req, res, sid);
  if (what !== 'notes') return send(res, 404, { error: 'not found' });
  if (req.method === 'GET' && !id) { settle(sid); const asked = url.searchParams.has('asked') ? near(sid).map((x) => ({ x, n: askedOf(x) })).filter((a) => a.n).map(({ x, n }) => (x === sid ? n : { ...n, from: x })) : []; return send(res, 200, [...visible(sid).map(inLine), ...asked]); }
  if (req.method === 'POST' && !id) {
    const b = await body(req), text = clean(b.text);
    if (!text) return send(res, 400, { error: 'text' });
    if (b.to && b.to !== sid && !inGroups(b.to)) return send(res, 400, { error: 'that session is in no group' });
    if (b.see && load(sid).filter((n) => n.see && !n.sent && !agreed(n)).length >= SEE_MAX) return send(res, 409, { error: `${SEE_MAX} decisions of this session wait for the person already: edit or remove one that matters less` });
    const note = { id: newId(), text, at: now(), by: who(b.by), ...(b.see && !b.to ? { see: true, points: pointsOf(b.points) || [{ choices: choicesOf(b.choices) }] } : {}) };
    // a session that cannot go on without the person: the answer comes back to it like a sent note
    if (b.ask && !b.to) Object.assign(note, { ask: true, points: note.points || pointsOf(b.points) || [{ choices: choicesOf(b.choices) }], sent: { to: sid, by: 'claude', state: 'question', at: note.at, thread: [] } });
    // what a session means to look at later is a note too, so that nothing is planned out of the person's sight
    if (b.until !== undefined && !b.to) {
      const until = Date.parse(b.until); if (!(until > Date.now() && until < Date.now() + WAIT_MAX)) return send(res, 400, { error: 'until: a time to come, in the next 60 days' });
      shelve(note, b); note.sent = { to: sid, by: note.by, state: 'waiting', at: note.at, until: new Date(until).toISOString(), thread: [] };
    }
    if (b.to) note.sent = { to: b.to, by: note.by, state: 'sent', at: note.at, thread: [], after: b.after ? lastOpen(sid, b.to) : undefined };
    save(sid, [...load(sid), note]);
    if (!note.sent) log(sid, 'added', note, note.by);
    return send(res, 200, note);
  }
  if (req.method === 'PUT' && !id) {
    const { order } = await body(req), here = new Set(visible(sid).map((n) => n.id));
    if (!Array.isArray(order)) return send(res, 400, { error: 'order' });
    const at = new Map(order.filter((x) => here.has(x)).map((x, i) => [x, i]));
    for (const [o, list] of [...store]) if (list.some((n) => at.has(n.id))) save(o, list.map((n) => (at.has(n.id) ? { ...n, pos: at.get(n.id) } : n)));
    return send(res, 200, { ok: true });
  }
  if (id?.startsWith(ASK)) return askedRoute(req, res, sid, id.slice(ASK.length), action);
  const owner = ownerOf(sid, id), notes = owner ? load(owner) : [], i = notes.findIndex((n) => n.id === id);
  if (i < 0) return send(res, 404, { error: 'no such note' });
  if (req.method === 'POST') return noteAction(req, res, owner, i, action);
  if (req.method === 'PATCH') {
    const b = await body(req), text = clean(b.text);
    if (!text) return send(res, 400, { error: 'text' });
    const before = notes[i].text; notes[i] = { ...notes[i], text };
    save(owner, notes); if (notes[i].sent?.state !== 'sent') log(hears(owner, notes[i]), 'edited', notes[i], b.by, before);
    return send(res, 200, notes[i]);
  }
  if (req.method === 'DELETE') {
    if (notes[i].sent?.state === 'waiting') { // never without a word: something was going to happen
      if (url.searchParams.get('by') === 'claude') return send(res, 409, { error: 'it waits for its time: answer in it, it is not removed' });
      cancel(notes[i]); save(owner, notes); return send(res, 200, { ok: true, cancelled: true });
    }
    const [gone] = notes.splice(i, 1); asksNoMore(gone);
    if (url.searchParams.get('by') !== 'claude' && OVER.includes(gone.sent?.state)) look(gone.sent.to); // its answer was read
    save(owner, notes); if (!['sent', 'done'].includes(gone.sent?.state)) log(hears(owner, gone), 'closed', gone, url.searchParams.get('by'));
    if (OPEN.includes(gone.sent?.state)) stopWaiting(gone.id, 'which was closed before it was done');
    send(res, 200, { ok: true });
    return;
  }
  send(res, 405, { error: 'method' });
}).listen(PORT, HOST, () => console.log(`claude-code-notes on http://${HOST}:${PORT}, data in ${DATA}`));
