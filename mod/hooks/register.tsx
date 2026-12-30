import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Cut, Group, Note, NoteState, Sheet, Track } from '../types'

// Claude Code Notes, the session side. Claude keeps the notes with the `note` tool; they live on the notes server
// (server/server.mjs), keyed by the claude.ai session id, where the Chrome extension shows them on the session's page.
// Every few seconds this mod reads the person's changes (added, edited, closed) and puts them in Claude's context.
// A note the person SENDS to this session is different: it starts a turn here, and Claude's answer goes back into the note.
// The session also keeps a sheet: its memory, on one page. A new conversation, one that was summarized and every fork start from
// it, so the conversation itself can be thrown away. The sheet follows the work by itself: when a stretch of work is over, and
// before a /clear. A conversation that has grown heavy is compacted by itself.
const SERVER = 'http://127.0.0.1:8260'
const POLL_MS = 4000
const PANE = 'session-notes'
// the last event of the person's this session has relayed (-1: not read yet; the backlog is skipped once)
const cursor = atom({ plugin: 'session-notes', key: 'cursor' } as const, -1)

let sid = ''
// The claude.ai session id (session_…), which is what the extension sees in the page URL; the local id outside claude.ai.
// The first call can come before the connection is up. The local id is then the wrong one, so it is taken only where that server
// is not listed at all; until it answers, this throws and every caller tries again later.
async function sessionId($: EngineInterface): Promise<string> {
  if (sid) return sid
  let why = ''
  try {
    const r = await $.mcp.call('claude-code-remote', 'get_session', {})
    const t = (r.content ?? []).map(c => ('text' in c ? String(c.text) : '')).join('')
    const id = /"id"\s*:\s*"(session_\w+)"/.exec(t)?.[1]
    if (id) return (sid = id)
    why = 'no id in the answer: ' + t.slice(0, 80)
  } catch (err) { why = String((err as Error)?.message ?? err) }
  const c = await $.mcp.connect('claude-code-remote').catch(() => undefined)
  if (c && !c.isConnected && c.reason === 'unlisted') return (sid = await $.session.id())
  void $.ui.log('session id not known yet: ' + why.slice(0, 200), { to: 'debug' })
  throw new Error('the session id is not known yet')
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
const sheet = async ($: EngineInterface) => (await api($, '/sheet')) as Sheet
const setState = ($: EngineInterface, id: string, state: NoteState, text?: string, checked?: string, asks?: object) => api($, '/notes/' + id + '/state', 'POST', { state, text, checked, ...asks })

// ---- notes sent to this session
// Each becomes a prompt of its own, once the session is idle. The note's state on the server is what counts, so one sent while
// this session was off waits there and is picked up when it is back.
const queued = new Set<string>() // handed to the session, its turn not started yet
let turnNote: { turnId: string; id: string } | undefined
// its turn was stopped. Often that is the person saying something more about it: then the turn that starts next goes on with the note.
// Only when none starts within a minute was the work stopped.
let stopped: { id: string; at: number } | undefined
async function letGo($: EngineInterface) {
  if (!stopped || Date.now() - stopped.at < 60_000) return
  const { id } = stopped
  stopped = undefined
  if ((await list($)).find(x => x.id === id)?.sent?.state === 'working') await setState($, id, 'notdone', '(interrupted before it finished)')
}
// the engine puts a line of its own ("The session-notes plugin sent a message:") above a plugin's prompt
const MARK = /(?:^|\n)\[sent note ([0-9a-f]{6})\]/
async function pickUp($: EngineInterface) {
  const { tokens } = (await $.session.usage()).context
  const inbox = (await api($, `/inbox?tokens=${tokens ?? 0}&busy=${busy ? 1 : 0}`)) as Note[]
  if (!inbox.some(n => !queued.has(n.id))) { await tidy($, tokens ?? 0); return keepUp($) }
  const g = await group($).catch(() => undefined)
  for (const n of inbox) {
    if (queued.has(n.id) || !n.sent) continue
    queued.add(n.id)
    const from = g?.sessions.find(s => s.id === n.from)?.name
    const said = n.sent.thread.map(t => t.cancel ? 'The person CANCELLED it' + (t.text ? ', because: ' + t.text : ', and gave no reason') : (t.by === 'claude' ? 'You answered: ' : 'The person answered: ') + t.text).join('\n')
    const sender = n.sent.by === 'claude' ? `Claude, in the session "${from ?? 'another session'}" of this group,` : 'The person'
    await setState($, n.id, 'received')
    if (n.sent.cancel) { void $.prompt.submit({ text: calledOff(n, said) }).catch(() => { queued.delete(n.id) }); continue }
    void $.prompt.submit({
      text: `[sent note ${n.id}] ` + (n.see ? 'The person answered what you decided without them. It is not what you went on with: put it right, also in what was built on it since. You had written:'
        : n.ask ? 'The person answered what you asked in a note, so go on with that work. You had asked:'
          : `${sender} sent this session a sticky note to work on now${from && n.sent.by !== 'claude' ? ` (written on the page of "${from}")` : ''}:`) + `\n\n${n.text}` +
        (said ? `\n\nSo far on this note:\n${said}` : '') +
        (n.why ? `\n\nWhat it is for, as the person was told: ${n.why}` : '') + (n.plan ? `\n\nWhat you planned to do then:\n${n.plan}` : '') +
        (n.sent.until ? `\n\nThe time this note waited for has come (${n.sent.until}): go on with it now.` : '') +
        (n.why ? ' The person was not there while it waited, so the answer has to stand on its own: in the text what happened, in plain words and with the number that matters; in "decided" what follows from it for what it was for (which way it goes now, what you did about it), or that nothing changes and why.' : '') +
        `\n\nDo it. When finished, answer in the note itself with the note tool, in the language of the note, in 2 or 3 short lines at most (more than 450 characters is refused; what more there is to say goes in the conversation): action "done" (what was done, and in "checked" how you made sure of it), ` +
        `"question" (what you need to know; the answer comes back here as a new prompt), "waiting" (with "until" and "why": you can only go on at a certain time, and need nothing from the person; the note wakes you then), or "notdone" (it failed, or will not be done). Note id: ${n.id}. The person reads the answer there.`,
    }).catch(() => { queued.delete(n.id) })
  }
}

// The person called off what a note waited for. They may not see all that falls with it, so they hear that from the session that was to
// do it: at once and in two lines when little is lost, and as one question, before anything is stopped for good, when it is more.
const calledOff = (n: Note, said: string) => {
  const asked = n.sent?.thread.at(-1)?.cancel !== true
  return `[sent note ${n.id}] The person cancelled what this note waited for (it was set for ${n.sent?.cancel?.until}), and it will not wake you then any more:\n\n${n.text}` +
    (n.why ? `\n\nWhat it was for, as they were told: ${n.why}` : '') + (n.plan ? `\n\nWhat you planned to do then:\n${n.plan}` : '') + `\n\nSo far on this note:\n${said}\n\n` +
    (asked
      ? 'You asked about it and they have answered: do what they say now, without arguing again. If it stays cancelled, stop what runs only for it and answer "cancelled". If it is kept, answer "waiting" with "until" and "why" (if that time has passed, do it now and answer "done").'
      : 'Do not do the work itself. First work out what is really given up: what they will not know or cannot decide without it, what then stays as it is today, and what else rests on it (other notes, another session, a program that runs only for it). Take their reason seriously: it may be right, and then say so.\n' +
        '- Little is lost, or their reason holds: stop what runs only for this (only what you started yourself, and nothing that something else uses) and answer "cancelled": what stops, and what they give up by it, or that nothing is lost.\n' +
        '- It costs something they may not have seen, or their reason rests on something that is not so: stop nothing yet and answer "question", once: what they would lose and what you would do, with "choices" such as cancel it anyway, keep it as it was, and a smaller or later version if there is one that makes sense.\n' +
        'If the reason says something that holds for later work too, put it on your sheet.') +
    `\nAnswer with the note tool, in the language of the note, in 2 or 3 short plain lines. Note id: ${n.id}. The person reads the answer there.`
}

// What is planned for later has to be where the person sees it: in a note, with what it is for. A task set for one certain time, more than
// an hour away, is therefore not made with the scheduling tools. Rounds that repeat, and a look at something within the hour, are.
const HOUR = 3600_000
const zoned = (t: string) => { const m = /^(.+?)\[([\w/+-]+)\]$/.exec(t), local = m ? Date.parse(m[1] + 'Z') : NaN; if (!m || isNaN(local)) return Date.parse(t)
  try { const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: m[2], hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(local)).map(x => [x.type, x.value])); return 2 * local - Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`) } catch { return NaN } }
const onceAt = (tool: string, a: { at?: string; delay_minutes?: number; run_once_at?: string; recurring?: boolean; cron?: string }): number | undefined => {
  if (tool.endsWith('__send_later')) return a.delay_minutes ? Date.now() + a.delay_minutes * 60_000 : zoned(a.at ?? '')
  if (tool !== 'CronCreate') return a.run_once_at ? zoned(a.run_once_at) : undefined
  if (a.recurring !== false) return undefined
  const [min = NaN, hour = NaN, day = NaN, month = NaN] = String(a.cron ?? '').trim().split(/\s+/).map(Number), d = new Date() // in the time of this machine
  if (isNaN(min) || isNaN(hour)) return undefined
  const t = new Date(d.getFullYear(), isNaN(month) ? d.getMonth() : month - 1, isNaN(day) ? d.getDate() : day, hour, min)
  if (t.getTime() < d.getTime()) { if (isNaN(day)) t.setDate(t.getDate() + 1); else if (isNaN(month)) t.setMonth(t.getMonth() + 1); else t.setFullYear(t.getFullYear() + 1) }
  return t.getTime()
}
const INSTEAD = 'Not set: what is planned for one certain time goes in a sticky note, so that the person sees it, knows what it is for and can call it off. Use the note tool, action "waiting": "text" (what you will look at or do then, in one or two plain lines), ' +
  '"why" (what they will know or can decide with the result), "until" (the time, with its zone) and "plan" (what you have to know then: paths, commands, what was agreed). Give the "id" if it goes on with a note you have, none for a new one. It wakes you at that time like a scheduled message.'

// Every note gets an answer. If a turn ends without one it may have been forgotten: a while later the session is asked, once. If it
// then stays silent the note says so, and waits for the person like any question. With work of its own still running in the
// background nothing was forgotten, and the end of that work wakes the session: it is asked only if that takes very long.
const ANSWER_MS = 5 * 60_000
const SILENT_MS = 60 * 60_000
let working = 0 // what the last turn left running in the background
const REMIND = '[a note without an answer]'
const reminded = new Set<string>()
async function unanswered($: EngineInterface) {
  const idle = Date.now() - Math.max(turnAt, loadedAt)
  if (busy || keeping || tidying || squeezing || stopped || idle < (working ? SILENT_MS : ANSWER_MS) || (await read($, cut))) return
  const me = await sessionId($), n = (await list($)).find(x => x.sent?.to === me && x.sent.state === 'working')
  if (!n || busy) return
  if (reminded.has(n.id)) {
    if (idle >= SILENT_MS && !working) await setState($, n.id, 'question', '(It stopped an hour ago without saying whether this is done. Write here to have it go on.)')
    return
  }
  reminded.add(n.id)
  void $.prompt.submit({
    text: `${REMIND} An automatic check by the notes extension; nobody wrote this and nothing is wrong. Note ${n.id} is still "working on it", and your turn ended without an answer in it:\n\n${n.text.slice(0, 500)}\n\n` +
      'If that work is over, answer in the note now with the note tool: "done" (with "checked"), "question", "waiting" (with "until" and "why"), "notdone", or "cancelled" if the person called it off. If it goes on in the background, leave the note as it is, say so in one short line, and answer in it when that ends. Start nothing new for this.',
  }).catch(() => { reminded.delete(n.id) })
}

// ---- the sheet follows the work, without anyone having to ask for it or to remember it
// Not while the work goes on: once something was changed (a file, a command that is not read-only) and the session has then been left
// alone for a while. And before a /clear, whatever the conversation was about. It is asked beside the conversation, not in it: one
// request that reads the conversation from the cache and answers with the new sheet, so no turn starts and nothing is added to it.
const QUIET_MS = 8 * 60_000
const WORK = /^(Edit|Write|NotebookEdit|Bash|PowerShell)$/
// when something was last changed, when the last turn began, and up to when the sheet tells it all
const track = atom({ plugin: 'session-notes', key: 'track' } as const, { changed: 0, turn: 0, kept: 0 } as Track)
// kept with the conversation, so that a session that is started again still knows
const mark = ($: EngineInterface, change: (t: Track) => Track) => update($, track, change, { lasts: 'transcript' })
const loadedAt = Date.now()
let keeping = false
let keepFrom = 0 // not before this: it did not work just now
const NOTHING = 'nothing-to-fork' // the engine's word: started again, and no turn since
const KEEP = '[bring the sheet up to date]'
const HOW =
  'Go through the old one line by line: what is finished, was changed since or is contradicted by something later is corrected or taken out, not left beside the new (a line that says "not committed yet" goes once it is committed). ' +
  'Lines under "From the forks", or added at the end, are worked into the rest. Same language and same order as before: a first line with what this session looks after and what it is on now, what the person wants in their words, what is decided (what you decided without the person and they have not agreed with yet is marked as not confirmed, until they do), ' +
  'where the work stands with paths to files, what comes next. No diary, no secrets, at most 7000 characters.'
// undefined: the sheet is true now, or this session keeps none; otherwise why it is not
async function keepSheet($: EngineInterface): Promise<string | undefined> {
  if (keeping) return 'it is being written already'
  keeping = true
  try {
    const from = Date.now(), old = await sheet($)
    if (old.of !== (await sessionId($)) || (!old.at && !(await group($)))) return undefined
    const rows = await $.session.messages({ last: 1 }), last = Array.isArray(rows) ? rows[0] : undefined
    const r = await $.model.fork({ prompt:
      '(From the session-notes plugin, not from the person.) The work has stopped for now. Bring the sheet of this session up to date, so that this conversation could be thrown away this minute and a new one go on from the sheet alone. ' +
      'You have no tools here. Answer straight away with the text of the WHOLE new sheet and nothing around it, or with the one word SAME if nothing in the old one has to change.\n\n' + HOW +
      (last?.role === 'assistant' && last.text ? `\n\nYour last message to the person, in case you do not see it above:\n<last>\n${last.text.slice(0, 6000)}\n</last>` : '') +
      `\n\nThe sheet as it is:\n<sheet>\n${old.text.trim() || '(none yet: write the first one)'}\n</sheet>` })
    if (!r.isAnswered) return r.reason
    const text = r.text.trim().replace(/^<sheet>\s*|\s*<\/sheet>$/g, '')
    if (!/^\W*same\W*$/i.test(text)) {
      if (text.length < 40) return 'the answer was no sheet: ' + text
      if ((await sheet($)).at !== old.at) return 'it was changed meanwhile'
      await api($, '/sheet', 'PUT', { text })
    }
    await mark($, t => ({ ...t, kept: Math.max(t.kept, from) }))
    return undefined
  } catch (err) { return String((err as Error)?.message ?? err) } finally { keeping = false }
}
async function keepUp($: EngineInterface) {
  const now = Date.now(), t = await read($, track)
  if (busy || keeping || tidying || squeezing || t.changed <= t.kept || now < Math.max(turnAt, loadedAt) + QUIET_MS || now < keepFrom || (await read($, cut))) return
  keepFrom = now + 15 * 60_000 // if it does not work
  const why = await keepSheet($)
  if (why) $.ui.log('sheet not brought up to date: ' + why, { to: 'debug' })
  else keepFrom = 0
  if (why !== NOTHING || busy) return
  const s = await sheet($)
  if (s.at && Date.parse(s.at) > t.changed && !s.text.includes('## From the forks')) await mark($, x => ({ ...x, kept: now })) // it was written, just before the restart
  else void $.prompt.submit({ text: `${KEEP} From the session-notes plugin: this session was started again, and its sheet does not have the last work yet. Write it now with the sheet tool (action "write", the whole sheet). ${HOW} Do no other work, and answer in one short line, in the language of the conversation.` }).catch(() => {})
}

// ---- a heavy conversation is made light while nobody is using it: first the sheet is brought up to date, then it is compacted
// Every message sends the whole conversation again. After an hour without use it is no longer cached and costs in full, so this
// happens well before that. Only for a session that has a sheet: without one there is nowhere to keep what matters.
const HEAVY = 150_000
const IDLE_MS = 20 * 60_000
let busy = false
let tidyFrom = 0 // not before this: the usage limit is on
let workedAt = 0 // when the last turn of real work ended, or the session was started again; 0: not since it was last made light
type Tidying = { askedAt: number; workedAt?: number; turnId?: string; ready?: boolean }
let tidying: Tidying | undefined
const TIDY = '[sheet, then compact]'
let asked = false // on the page: now, however long it is
let squeezing = 0 // since when a compaction is under way
function kept($: EngineInterface, why: string) {
  squeezing = 0
  $.ui.log('not compacted: ' + why, { to: 'debug' })
}
// when it will be compacted if nobody uses it
async function dueAt($: EngineInterface, tokens: number): Promise<number | undefined> {
  if (tidying || !workedAt || tokens < HEAVY) return undefined
  if ((await $.env.get('SESSION_NOTES_COMPACT')) === 'off') return undefined // the person wants this conversation kept whole
  const s = await sheet($)
  return s.at && s.of === (await sessionId($)) ? Math.max(workedAt + IDLE_MS, tidyFrom + 5 * 60_000) : undefined
}
async function tidy($: EngineInterface, tokens: number) {
  if (squeezing && Date.now() - squeezing > 5 * 60_000) kept($, 'no answer in 5 minutes')
  if (busy || squeezing || keeping) return
  if (tidying?.ready) {
    tidying = undefined
    workedAt = 0
    squeezing = Date.now()
    // the command, not $.session.compact(): in a session without a terminal that call waits for the next message of the person
    await $.command.run({ command: 'compact', args: 'The session sheet is put back in the context after this, so do not repeat what it says. Keep what it lacks: work that is not finished, background jobs that are running, the last things the person said, and the exact paths and ids in use.' })
      .catch(err => kept($, String((err as Error)?.message ?? err)))
    return
  }
  if (tidying) return
  const due = asked ? 0 : await dueAt($, tokens)
  if (due === undefined || Date.now() < due) return
  asked = false
  const now: Tidying = tidying = { askedAt: Date.now(), workedAt: workedAt || undefined }
  const t = await read($, track)
  const why = Math.max(t.changed, t.turn, 1) > t.kept ? await keepSheet($) : undefined
  if (tidying !== now) return // the person is back
  if (!why) { now.ready = true; return }
  if (why !== NOTHING) { tidying = undefined; tidyFrom = Date.now() + 10 * 60_000; kept($, why); return }
  void $.prompt.submit({
    text: `${TIDY} This conversation has grown to ${Math.round(tokens / 1000)}k tokens and nobody is using it now, so the session-notes plugin will compact it. First bring this session's sheet up to date with ` +
      'the sheet tool (action "write", the whole sheet, also when little has changed: without it nothing is compacted): what the person decided, where the work stands, what is running and what comes next. Whatever is not in it or in the project\'s own files may be lost. ' +
      HOW + ' Do no other work, and answer in one short line, in the language of the conversation.',
  }).catch(() => { tidying = undefined })
}

