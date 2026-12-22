// What used the plan, and how much of it: read from the records Claude Code keeps of every conversation on this machine
// (~/.claude/projects/**/*.jsonl). Only the token counts, the model, the time and the folder are read out of them, never a text.
// Plan limits are not published in tokens, so each answer is weighed by its list price: good for "who used most", not a bill.
import { open, readdir, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join, basename, relative } from 'node:path';

// dollars per million tokens: input, output, and a cache read as a share of the input (platform.claude.com pricing, December 2026)
const PRICES = [[/fable|mythos/, 8, 40, 0.025], [/opus-5-[5-9]/, 4, 20, 0.05], [/opus/, 5, 25, 0.1], [/sonnet-5/, 2, 10, 0.05], [/sonnet/, 3, 15, 0.1], [/haiku-5/, 0.1, 0.5, 0.1], [/haiku/, 1, 5, 0.1]];
function weigh(model, u) {
  let [, inp, out, read] = PRICES.find(([re]) => re.test(model)) || PRICES[1];
  const cached = u.cache_read_input_tokens || 0, wrote = u.cache_creation_input_tokens || 0, hour = Math.min(wrote, u.cache_creation?.ephemeral_1h_input_tokens || 0);
  if (/haiku-5/.test(model) && (u.input_tokens || 0) + cached + wrote > 100_000) { inp *= 5; out *= 5; }
  return ((u.input_tokens || 0) * inp + (wrote - hour) * inp * 1.25 + hour * inp * 2 + cached * inp * read + (u.output_tokens || 0) * out) / 1e6;
}
const SLOT = 10 * 60_000, WEEK = 7 * 86400_000, CHUNK = 4 << 20;
const pause = () => new Promise((ok) => setImmediate(ok));

export function usageOf(dir = join(process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude'), 'projects')) {
  const files = new Map();  // path -> { size, tail, folder }: read up to here, and the last bytes read, to tell a file that was written anew
  const answers = new Map(); // answer id -> { slot, key, usd }: an answer is recorded several times while it is written, and again when resumed
  let running = null, at = 0;

  function line(text, f, path) {
    if (!text.includes('"usage"') || !text.includes('"assistant"')) return;
    let j; try { j = JSON.parse(text); } catch { return; }
    const m = j.message, when = Date.parse(j.timestamp);
    if (j.type !== 'assistant' || !m?.usage || !m.id || !(when > Date.now() - WEEK) || m.model === '<synthetic>') return;
    if (!f.folder && j.cwd) f.folder = j.cwd;
    const usd = weigh(m.model || '', m.usage), old = answers.get(m.id);
    if (!old) answers.set(m.id, { slot: Math.floor(when / SLOT) * SLOT, path, usd }); else if (usd > old.usd) old.usd = usd;
  }
  async function readFile(path, size) {
    let f = files.get(path);
    if (f?.size === size) return;
    const h = await open(path, 'r');
    try {
      if (f) { const t = Buffer.alloc(f.tail.length); if (size < f.size) f = null; else { await h.read(t, 0, t.length, f.size - t.length); if (!t.equals(f.tail)) f = null; } }
      if (!f) files.set(path, f = { size: 0, tail: Buffer.alloc(0), folder: '' });
      let rest = Buffer.alloc(0), pos = f.size;
      while (pos < size) {
        const b = Buffer.alloc(Math.min(CHUNK, size - pos)), { bytesRead } = await h.read(b, 0, b.length, pos);
        if (!bytesRead) break;
        pos += bytesRead;
        const all = Buffer.concat([rest, b.subarray(0, bytesRead)]), end = all.lastIndexOf(10);
        if (end >= 0) for (const l of all.toString('utf8', 0, end).split('\n')) line(l, f, path);
        rest = Buffer.from(all.subarray(end + 1));
        await pause();
      }
      // a line that is still being written is read again next time
      f.size = pos - rest.length;
      const from = Math.max(0, f.size - 64); f.tail = Buffer.alloc(f.size - from); await h.read(f.tail, 0, f.tail.length, from);
    } finally { await h.close(); }
  }
  async function walk(d) {
    for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
      const p = join(d, e.name);
      if (e.isDirectory()) await walk(p);
      else if (e.name.endsWith('.jsonl')) { const s = await stat(p).catch(() => null); if (s && s.mtimeMs > Date.now() - WEEK) await readFile(p, s.size).catch(() => {}); }
    }
  }
  const refresh = () => (running ||= walk(dir).then(() => {
    for (const [id, a] of answers) if (a.slot < Date.now() - WEEK - SLOT) answers.delete(id);
    at = Date.now();
  }).finally(() => { running = null; }));

  // [{ id?, name, share }] since a moment. known: the id Claude Code itself gives a conversation -> { id, name } of its session
  function since(from, known) {
    const sums = new Map(); let total = 0;
    for (const a of answers.values()) {
      if (a.slot < from - SLOT / 2) continue;
      const parts = relative(dir, a.path).replace(/\.jsonl$/, '').split(/[\\/]/), s = parts.map((p) => known[p]).find(Boolean);
      const folder = files.get(a.path)?.folder || parts[0], temp = folder.toLowerCase().startsWith(tmpdir().toLowerCase()) || /[\\/]te?mp[\\/]/i.test(folder);
      // a program that starts Claude in a folder of its own each time (mkdtemp adds six characters) is one program
      const name = s?.name || (temp ? basename(folder.replace(/\\/g, '/')).replace(/[-_.][A-Za-z0-9]{6}$/, '') : basename(folder.replace(/\\/g, '/'))), key = s?.id || (temp ? 'p:' : 'f:') + name;
      const r = sums.get(key) || { id: s?.id, name, program: !s && temp || undefined, usd: 0 }; r.usd += a.usd; total += a.usd; sums.set(key, r);
    }
    return [...sums.values()].sort((a, b) => b.usd - a.usd).map(({ usd, ...r }) => ({ ...r, share: total ? Math.round((usd / total) * 1000) / 10 : 0 })).filter((r) => r.share >= 0.5);
  }
  return { refresh, since, get at() { return at; } };
}
