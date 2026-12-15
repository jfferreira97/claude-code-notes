export type Note = { id: string; text: string; at: string; by: 'claude' | 'person' }

declare module 'claude-code' {
  interface PluginState {
    'session-notes': { cursor: number }
  }
}