// ---- what the page shows of this session: what it is doing, what it needs
// The words are claude.ai's own summary of the session (get_session), so this costs nothing of the plan.
// A turn that the usage limit cut is taken up again when the limit is over, so that nobody has to come back to say "go on".
const cut = atom({ plugin: 'session-notes', key: 'cut' } as const, null as Cut | null)
type Seen = { blocked?: string; state?: 'working' | 'idle' | 'stopped'; since?: number; said?: string; needs?: string; words?: string; until?: number }
type Summary = { session_status?: string; task_summary?: string; post_turn_summary?: { needs_action?: string; recent_action?: string; status_detail?: string; status_category?: string }; rate_limit_info?: { status?: string; resetsAt?: number } }
let seen: Seen = {}
let quietTurn = false // the one that is running, or the last one, is only about the sheet
let quiet = false // the last turn was only the sheet and the compaction: nothing for the person to read
let opened = false // claude.ai has it as opened since that turn ended
let title: string | undefined // its name on claude.ai: the notes server knows the others' from their group
let turnAt = 0 // when the turn that is running, or the last one, began or ended
let from = 0 // when the last turn that is over had begun
let spoke = 0 // when the person last wrote in the conversation: only that answers what was asked there
let looks = 0 // how often the summary was read since then
let lookAt = 0
async function summary($: EngineInterface): Promise<Summary> {
  const r = await $.mcp.call('claude-code-remote', 'get_session', {})
  const s = (JSON.parse((r.content ?? []).map(c => ('text' in c ? String(c.text) : '')).join('')) as { ccr?: { session_status?: string; external_metadata?: Summary } }).ccr
  return { ...s?.external_metadata, session_status: s?.session_status }
}
// A fork made from claude.ai's own menu waits, in this session's environment, for a machine to take it, and this session's host
// serves only this one: the notes server is told, and starts it. Seen from here, so it also works for one made on the phone.
// And one whose conversation the person deleted or archived there is over: it is closed here too.
let gone: string[] = [] // forks of this session that are not running
const looked = new Set<string>()
let home: string | undefined // this session's environment
type Row = { id: string; title?: string; session_status?: string; environment_id?: string; unread?: boolean }
async function remote<T>($: EngineInterface, tool: string, args: Record<string, unknown>): Promise<T | undefined> {
  const r = await $.mcp.call('claude-code-remote', tool, args)
  const text = (r.content ?? []).map(c => ('text' in c ? String(c.text) : '')).join('')
  if (r.isError || !text.includes('{"ccr"')) throw new Error(text.slice(0, 200))
  return (JSON.parse(text.slice(text.indexOf('{"ccr"'), text.lastIndexOf('}') + 1)) as { ccr?: T }).ccr
}
async function lookAround($: EngineInterface) {
  for (const id of gone) {
    const s = await remote<Row>($, 'get_session', { session_id: id }).catch(err => (/not found/i.test(String((err as Error)?.message ?? err)) ? null : undefined))
    if (s === null || s?.session_status === 'SESSION_STATUS_ARCHIVED') await server($, '/s/' + id + '/forks', 'DELETE').catch(() => {})
  }
  const rows = (await remote<{ data?: Row[] }>($, 'list_sessions', { limit: 20, mine: true }))?.data ?? []
  const me = await sessionId($), own = rows.find(s => s.id === me)
  title = own?.title ?? title
  opened = !!own && !own.unread && !busy && Date.now() - turnAt > 15_000
  for (const s of rows) {
    if (s.session_status !== 'SESSION_STATUS_PENDING' || looked.has(s.id)) continue
    home ??= (await remote<Row>($, 'get_session', {}))?.environment_id
    const env = (await remote<Row>($, 'get_session', { session_id: s.id }))?.environment_id
    if (!home || !env) continue
    looked.add(s.id)
    if (env === home) await api($, '/forks', 'POST', { adopt: s.id, name: s.title }).catch(() => { looked.delete(s.id) })
  }
}
async function tell($: EngineInterface) {
  const now = Date.now(), c = await read($, cut)
  // the summary comes a little after the turn ends; while one is running it changes as the work goes on
  if (now >= lookAt) {
    lookAt = now + (busy ? 20_000 : [8_000, 20_000, 60_000][looks++] ?? 15 * 60_000)
    const s = await summary($).catch((): Summary => ({})), p = s.post_turn_summary
    // in the middle of a turn, it can stand still until the person picks an answer or allows something
    const halt = busy && s.session_status === 'SESSION_STATUS_REQUIRES_ACTION'
    seen = busy ? { said: s.task_summary, blocked: halt ? (/AskUserQuestion/.test(p?.needs_action ?? '') && s.task_summary) || (p?.status_detail || p?.needs_action || 'your permission').replace(/^Waiting on permission: /, 'allow ') : undefined } : { said: p?.status_detail || p?.recent_action, needs: p?.needs_action }
    // what it said when it asked, whole: the summary has only a line of it
    if (!busy && seen.needs) {
      const rows = await $.session.messages({ last: 1 }).catch(() => undefined), last = Array.isArray(rows) ? rows[0] : undefined
      if (last?.role === 'assistant' && last.text) seen.words = last.text.length > 3900 ? '… ' + last.text.slice(-3900) : last.text
    }
  }
  const back = (await api($, '/status', 'POST', {
    ...(c && !busy ? { said: undefined } : seen), state: squeezing || tidying ? 'compacting' : busy ? 'working' : c ? 'stopped' : 'idle', since: turnAt || undefined, until: c && !busy ? c.until : undefined,
    quiet, read: opened, background: working, spoke, from: busy ? undefined : from || undefined, name: title,
  })) as { compact?: boolean; archive?: string[]; forks?: string[] }
  if (back.compact) asked = true
  gone = back.forks ?? []
  for (const session_id of back.archive ?? []) await $.mcp.call('claude-code-remote', 'archive_session', { session_id }).catch(() => {})
}
// was it the usage limit that ended this turn, and when is it over?
async function limitHit($: EngineInterface): Promise<number | undefined> {
  const last = JSON.stringify(await $.session.messages({ last: 1 }))
  if (!/hit your [\w-]+(?: [\w-]+)? limit/i.test(last)) return undefined
  const i = (await summary($).catch((): Summary => ({}))).rate_limit_info
  if (i?.status === 'rejected' && i.resetsAt && i.resetsAt * 1000 > Date.now()) return i.resetsAt * 1000
  const full = (await $.session.usage()).rateLimits.filter(l => l.percentUsed >= 99 && l.resetsAt).map(l => Date.parse(String(l.resetsAt)))
  return full.length ? Math.max(...full) : undefined
}
async function goOn($: EngineInterface) {
  const c = await read($, cut)
  if (!c || busy || Date.now() < c.until + 60_000) return
  await update($, cut, () => null)
  void $.prompt.submit({
    text: (c.note ? `[sent note ${c.note}] ` : '') + `The usage limit cut your last turn at ${new Date(c.at).toISOString().slice(11, 16)} UTC, and it is over now. Go on from where that turn stopped. First look at what is already done; if nothing is left, say so in one line.` +
      (c.note ? ' When finished, answer in the note, as before.' : ''),
  }).catch(() => {})
}

