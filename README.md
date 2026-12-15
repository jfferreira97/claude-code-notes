# Claude Code Notes

Sticky notes pinned to a Claude Code session, shown on the session's page on claude.ai.

Claude adds a note when something must not be forgotten. You see it on the page until it is closed.
Close or edit one, and Claude hears it in the conversation within seconds.

![notes on a session page](docs/screenshot.png)

## Parts

| | |
|---|---|
| `server/` | Notes per session id, no dependencies. `node server/server.mjs` (port 8260, `127.0.0.1`). |
| `extension/` | Chrome extension. A card on every `claude.ai/code/session_…` page: add, edit (click), close (✕), minimise, drag. |
| `mod/` | Claude Code mod for the session. Gives Claude a `note` tool, puts the notes in its system prompt, relays your changes as a message. |
| `test/e2e.cjs` | The real extension on a stand-in session page against the real server. |

## Setup

1. Run the server on the machine the session runs on, and make it reachable from your browser privately, e.g. `tailscale serve --bg --tcp 8260 tcp://127.0.0.1:8260`.
2. Chrome → `chrome://extensions` → Developer mode → **Load unpacked** → `extension/`. Click its icon and set the server, e.g. `http://<machine>.<tailnet>.ts.net:8260`.
3. Load the mod in the session: `--plugin-dir mod/`, or copy `mod/` into the session's mods folder.

## How it flows

```
Claude ──note tool──▶ mod ──HTTP──▶ server ◀──HTTP── extension ◀── you
                       ▲                │
                       └── your changes (events, polled every 4 s) → message to Claude
```

Notes are keyed by the claude.ai session id (`session_…`), which the mod reads from the session itself.
Only your changes become events; Claude already knows its own.

## Test

```
node test/e2e.cjs        # needs playwright and a Chrome that loads unpacked extensions (Chrome for Testing)
```

MIT
