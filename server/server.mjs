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
// DELETE /s/:sid/notes/:id?by=person               -> { ok }
// POST   /s/:sid/notes/:id/send   { to, by }       -> note   that session starts working on it
// POST   /s/:sid/notes/:id/answer { text }         -> note   the person answers; the session gets it again
// POST   /s/:sid/notes/:id/state  { state, text }  -> note   the session's side: received, working, done, question, notdone
// GET    /s/:sid/inbox                             -> notes sent to this session that it has not picked up yet
// GET    /s/:sid/events?after=N                    -> { events: [{ n, at, kind, note, before }], last }
//
// GET    /groups                                   -> [{ id, master, sessions: [{ id, name, online }] }]
// PUT    /groups/:id              { master, sessions: [{ id, name }] }   (id "new" makes one) -> group
// DELETE /groups/:id                               -> { ok }
// GET    /page                                     -> { part: { ok, bad } }   when each part of the extension was last seen working on
//                                                     claude.ai's page, and since when it is not, with the shape of the page there
// POST   /page                    { version, ok, bad } -> { ok }   the extension's own check (extension/page.js)
// PATCH  /sessions/:sid           { name }         -> { ok }   a session was renamed on claude.ai
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, readdirSync, writeFileSync, appendFileSync, existsSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

const PORT = +(process.env.PORT || 8260);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = resolve(process.env.DATA || join(import.meta.dirname, '..', 'data'));
const TOKEN = process.env.NOTES_TOKEN || '';
const HOSTS = (process.env.NOTES_HOSTS || '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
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
const saveGroups = () => writeJson(GROUPS, groups);
const seen = new Map(); // session id -> when its mod last asked for its inbox
const online = (sid) => Date.now() - (seen.get(sid) || 0) < 20000;
const withOnline = (g) => ({ ...g, sessions: g.sessions.map((s) => ({ ...s, online: online(s.id) })) });
const inGroups = (sid) => groups.some((g) => g.sessions.some((s) => s.id === sid));

// A sent note makes a session work, so no web page may reach this server: a browser puts the page's origin on such a request
// (only the extension's own passes), and a page that points its own domain at this address is known by the Host it asks for.
const allowed = (req) => {
  const origin = req.headers.origin;
  if (origin && !origin.startsWith('chrome-extension://')) return false;
  const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
  return /^(localhost|[\d.]+|\[[\da-f:]+\]|[\w-]+|[\w.-]+\.ts\.net)$/.test(host) || HOSTS.includes(host);
};

const send = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
const body = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => { s += c; if (s.length > 100000) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(s || '{}') || {}); } catch { ok({}); } }); });
// line breaks are kept (a note can be a paragraph or a list), up to 4000 characters
const clean = (t) => String(t ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);
const who = (by) => (by === 'claude' ? 'claude' : 'person');
const STATES = ['received', 'working', 'done', 'question', 'notdone'];

async function groupRoutes(req, res, id) {
  if (req.method === 'GET' && !id) return send(res, 200, groups.map(withOnline));
  if (req.method === 'PUT' && id) {
    const b = await body(req);
    const sessions = (Array.isArray(b.sessions) ? b.sessions : []).filter((s) => SID.test(s?.id || '')).slice(0, 50)
      .map((s) => ({ id: s.id, name: clean(s.name).slice(0, 200) || s.id }));
    if (new Set(sessions.map((s) => s.id)).size !== sessions.length || sessions.length < 2) return send(res, 400, { error: 'a group is two or more sessions' });
    if (!sessions.some((s) => s.id === b.master)) return send(res, 400, { error: 'the master must be one of them' });
    const at = groups.findIndex((g) => g.id === id);
    if (at < 0 && id !== 'new') return send(res, 404, { error: 'no such group' });
    if (groups.some((g, i) => i !== at && g.sessions.some((s) => sessions.some((x) => x.id === s.id)))) return send(res, 409, { error: 'a session is already in another group' });
    const g = { id: at < 0 ? newId() : id, master: b.master, sessions };
    if (at < 0) groups.push(g); else groups[at] = g;
    saveGroups();
    return send(res, 200, withOnline(g));
  }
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

async function noteAction(req, res, owner, i, action) {
  const b = await body(req), notes = load(owner), note = notes[i];
  if (action === 'send') {
    if (!SID.test(b.to || '')) return send(res, 400, { error: 'to' });
    if (b.to !== owner && !inGroups(b.to)) return send(res, 400, { error: 'that session is in no group' });
    if (note.sent && note.sent.to !== b.to && note.sent.state !== 'done') log(note.sent.to, 'closed', note, 'person');
    note.sent = { to: b.to, by: who(b.by), state: 'sent', at: now(), thread: note.sent?.thread || [] };
  } else if (action === 'answer') {
    const text = clean(b.text);
    if (!note.sent || !text) return send(res, 400, { error: note.sent ? 'text' : 'this note was not sent' });
    note.sent.thread.push({ by: 'person', text, at: now() }); note.sent.state = 'sent';
  } else if (action === 'state') {
    if (!note.sent || !STATES.includes(b.state)) return send(res, 400, { error: 'state' });
    const text = clean(b.text);
    if (text) note.sent.thread.push({ by: 'claude', text, at: now() });
    note.sent.state = b.state;
  } else return send(res, 404, { error: 'not found' });
  save(owner, notes);
  send(res, 200, note);
}

createServer(async (req, res) => {
  if (!allowed(req)) return send(res, 403, { error: 'origin' });
  if (TOKEN && req.headers['x-notes-token'] !== TOKEN) return send(res, 401, { error: 'token' });
  const url = new URL(req.url, 'http://x');
  const [, s, sid, what, id, action] = url.pathname.split('/');
  if (!process.env.NOTES_QUIET && req.method !== 'GET') console.log(now(), req.method, url.pathname);
  if (url.pathname === '/health') return send(res, 200, { ok: true });
  if (s === 'groups') return groupRoutes(req, res, sid);
  if (s === 'page') return pageRoute(req, res);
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
    seen.set(sid, Date.now());
    return send(res, 200, [...load(sid).filter((n) => n.sent?.to === sid), ...incoming(sid)].filter((n) => ['sent', 'received'].includes(n.sent.state)));
  }
  if (what !== 'notes') return send(res, 404, { error: 'not found' });
  if (req.method === 'GET' && !id) return send(res, 200, visible(sid));
  if (req.method === 'POST' && !id) {
    const b = await body(req), text = clean(b.text);
    if (!text) return send(res, 400, { error: 'text' });
    if (b.to && b.to !== sid && !inGroups(b.to)) return send(res, 400, { error: 'that session is in no group' });
    const note = { id: newId(), text, at: now(), by: who(b.by) };
    if (b.to) note.sent = { to: b.to, by: note.by, state: 'sent', at: note.at, thread: [] };
    save(sid, [...load(sid), note]);
    if (!note.sent) log(sid, 'added', note, note.by);
    return send(res, 200, note);
  }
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
    const [gone] = notes.splice(i, 1);
    save(owner, notes); if (!['sent', 'done'].includes(gone.sent?.state)) log(hears(owner, gone), 'closed', gone, url.searchParams.get('by'));
    return send(res, 200, { ok: true });
  }
  send(res, 405, { error: 'method' });
}).listen(PORT, HOST, () => console.log(`claude-code-notes on http://${HOST}:${PORT}, data in ${DATA}`));