type NoteEvent = { n: number; kind: 'added' | 'edited' | 'closed' | 'agreed' | 'news'; note: Note; before?: string }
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
      e.kind === 'news' ? e.note.text : e.kind === 'agreed' ? `agreed with what you decided in note ${e.note.id}, it is settled now: "${e.note.text}"`
        : e.kind === 'closed' && e.note.see && !e.note.sent ? `closed note ${e.note.id} without a word on what you decided, so it is still not confirmed: "${e.note.text}"`
        : e.kind === 'closed' ? `closed note ${e.note.id}: "${e.note.text}"`
        : e.kind === 'edited' ? `edited note ${e.note.id} from "${e.before}" to "${e.note.text}"`
          : `added note ${e.note.id}: "${e.note.text}"` })
}
// the person's recent changes, kept 6 hours (the last 20), for the system prompt
const changes: { at: number; line: string }[] = []

const NOTE_MAX = 450 // characters: what a session writes in a note is read at a glance
const NOTE_TOOL: Parameters<EngineInterface['tool']['register']>[0] = {
  name: 'note',
  description:
    'Sticky notes shown to the person on the session\'s claude.ai page until closed. The sessions of a group share them: "list" shows them all. Use them for what the person ' +
    'must not forget (a reminder for in 2-3 days, a decision waiting on them, an open item). action "add" (text), "edit" (id, text), ' +
    '"remove" (id, once it is done or no longer needed), "list". One short line each, in the person\'s language: nothing longer than 450 characters is taken, in any note. The ones of this session are in the system prompt; change one written in another session only if the person asks. ' +
    'For a note SENT to this session to work on: "done", "question", "waiting" or "notdone" (id, text) puts your answer in the note, in 2 or 3 short lines; "done" also needs "checked". Leave the note there, the person closes it. ' +
    '"waiting" is for what can only be done or looked at at a certain time (a test that ends tomorrow): the text says what will happen then, "why" what the person will know or can decide with it, "until" when, "plan" what you need to know then. With the id of a note sent to you it is your answer there; without id it makes a new note of yours. It wakes you then: every one-time task for later goes this way, never through a scheduling tool, so that the person sees it. Its "done" also needs "decided". "cancelled" (id, text: what is given up) only when the person called off a note that waited. "notdone" only when it failed or will not be done; "question" only when the person has to answer. ' +
    '"send" (to, and id or text) hands a note to another session of the group, which starts working on it; only for work the person wants done there. ' +
    'WHEN THE PERSON IS NOT THERE (a round on a schedule, the night) and you decide something they could correct and later work will rest on: "decided" (text), and go on working. First line: what you decided. ' +
    'Below it: why, and what it takes to undo. It must be clear to someone who did not read this conversation. One decision a note, never a result, at most 3 open. Until they answer it is not settled: ' +
    'the sheet calls it "not confirmed", and no later round takes it for a fact. When you cannot go on without them: "question" (text; with id only for a note that was sent to you). ' +
    'Both take "choices" (up to 4 short buttons, what you would do first; with "decided" the first is what you did, and without any the button says Agree) and "questions" (several things in one note). They can always answer in their own words.',
  isDeferred: false,
  inputSchema: {
    type: 'object',
    properties: { action: { type: 'string', enum: ['add', 'edit', 'remove', 'list', 'done', 'question', 'waiting', 'notdone', 'cancelled', 'decided', 'send'] }, id: { type: 'string' }, text: { type: 'string' },
      choices: { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'question, decided: the buttons, a few words each' },
      questions: { type: 'array', maxItems: 5, description: 'question, decided: several things to answer one by one, below the text',
        items: { type: 'object', properties: { text: { type: 'string' }, choices: { type: 'array', items: { type: 'string' }, maxItems: 4 } }, required: ['text'], additionalProperties: false } },
      checked: { type: 'string', description: 'done: how you made sure that it is right (what you ran, opened or compared, with the result), in a few words; or that you could not check it, and why' },
      until: { type: 'string', description: 'waiting: when to go on, with the time zone, like 2027-01-31T21:40:00Z' },
      why: { type: 'string', description: 'waiting: what it is for, in one short plain line for the person: what they will know, or what will be decided, with the result' },
      plan: { type: 'string', description: 'waiting: what you need to know to do it then, if this conversation is gone by that time (paths, commands, what was agreed), in the language of the note; the person can open it. At most 3000 characters' },
      decided: { type: 'string', description: 'done, for a note that waited for its time: what follows from the result, which way it goes now and why; or that nothing changes' },
      to: { type: 'string', description: 'send: the name of the session, as the group lists it' } },
    required: ['action'],
    additionalProperties: false,
  },
}
const SHEET_TOOL: Parameters<EngineInterface['tool']['register']>[0] = {
  name: 'sheet',
  description:
    'The sheet of this session: its memory, on one page, kept outside the conversation. A new conversation, a compacted one and every fork of this session start from it, so it must be true ' +
    'and enough to go on with the work. action "read"; "write" (text: the WHOLE sheet, in place of the old one); "add" (text: one line; the only one a fork may use, on the sheet of the session it came from); "stay" (text: its first whole sheet), only for a fork, and only when the person says that it is to stay: it becomes a lasting session with a sheet of its own. ' +
    '"shared" (text: the WHOLE main sheet, at most 4000 characters): some sessions share one, with only what is common to all of them. Nobody else keeps it: when something in it changes, read it, change that and write it back. ' +
    'It is brought up to date by itself when a stretch of work is over and before a /clear, so do not stop your work for it: write it only when the person asks, or when the plugin does. In the person\'s language, in this order: a first line with what this session looks after and what it is ' +
    'on now (the other sessions see only that line); what the person wants, in their words; what is decided (and what you decided without the person that they have not agreed with yet, marked as not confirmed); where the work stands, with paths to files instead of copies of them; what comes next. Replace what changed and take out what is ' +
    'over: never a diary. At most 8000 characters, no secrets.',
  isDeferred: false,
  inputSchema: {
    type: 'object',
    properties: { action: { type: 'string', enum: ['read', 'write', 'add', 'stay', 'shared'] }, text: { type: 'string' } },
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
    const have = (await $.tool.list()).map(t => t.name)
    for (const tool of [NOTE_TOOL, SHEET_TOOL]) if (!have.includes('mcp__session-notes__' + tool.name)) await $.tool.register(tool)
  } finally { restoring = false }
}

