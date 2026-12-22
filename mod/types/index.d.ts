export type NoteState = 'sent' | 'received' | 'working' | 'done' | 'question' | 'notdone'
export type Sent = { to: string; by: 'claude' | 'person'; state: NoteState; at: string; thread: { by: 'claude' | 'person'; text: string; at: string }[] }
// `from`: the session of the group it was written in, when it is not this one
export type Note = { id: string; text: string; at: string; by: 'claude' | 'person'; sent?: Sent; from?: string }
export type Group = { id: string; master: string; sessions: { id: string; name: string; online?: boolean }[] }

declare module 'claude-code' {
  interface PluginState {
    'session-notes': { cursor: number }
  }
}
