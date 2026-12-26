export type NoteState = 'sent' | 'received' | 'working' | 'done' | 'question' | 'notdone' | 'waiting' | 'cancelled'
export type Sent = { to: string; by: 'claude' | 'person'; state: NoteState; at: string; until?: string; cancel?: { at: string; until?: string; over?: string }; thread: { by: 'claude' | 'person'; text: string; checked?: string; decided?: string; cancel?: boolean; at: string }[] }
// `from`: the session of the group it was written in, when it is not this one
export type Note = { id: string; text: string; at: string; by: 'claude' | 'person'; sent?: Sent; from?: string; why?: string; plan?: string; see?: boolean; ask?: boolean; points?: { text?: string; choices?: string[]; answer?: { text: string; at: string } }[] }
export type Group = { id: string; master: string; sessions: { id: string; name: string; online?: boolean; fork?: { of: string; n: number; whole?: boolean }; opening?: boolean }[]; parts?: { id: string; name: string; sessions: string[] }[] }
// `of`: the session it belongs to (for a fork, the one it came from); `at`: null when there is none yet; `shared`: the main sheet of the part of the group it is in
export type Sheet = { of: string; name?: string; text: string; at: string | null; shared?: { name: string; text: string; at: string | null } }
// a turn that the usage limit ended: when, when the limit is over, and the note it was working on
export type Cut = { at: number; until: number; note?: string }
// what the sheet has yet to tell: when something was last changed, when the last turn began, up to when the sheet tells it all
export type Track = { changed: number; turn: number; kept: number }

declare module 'claude-code' {
  interface PluginState {
    'session-notes': { cursor: number; cut: Cut | null; track: Track }
  }
}