let ticks = 0
export const register: Register = on => {
  on('session.compact', async ($, e, next) => {
    const r = await next(e)
    if (e.trigger === 'precompute') return r
    if (!r.messages) { kept($, r.skip ?? 'refused'); return r }
    squeezing = 0
    return r
  })
  on('session.start', async ($, e, next) => {
    workedAt ||= Date.now() // a long conversation that is started again and left alone is made light too
    await $.command.register({ name: 'notes', description: 'Show this session\'s sticky notes' })
    await $.tool.register(NOTE_TOOL)
    await $.tool.register(SHEET_TOOL)
    $.clock.every(POLL_MS, () => { relay($).catch(() => {}); letGo($).catch(() => {}); keepTool($).catch(() => {}).then(() => pickUp($)).catch(() => {}); if (++ticks % 2 === 0) tell($).then(() => goOn($)).catch(() => {}); if (ticks % 15 === 0) lookAround($).catch(() => {}); if (ticks % 5 === 0) unanswered($).catch(() => {}) })
    return next(e)
  })

  on('tool.call', { tool: /^(mcp__claude-code-remote__(send_later|create_trigger|update_trigger)|CronCreate)$/ }, async ($, e, next) => {
    const at = onceAt(e.tool, e as Parameters<typeof onceAt>[1])
    if (!(at !== undefined && at - Date.now() > HOUR)) return next(e)
    try { await list($) } catch { return next(e) } // no notes server: better out of sight than not at all
    return { deny: INSTEAD }
  })
  on('tool.call', { tool: WORK }, async ($, e, next) => {
    const r = await next(e)
    if (!r.deny && !r.isReadOnly) await mark($, t => ({ ...t, changed: Date.now() })).catch(() => {})
    return r
  })
  // /clear throws the conversation away: what the sheet does not have yet goes into it first. If that fails the first /clear is held
  // back and says so; a second one goes through.
  let heldAt = 0
  on('session.load', async ($, e, next) => {
    if (e.id !== undefined || e.messages?.length) return next(e)
    const t = await read($, track)
    if (Math.max(t.changed, t.turn) > t.kept && Date.now() - heldAt > 10 * 60_000) {
      for (let i = 0; keeping && i < 20; i++) await $.clock.sleep(1000)
      const why = await keepSheet($)
      if (why) { heldAt = Date.now(); return { skip: `The sheet could not be brought up to date (${why}), so nothing was cleared. /clear again clears it anyway.` } }
    }
    const r = await next(e)
    if (r.skip === undefined) { heldAt = workedAt = 0; spoke = Date.now(); // what was asked there is gone too
      tidying = undefined; await mark($, () => ({ changed: 0, turn: 0, kept: Date.now() })).catch(() => {}) }
    return r
  })

  on('prompt.submit', async ($, e, next) => {
    // what another session or a schedule sends can come as "unclassified": not the person
    if (!e.command && ['composer', 'bridge', 'sdk', 'slack-ping'].includes(e.origin.kind)) spoke = Date.now()
    return next(e)
  })
  // the note says "working on it" from the moment its own turn starts, and says so if that turn was cut short
  on('turn.start', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId !== undefined) return r
    busy = true
    quiet = opened = false
    working = 0
    turnAt = Date.now(); lookAt = turnAt + 8_000; seen = {}
    await update($, cut, () => null) // whatever starts it, the session is at work again
    if (e.text.includes(TIDY)) tidying = { askedAt: tidying?.askedAt ?? Date.now(), workedAt: tidying?.workedAt, turnId: e.turnId } // it may have been asked before a restart
    else tidying = undefined // the person is back: not now
    quietTurn = e.text.includes(TIDY) || e.text.includes(KEEP) || e.text.includes(REMIND)
    if (!quietTurn) await mark($, t => ({ ...t, turn: turnAt })).catch(() => {})
    const id = MARK.exec(e.text)?.[1]
    turnNote = id ? { turnId: e.turnId, id } : undefined
    if (stopped && !id && !quietTurn) { turnNote = { turnId: e.turnId, id: stopped.id }; stopped = undefined }
    if (id) { queued.delete(id); reminded.delete(id); await setState($, id, 'working').catch(() => {}) }
    return r
  })
  on('classic.Stop', async ($, e, next) => {
    working = e.background_tasks?.length ?? 0
    return next(e)
  })
  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId !== undefined) return r
    busy = false
    from = turnAt
    turnAt = Date.now(); lookAt = turnAt + 8_000; looks = 0; seen = {}
    const until = e.reason === 'aborted' ? undefined : await limitHit($).catch(() => undefined)
    if (until && tidying?.turnId !== e.turnId) await update($, cut, () => ({ at: turnAt, until, note: turnNote?.turnId === e.turnId ? turnNote.id : undefined }))
    if (until) tidyFrom = until
    quiet = quietTurn
    if (tidying?.turnId === e.turnId) {
      // compacted only if the sheet was written now, or after the last real work; if not, the conversation stays whole
      const at = (await sheet($).catch(() => undefined))?.at
      if (e.reason === 'answer' && !until && at && Date.parse(at) >= (tidying.workedAt ?? tidying.askedAt) - 1000) tidying.ready = true
      else { tidying = undefined; workedAt = until ? turnAt : 0; kept($, until ? 'the usage limit was reached' : 'the sheet was not written') }
    } else workedAt = Date.now()
    if (!turnNote || e.turnId !== turnNote.turnId) return r
    const { id } = turnNote
    turnNote = undefined
    if (e.reason === 'aborted') { stopped = { id, at: Date.now() }; return r }
    if (e.reason === 'answer' || until) return r // cut by the limit: it goes on later, the note stays "working on it"
    const n = (await list($).catch(() => [])).find(x => x.id === id)
    if (n?.sent?.state === 'working') await setState($, id, 'notdone', '(the turn ended with an error)').catch(() => {})
    return r
  })

  on('command.run', { command: 'notes' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Sticky notes' })
    return { text: 'Notes for ' + (await sessionId($)) + ' (also on the session page through the Chrome extension).' }
  })

  on('tool.run', { tool: 'mcp__session-notes__note' }, async ($, e) => {
    // the tool's arguments sit flat on the event, beside `tool`
    const a = e as unknown as { action?: string; id?: string; text?: string; to?: string; until?: string; why?: string; plan?: string; decided?: string; checked?: string; choices?: string[]; questions?: { text: string; choices?: string[] }[] }
    const asks = { choices: a.choices, points: a.questions }
    const text = String(a.text ?? '').trim()
    const said = (x?: string) => String(x ?? '').trim(), checked = said(a.checked), why = said(a.why), plan = said(a.plan), decided = said(a.decided)
    const long = Math.max(text.length, checked.length, why.length, decided.length)
    if (long > NOTE_MAX) return { deny: `too long to read in a note (${long} characters, ${NOTE_MAX} at most): 2 or 3 short lines with what the person has to know. The rest goes in the conversation; for another session, in a file whose path the note gives.` }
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
      } else if (a.action === 'decided' || (a.action === 'question' && !a.id)) {
        if (!text) return { deny: 'text is required' }
        const n = (await api($, '/notes', 'POST', { text, by: 'claude', ...asks, ...(a.action === 'decided' ? { see: true } : { ask: true }) })) as Note
        msg = a.action === 'decided' ? `note ${n.id} is there for the person: go on working` : `asked in note ${n.id}: the answer comes back here as a new prompt`
      } else if (a.action === 'done' || a.action === 'notdone' || a.action === 'question' || a.action === 'waiting' || a.action === 'cancelled') {
        if (!text || (!a.id && a.action !== 'waiting')) return { deny: 'id and text are required' }
        const n = a.id ? (await list($)).find(x => x.id === a.id) : undefined
        if (a.action === 'done' && !checked) return { deny: 'say in "checked" how you made sure of it, or that you could not check it and why' }
        if (a.action === 'done' && n?.why && !decided) return { deny: `this note waited for its time so that the person would know: "${n.why}". Say in "decided" what follows from the result, or that nothing changes and why` }
        const until = String(a.until ?? '')
        if (a.action === 'waiting' && !/(Z|[+-]\d\d:?\d\d)$/.test(until)) return { deny: 'say in "until" when to go on, with the time zone, like 2027-01-31T21:40:00Z' }
        if (a.action === 'waiting' && !why && !n?.why) return { deny: 'say in "why" what it is for: what the person will know, or what will be decided, with the result' }
        if (plan.length > 3000) return { deny: `the plan has ${plan.length} characters, 3000 at most: put the rest in a file and give its path` }
        const more = { until, why: why || undefined, plan: plan || undefined }
        if (!a.id) msg = 'added note ' + ((await api($, '/notes', 'POST', { text, by: 'claude', ...more })) as Note).id
        else { await setState($, a.id, a.action, text, checked || undefined, a.action === 'question' ? asks : a.action === 'waiting' ? more : a.action === 'done' ? { decided: decided || undefined } : undefined); msg = 'answered in note ' + a.id }
        msg += (a.action === 'waiting' ? `: it comes back here as a new prompt at ${new Date(until).toISOString()}` : '')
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
      return { result: (msg ? msg + '\n' : '') + (l.map(n => `${n.id}: ${n.text}` + (n.from ? ` (written in ${g?.sessions.find(s => s.id === n.from)?.name ?? 'another session'})` : '') + (!n.sent ? (n.see ? (n.points?.every(p => p.answer) ? ' [decided without the person, who agreed]' : ' [decided without the person, not confirmed]') : g ? ' [not assigned]' : '') : ` [sent to ${g?.sessions.find(s => s.id === n.sent?.to)?.name ?? n.sent.to}, ${n.sent.state}${n.sent.until ? ' until ' + n.sent.until : ''}]` +
        n.sent.thread.map(t => `\n    ${t.by}: ${t.text}`).join(''))).join('\n') || '(no notes)') }
    } catch (err) {
      return { deny: String((err as Error).message) + ' (start it: node server/server.mjs in the claude-code-notes repo)' }
    }
  })

  on('tool.run', { tool: 'mcp__session-notes__sheet' }, async ($, e) => {
    const a = e as unknown as { action?: string; text?: string }
    const text = String(a.text ?? '').trim()
    try {
      if (a.action !== 'read' && !text) return { deny: 'text is required' }
      const s = (a.action === 'write' ? await api($, '/sheet', 'PUT', { text }) : a.action === 'stay' || a.action === 'shared' ? await api($, '/sheet', 'PUT', { text, [a.action]: true }) : a.action === 'add' ? await api($, '/sheet', 'POST', { text }) : await sheet($)) as Sheet
      if (a.action === 'write' || a.action === 'stay') await mark($, t => ({ ...t, kept: Date.now() }))
      return { result: a.action === 'read' ? (s.at ? `Written ${s.at}:\n\n${s.text}` : '(no sheet yet)') + (s.shared ? `\n\n---- the main sheet of "${s.shared.name}", ${s.shared.at ? `written ${s.shared.at}:\n\n${s.shared.text}` : 'not written yet'}` : '') : `saved (${(a.action === 'shared' ? s.shared?.text ?? '' : s.text).length} characters)` }
    } catch (err) {
      return { deny: String((err as Error).message) }
    }
  })

  // What a conversation starts from. The engine asks for it once, and again after a compaction or /clear.
  on('prompt.context', async ($, e, next) => {
    const r = await next(e)
    try {
      const me = await sessionId($), s = await sheet($), g = await group($), fork = g?.sessions.find(x => x.id === me)?.fork
      if (!s.at && !fork && !s.shared?.at) return r
      const mates = g?.parts?.find(p => p.sessions.includes(s.of))?.sessions.filter(x => x !== me).map(x => `"${g.sessions.find(y => y.id === x)?.name}"`)
      const others = await Promise.all((g?.sessions ?? []).filter(x => x.id !== me && x.id !== s.of && !x.fork && !x.opening).map(async x => {
        const o = (await server($, `/s/${x.id}/sheet`).catch(() => undefined)) as Sheet | undefined
        const first = o?.text.split('\n').map(l => l.replace(/^#+\s*/, '').trim()).find(Boolean)
        return first && `- "${x.name}": ${first.slice(0, 300)}`
      }))
      const text =
        (fork
          ? `This session is a FORK of "${s.name}": a new conversation, opened by the person for one job, that starts from ${fork.whole ? `a copy of the conversation of "${s.name}"` : `the sheet of "${s.name}" and not from its conversation`}. The folder it started in is an empty one of its own; ` +
            'the project is the folder around it, and its files are the real ones, not a copy. Other sessions work on the same files at the same time: look at what changed before touching a file, change only what the job needs, and stage only your own changes. ' +
            'The job comes as a sent note or from the person here. When it is done, first add to the sheet (sheet tool, "add") one line with what was decided or changed that the session must know, then answer the note. ' +
            'The person can close the fork at any time after that: leave nothing running that depends on it, and nothing worth keeping only in this conversation.\n\n'
          : 'The sheet of this session: its memory, which outlives the conversation. Trust it over a summary, and check it against the files before relying on a detail. It is brought up to date by itself once the work stops.\n\n') +
        (s.at ? `Written ${s.at.slice(0, 16).replace('T', ' ')} UTC:\n\n${s.text.trim()}` : `("${s.name}" has no sheet yet: read the project's own files.)`) +
        (s.shared?.at ? `\n\nThe main sheet of "${s.shared.name}", which this session shares with ${mates?.join(', ') || 'others'}: what holds for all of them. Written ${s.shared.at.slice(0, 16).replace('T', ' ')} UTC:\n\n${s.shared.text.trim()}` : '') +
        (others.some(Boolean) ? '\n\nWhat the other sessions of the group are on:\n' + others.filter(Boolean).join('\n') : '')
      return { ...r, blocks: [...r.blocks, { name: 'sessionSheet', text }] }
    } catch { return r }
  })

  // Claude always knows what is pinned, after a reload or a summary too
  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    let l: Note[] = [], g: Group | undefined, me = ''
    // a note sent to another session, or written in one, is that session's business: it stays out of this one's context ("list" shows it)
    try { me = await sessionId($); l = (await list($)).filter(n => (n.sent ? n.sent.to === me && n.sent.state !== 'done' : !n.from)); g = await group($) } catch { return r }
    while (changes.length && (changes.length > 20 || Date.now() - (changes[0]?.at ?? 0) > 6 * 3600e3)) changes.shift()
    if (!l.length && !changes.length && !g) return r
    const label = (s: Group['sessions'][number]) => `"${s.name}"` + (s.id === g?.master ? ' (the master)' : s.fork ? ' (a short-lived fork)' : '') + (s.id === me ? ' (this session)' : '')
    const text =
      (g ? `SESSION GROUP: this session is one of a group of lasting sessions the person keeps on claude.ai: ${g.sessions.map(label).join(', ')}. ` +
        'The master looks over the whole; each thread keeps to its own work. The person sends a note to a session to have it work on something. All of them show the same sticky notes; the ones from the other sessions are read with the `note` tool, "list".' + (l.length || changes.length ? '\n\n' : '') : '') +
      (l.length ? 'STICKY NOTES pinned to this session (the person sees them on the session page; keep them true with the `note` tool, remove one when it is done):\n' +
        l.map(n => `- ${n.id} (${n.at.slice(0, 16).replace('T', ' ')}, by ${n.by}${n.sent ? ', SENT to this session to work on, ' + (n.sent.state === 'question' ? 'waiting for the person to answer you' : n.sent.state === 'waiting' ? `waiting until ${n.sent.until}: it wakes you then` : n.sent.cancel ? 'cancelled by the person' : n.sent.state) : n.see ? (n.points?.every(p => p.answer) ? ', DECIDED by you, and the person AGREED: settled' : ', DECIDED by you without the person, NOT CONFIRMED yet: do not take it for a fact') : ''}): ${n.text}`).join('\n') : '') +
      (changes.length ? (l.length ? '\n\n' : '') +
        'Recent changes to the notes, made by the person, and news from the forks. Information only: do not acknowledge them, mention them or work on them unless the person ' +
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
