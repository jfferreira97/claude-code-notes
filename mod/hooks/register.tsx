import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Group, Note, NoteState } from '../types'

// Claude Code Notes, the session side. Claude keeps the notes with the `note` tool; they live on the notes server
// (server/server.mjs), keyed by the claude.ai session id, where the Chrome extension shows them on the session's page.
// Every few seconds this mod reads the person's changes (added, edited, closed) and puts them in Claude's context.
// A note the person SENDS to this session is different: it starts a turn here, and Claude's answer goes back into the note.
const SERVER = 'http://127.0.0.1:8260'
const POLL_MS = 4000
const PANE = 'session-notes'
// the last event of the person's this session has relayed (-1: not read yet; the backlog is skipped once)
const cursor = atom({ plugin: 'session-notes', key: 'cursor' } as const, -1)

let sid = ''
// The claude.ai session id (session_…), which is what the extension sees in the page URL; the local id outside claude.ai.
async function sessionId($: EngineInterface): Promise<string> {
  if (sid) return sid
  try {
    const r = await $.mcp.call('claude-code-remote', 'get_session', {})
    const t = (r.content ?? []).map(c => ('text' in c ? String(c.text) : '')).join('')
    const id = (JSON.parse(t) as { ccr?: { id?: string } }).ccr?.id
    if (id) return (sid = id)
  } catch {}
  return (sid = await $.session.id())
}

const api = async ($: EngineInterface, path: string, method = 'GET', body?: unknown) => server($, '/s/' + (await sessionId($)) + path, method, body)
async function server($: EngineInterface, path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const r = await $.http.fetch(SERVER + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    timeoutMs: 5000,
  })
  if (!r.ok) throw new Error('notes server: ' + r.status + ' ' + r.text.slice(0, 200))
  return JSON.parse(r.text)
}
const list = async ($: EngineInterface) => (await api($, '/notes')) as Note[]
const group = async ($: EngineInterface) => {
  const me = await sessionId($)
  return ((await server($, '/groups')) as Group[]).find(g => g.sessions.some(s => s.id === me))
}
const setState = ($: EngineInterface, id: string, state: NoteState, text?: string) => api($, '/notes/' + id + '/state', 'POST', { state, text })

// ---- notes sent to this session
// Each becomes a prompt of its own, once the session is idle. The note's state on the server is what counts, so one sent while
// this session was off waits there and is picked up when it is back.
const queued = new Set<string>() // handed to the session, its turn not started yet
let turnNote: { turnId: string; id: string } | undefined
// the engine puts a line of its own ("The session-notes plugin sent a message:") above a plugin's prompt
const MARK = /(?:^|\n)\[sent note ([0-9a-f]{6})\]/
async function pickUp($: EngineInterface) {
  const inbox = (await api($, '/inbox')) as Note[]
  if (!inbox.some(n => !queued.has(n.id))) return
  const g = await group($).catch(() => undefined)
  for (const n of inbox) {
    if (queued.has(n.id) || !n.sent) continue
    queued.add(n.id)
    const from = g?.sessions.find(s => s.id === n.from)?.name
    const said = n.sent.thread.map(t => (t.by === 'claude' ? 'You answered: ' : 'The person answered: ') + t.text).join('\n')
    const sender = n.sent.by === 'claude' ? `Claude, in the session "${from ?? 'another session'}" of this group,` : 'The person'
    await setState($, n.id, 'received')
    void $.prompt.submit({
      text: `[sent note ${n.id}] ${sender} sent this session a sticky note to work on now${from && n.sent.by !== 'claude' ? ` (written on the page of "${from}")` : ''}:\n\n${n.text}` +
        (said ? `\n\nSo far on this note:\n${said}` : '') +
        `\n\nDo it. When finished, answer in the note itself with the note tool, in the language of the note and in a line or two: action "done" (what was done), ` +
        `"notdone" (why not), or "question" (what you need to know; the answer comes back here as a new prompt). Note id: ${n.id}. The person reads the answer there.`,
    }).catch(() => { queued.delete(n.id) })
  }
}

