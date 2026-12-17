// claude-code-notes server: sticky notes per Claude Code session, no dependencies.
// The Chrome extension (on claude.ai/code) and the Claude Code mod (in the session) both talk to it.
// Every change the person makes is also logged as an event, which the mod relays to Claude.
//
//   node server/server.mjs            PORT=8260 HOST=127.0.0.1 DATA=./data NOTES_TOKEN=(optional)
//
// GET    /s/:sid/notes                         -> [{ id, text, at, by }]
// POST   /s/:sid/notes        { text, by }     -> note
// PATCH  /s/:sid/notes/:id    { text, by }     -> note
// DELETE /s/:sid/notes/:id?by=person           -> { ok }
// GET    /s/:sid/events?after=N                -> { events: [{ n, at, kind, note, before }], last }
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync, appendFileSync, existsSync, renameSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';

const PORT = +(process.env.PORT || 8260);
const HOST = process.env.HOST || '127.0.0.1';
const DATA = resolve(process.env.DATA || join(import.meta.dirname, '..', 'data'));
const TOKEN = process.env.NOTES_TOKEN || '';
mkdirSync(DATA, { recursive: true });

const SID = /^[\w-]{4,80}$/;
const file = (sid, ext) => join(DATA, sid + ext);
const load = (sid) => { try { return JSON.parse(readFileSync(file(sid, '.json'), 'utf8')); } catch { return []; } };
const save = (sid, notes) => { const f = file(sid, '.json'); writeFileSync(f + '.tmp', JSON.stringify(notes, null, 1)); renameSync(f + '.tmp', f); };
const events = (sid) => existsSync(file(sid, '.events.jsonl'))
  ? readFileSync(file(sid, '.events.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
// only the person's changes become events: Claude already knows what it did itself
const log = (sid, kind, note, by, before) => {
  if (by === 'claude') return;
  const n = events(sid).length + 1;
  appendFileSync(file(sid, '.events.jsonl'), JSON.stringify({ n, at: new Date().toISOString(), kind, note, before }) + '\n');
};

const send = (res, code, body) => {
  res.writeHead(code, {
    'content-type': 'application/json', 'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS', 'access-control-allow-headers': 'content-type,x-notes-token',
  });
  res.end(JSON.stringify(body));
};
const body = (req) => new Promise((ok) => { let s = ''; req.on('data', (c) => { s += c; if (s.length > 20000) req.destroy(); }); req.on('end', () => { try { ok(JSON.parse(s || '{}')); } catch { ok({}); } }); });
// line breaks are kept (a note can be a paragraph or a list), up to 4000 characters
const clean = (t) => String(t ?? '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 4000);

createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (TOKEN && req.headers['x-notes-token'] !== TOKEN) return send(res, 401, { error: 'token' });
  const url = new URL(req.url, 'http://x');
  const [, s, sid, what, id] = url.pathname.split('/');
  if (!process.env.NOTES_QUIET) console.log(new Date().toISOString(), req.method, url.pathname);
  if (url.pathname === '/health') return send(res, 200, { ok: true });
  if (s !== 's' || !SID.test(sid || '')) return send(res, 404, { error: 'not found' });
  const notes = load(sid);
  if (what === 'events' && req.method === 'GET') {
    const all = events(sid), after = +(url.searchParams.get('after') || 0);
    return send(res, 200, { events: all.filter((e) => e.n > after), last: all.length });
  }
  if (what !== 'notes') return send(res, 404, { error: 'not found' });
  if (req.method === 'GET' && !id) return send(res, 200, notes);
  if (req.method === 'POST' && !id) {
    const b = await body(req), text = clean(b.text);
    if (!text) return send(res, 400, { error: 'text' });
    const note = { id: randomBytes(3).toString('hex'), text, at: new Date().toISOString(), by: b.by === 'claude' ? 'claude' : 'person' };
    save(sid, [...notes, note]); log(sid, 'added', note, note.by);
    return send(res, 200, note);
  }
  const i = notes.findIndex((n) => n.id === id);
  if (i < 0) return send(res, 404, { error: 'no such note' });
  if (req.method === 'PATCH') {
    const b = await body(req), text = clean(b.text);
    if (!text) return send(res, 400, { error: 'text' });
    const before = notes[i].text; notes[i] = { ...notes[i], text };
    save(sid, notes); log(sid, 'edited', notes[i], b.by, before);
    return send(res, 200, notes[i]);
  }
  if (req.method === 'DELETE') {
    const [gone] = notes.splice(i, 1);
    save(sid, notes); log(sid, 'closed', gone, url.searchParams.get('by'));
    return send(res, 200, { ok: true });
  }
  send(res, 405, { error: 'method' });
}).listen(PORT, HOST, () => console.log(`claude-code-notes on http://${HOST}:${PORT}, data in ${DATA}`));
