# Claude Code Notes

Sticky notes on your Claude Code sessions on claude.ai, and groups of sessions that belong together.

- **Notes.** Claude pins what must not be forgotten; you add your own, by typing or by voice. They stay on the session's page until closed.
- **Groups.** Pick the sessions that go together, in claude.ai's own session list, and say which one is the master. Its threads sit under it, like a tree. Pin or move the master and its threads go along. Point at the symbol of a session to read what it means.
- **Send a note.** Hand a note to any session of the group. It starts working on it, and its answer comes back into the same note: done, not done, or a question you answer right there.

![a group in the sidebar, and a note one of its sessions finished](docs/screenshot.png)

## Setup

1. **Server**, on the machine the sessions run on: `node server/server.mjs` (port 8260, on `127.0.0.1`, no dependencies). To use it from another computer, share it privately, e.g. `tailscale serve --bg --tcp 8260 tcp://127.0.0.1:8260`.
2. **Extension**: Chrome → `chrome://extensions` → Developer mode → **Load unpacked** → `extension/`. Click its icon and set the server, e.g. `http://<machine>.<tailnet>.ts.net:8260`.
3. **Mod**, in each session: set `CLAUDE_CODE_PLUGIN_DIRS=<this repo>/mod`, or start Claude Code with `--plugin-dir mod/`.

## Using it

**Where the notes are.** At the bottom of the panel on the right (the side panel or the activity panel, whichever is open), in the session list, or floating anywhere on the page: drag them by their heading and drop them where you want them (minimized too: a panel opens them in its place), or use the button at their top right. They use the page's own fonts and colours, light or dark. The activity panel can be dragged wider by its edge, like the side panel (double click: its own width again).

**Group sessions.** Click the tree button beside the list's heading. Click the sessions that go together; the first is the master, and "Make master" on another moves it. Then *Group*. The arrow on the master folds its threads. The same button edits a group or undoes it.

![choosing the sessions of a group](docs/grouping.png)

**Shared notes.** The sessions of a group show the same notes. Each note says which session has it, or that it is not assigned yet.

**Send a note.** The paper plane, on a note or beside the text box, lists the sessions of the group. A filled dot means the session is online; one that is offline gets the note when it is back.

| On the note | Means |
|---|---|
| sent, in the queue | the session has it, and starts when it finishes what it is doing |
| working on it | it started |
| needs your answer | it asked something: type the answer in the note |
| done ✓ / not done | finished, with a line on what was done or why not |

A note you only pin starts nothing: Claude sees it in its context the next time you talk.
Notes written in, or sent to, another session stay out of a session's context; Claude can still list them.

## How it flows

```
you ──▶ extension ──HTTP──▶ server ◀──HTTP── mod ◀──▶ Claude, in each session
          card + sidebar     notes, groups     note tool, sent notes as prompts
```

Notes are kept per claude.ai session id (`session_…`), as plain JSON in `data/`. A note is one record, shown on the pages of the whole group.

**The session list stays claude.ai's.** Nothing in it is moved or rewritten: rows get an attribute, a stylesheet draws the tree, and two small buttons are added. If the page changes and the rows are not recognised, the list looks as it always did.

**When claude.ai changes its page,** something here will stop working one day. Everything the extension looks for in the page is listed in one file, `extension/page.js`. While you use it, the extension checks that each part still works, and if one has not for about a minute, a line in the notes says which. The server keeps what was found there (`GET /page`: tags and names of attributes, no text), to mend it from. A closed panel or a folded section does not count.

**A sent note makes a session work**, so the server only listens on this machine and refuses requests that come from web pages. For more, set `NOTES_TOKEN` on the server and in the extension's options; the mod does not send one yet, so use it only with notes you do not need sessions to read. If you reach the server by a host name that is not `localhost`, an IP or `*.ts.net`, list it in `NOTES_HOSTS`.

## Test

```
node test/e2e.cjs        # needs playwright and a Chrome that loads unpacked extensions (Chrome for Testing; CHROME=<path>)
```

The real extension, on a stand-in page with claude.ai's own structure, against the real server on a spare port.

MIT