type NoteEvent = { n: number; kind: 'added' | 'edited' | 'closed'; note: Note; before?: string }
async function relay($: EngineInterface) {
  const r = (await api($, '/events?after=0')) as { events: NoteEvent[]; last: number }
  const seen = await read($, cursor)
  if (seen < 0) { await update($, cursor, () => r.last); return }
  const fresh = r.events.filter(e => e.n > seen)
  if (!fresh.length) return
  await update($, cursor, () => r.last)
  // No prompt is sent: a note is often a "btw for later", and a turn started for it would cut into the work in progress.
  // The change only joins the system prompt (see prompt.compose), where Claude reads it at its next turn.
  const now = Date.now()
  for (const e of fresh)
    changes.push({ at: now, line:
      e.kind === 'closed' ? `closed note ${e.note.id}: "${e.note.text}"`
        : e.kind === 'edited' ? `edited note ${e.note.id} from "${e.before}" to "${e.note.text}"`
          : `added note ${e.note.id}: "${e.note.text}"` })
}
// the person's recent changes, kept 6 hours (the last 20), for the system prompt
const changes: { at: number; line: string }[] = []

const NOTE_TOOL: Parameters<EngineInterface['tool']['register']>[0] = {
  name: 'note',
  description:
    'Sticky notes shown to the person on the session\'s claude.ai page until closed. The sessions of a group share them: "list" shows them all. Use them for what the person ' +
    'must not forget (a reminder for in 2-3 days, a decision waiting on them, an open item). action "add" (text), "edit" (id, text), ' +
    '"remove" (id, once it is done or no longer needed), "list". One short line each, in the person\'s language. The ones of this session are in the system prompt; change one written in another session only if the person asks. ' +
    'For a note SENT to this session to work on: "done", "notdone" or "question" (id, text) puts your answer in the note; leave the note there, the person closes it. ' +
    '"send" (to, and id or text) hands a note to another session of the group, which starts working on it; only for work the person wants done there.',
  isDeferred: false,
  inputSchema: {
    type: 'object',
    properties: { action: { type: 'string', enum: ['add', 'edit', 'remove', 'list', 'done', 'notdone', 'question', 'send'] }, id: { type: 'string' }, text: { type: 'string' },
      to: { type: 'string', description: 'send: the name of the session, as the group lists it' } },
    required: ['action'],
    additionalProperties: false,
  },
}
// claude.ai sends a session its list of MCP servers, this tool's own among them; Claude Code then drops ours and, in a Remote Control
// session, refuses the one sent: notes still arrived but could not be answered. So the tool is put back whenever it is gone.
let restoring = false
async function keepTool($: EngineInterface) {
  if (restoring) return
  restoring = true
  try {
    if (!(await $.tool.list()).some(t => t.name === 'mcp__session-notes__note')) await $.tool.register(NOTE_TOOL)
  } finally { restoring = false }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'notes', description: 'Show this session\'s sticky notes' })
    await $.tool.register(NOTE_TOOL)
    $.clock.every(POLL_MS, () => { relay($).catch(() => {}); keepTool($).catch(() => {}).then(() => pickUp($)).catch(() => {}) })
    return next(e)
  })

  // the note says "working on it" from the moment its own turn starts, and says so if that turn was cut short
  on('turn.start', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId !== undefined) return r
    const id = MARK.exec(e.text)?.[1]
    turnNote = id ? { turnId: e.turnId, id } : undefined
    if (id) { queued.delete(id); await setState($, id, 'working').catch(() => {}) }
    return r
  })
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (!turnNote || e.turnId !== turnNote.turnId) return r
    const { id } = turnNote
    turnNote = undefined
    if (e.reason === 'answer') return r
    const n = (await list($).catch(() => [])).find(x => x.id === id)
    if (n?.sent?.state === 'working') await setState($, id, 'notdone', e.reason === 'aborted' ? '(interrupted before it finished)' : '(the turn ended with an error)').catch(() => {})
    return r
  })

  on('command.run', { command: 'notes' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Sticky notes' })
    return { text: 'Notes for ' + (await sessionId($)) + ' (also on the session page through the Chrome extension).' }
  })

  on('tool.run', { tool: 'mcp__session-notes__note' }, async ($, e) => {
    // the tool's arguments sit flat on the event, beside `tool`
    const a = e as unknown as { action?: string; id?: string; text?: string; to?: string }
    const text = String(a.text ?? '').trim()
    try {
      let msg = ''
      if (a.action === 'add') {
        if (!text) return { deny: 'text is required' }
        msg = 'added note ' + ((await api($, '/notes', 'POST', { text, by: 'claude' })) as Note).id
      } else if (a.action === 'edit') {
        if (!a.id || !text) return { deny: 'id and text are required' }
        await api($, '/notes/' + a.id, 'PATCH', { text, by: 'claude' }); msg = 'edited note ' + a.id
      } else if (a.action === 'remove') {
        if (!a.id) return { deny: 'id is required' }
        await api($, '/notes/' + a.id + '?by=claude', 'DELETE'); msg = 'removed note ' + a.id
      } else if (a.action === 'done' || a.action === 'notdone' || a.action === 'question') {
        if (!a.id || !text) return { deny: 'id and text are required' }
        await setState($, a.id, a.action, text); msg = 'answered in note ' + a.id
      } else if (a.action === 'send') {
        const g = await group($), want = String(a.to ?? '').trim().toLowerCase(), me = await sessionId($)
        const to = g?.sessions.find(s => s.id !== me && (s.name.toLowerCase() === want || s.id === a.to))
        if (!to) return { deny: 'no such session in this group. Sessions: ' + (g?.sessions.filter(s => s.id !== me).map(s => s.name).join(', ') || '(this session is in no group)') }
        if (a.id) await api($, '/notes/' + a.id + '/send', 'POST', { to: to.id, by: 'claude' })
        else if (text) await api($, '/notes', 'POST', { text, by: 'claude', to: to.id })
        else return { deny: 'id or text is required' }
        msg = 'sent to ' + to.name + (to.online ? '' : ' (offline now, it gets it when it is back)')
      }
      const l = await list($)
      const g = await group($).catch(() => undefined)
      return { result: (msg ? msg + '\n' : '') + (l.map(n => `${n.id}: ${n.text}` + (n.from ? ` (written in ${g?.sessions.find(s => s.id === n.from)?.name ?? 'another session'})` : '') + (!n.sent ? (g ? ' [not assigned]' : '') : ` [sent to ${g?.sessions.find(s => s.id === n.sent?.to)?.name ?? n.sent.to}, ${n.sent.state}]` +
        n.sent.thread.map(t => `\n    ${t.by}: ${t.text}`).join(''))).join('\n') || '(no notes)') }
    } catch (err) {
      return { deny: String((err as Error).message) + ' (start it: node server/server.mjs in the claude-code-notes repo)' }
    }
  })

  // Claude always knows what is pinned, after a reload or a summary too
  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    let l: Note[] = [], g: Group | undefined
    const me = await sessionId($)
    // a note sent to another session, or written in one, is that session's business: it stays out of this one's context ("list" shows it)
    try { l = (await list($)).filter(n => (n.sent ? n.sent.to === me && n.sent.state !== 'done' : !n.from)); g = await group($) } catch { return r }
    while (changes.length && (changes.length > 20 || Date.now() - (changes[0]?.at ?? 0) > 6 * 3600e3)) changes.shift()
    if (!l.length && !changes.length && !g) return r
    const label = (s: Group['sessions'][number]) => `"${s.name}"` + (s.id === g?.master ? ' (the master)' : '') + (s.id === me ? ' (this session)' : '')
    const text =
      (g ? `SESSION GROUP: this session is one of a group of lasting sessions the person keeps on claude.ai: ${g.sessions.map(label).join(', ')}. ` +
        'The master looks over the whole; each thread keeps to its own work. The person sends a note to a session to have it work on something. All of them show the same sticky notes; the ones from the other sessions are read with the `note` tool, "list".' + (l.length || changes.length ? '\n\n' : '') : '') +
      (l.length ? 'STICKY NOTES pinned to this session (the person sees them on the session page; keep them true with the `note` tool, remove one when it is done):\n' +
        l.map(n => `- ${n.id} (${n.at.slice(0, 16).replace('T', ' ')}, by ${n.by}${n.sent ? ', SENT to this session to work on, ' + (n.sent.state === 'question' ? 'waiting for the person to answer you' : n.sent.state) : ''}): ${n.text}`).join('\n') : '') +
      (changes.length ? (l.length ? '\n\n' : '') +
        'Recent changes the person made to the notes. Information only: do not acknowledge them, mention them or work on them unless the person ' +
        'asks in the conversation. Just keep them in mind (a closed note may mean that thing is off).\n' +
        changes.map(c => `- ${new Date(c.at).toISOString().slice(11, 16)} UTC: ${c.line}`).join('\n') : '')
    return { sections: [...r.sections, { id: 'session-notes:list', text, scope: 'session' as const }] }
  })

  // the same notes in a terminal pane, for sessions run in a terminal
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    let l: Note[] = []
    try { l = await list($) } catch {}
    return (
      <Box flexDirection="column">
        {l.length === 0 && <Text dimColor>No notes.</Text>}
        {l.map(n => <Text key={n.id}>📌 {n.text}{n.sent ? ' [' + n.sent.state + ']' : ''}</Text>)}
      </Box>
    )
  })
}
