import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Note } from '../types'

// Claude Code Notes, the session side. Claude keeps the notes with the `note` tool; they live on the notes server
// (server/server.mjs), keyed by the claude.ai session id, where the Chrome extension shows them on the session's page.
// Every few seconds this mod reads the person's changes (added, edited, closed) and tells Claude in the conversation.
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

async function api($: EngineInterface, path: string, method = 'GET', body?: unknown): Promise<unknown> {
  const r = await $.http.fetch(SERVER + '/s/' + (await sessionId($)) + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    timeoutMs: 5000,
  })
  if (!r.ok) throw new Error('notes server: ' + r.status + ' ' + r.text.slice(0, 200))
  return JSON.parse(r.text)
}
const list = async ($: EngineInterface) => (await api($, '/notes')) as Note[]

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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'notes', description: 'Show this session\'s sticky notes' })
    await $.tool.register({
      name: 'note',
      description:
        'Sticky notes pinned to THIS session, shown to the person on the session\'s claude.ai page until closed. Use them for what the person ' +
        'must not forget (a reminder for in 2-3 days, a decision waiting on them, an open item). action "add" (text), "edit" (id, text), ' +
        '"remove" (id, once it is done or no longer needed), "list". One short line each, in the person\'s language. The current notes are in the system prompt.',
      isDeferred: false,
      inputSchema: {
        type: 'object',
        properties: { action: { type: 'string', enum: ['add', 'edit', 'remove', 'list'] }, id: { type: 'string' }, text: { type: 'string' } },
        required: ['action'],
        additionalProperties: false,
      },
    })
    $.clock.every(POLL_MS, () => { relay($).catch(() => {}) })
    return next(e)
  })

  on('command.run', { command: 'notes' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Sticky notes' })
    return { text: 'Notes for ' + (await sessionId($)) + ' (also on the session page through the Chrome extension).' }
  })

  on('tool.run', { tool: 'mcp__session-notes__note' }, async ($, e) => {
    // the tool's arguments sit flat on the event, beside `tool`
    const a = e as unknown as { action?: string; id?: string; text?: string }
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
      }
      const l = await list($)
      return { result: (msg ? msg + '\n' : '') + (l.map(n => `${n.id}: ${n.text}`).join('\n') || '(no notes)') }
    } catch (err) {
      return { deny: String((err as Error).message) + ' (start it: node server/server.mjs in the claude-code-notes repo)' }
    }
  })

  // Claude always knows what is pinned, after a reload or a summary too
  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    let l: Note[] = []
    try { l = await list($) } catch { return r }
    while (changes.length && (changes.length > 20 || Date.now() - changes[0].at > 6 * 3600e3)) changes.shift()
    if (!l.length && !changes.length) return r
    const text =
      (l.length ? 'STICKY NOTES pinned to this session (the person sees them on the session page; keep them true with the `note` tool, remove one when it is done):\n' +
        l.map(n => `- ${n.id} (${n.at.slice(0, 16).replace('T', ' ')}, by ${n.by}): ${n.text}`).join('\n') : '') +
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
        {l.map(n => <Text key={n.id}>📌 {n.text}</Text>)}
      </Box>
    )
  })
}
