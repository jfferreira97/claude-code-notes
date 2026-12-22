# Claude Code Notes

Sticky notes on your Claude Code sessions on claude.ai, and groups of sessions that belong together.

- **Notes.** Claude pins what must not be forgotten; you add your own, by typing or by voice. They stay on the session's page until closed.
- **Groups.** Pick the sessions that go together, in claude.ai's own session list, and say which one is the master. Its threads sit under it, like a tree. Pin or move the master and its threads go along. Point at the symbol of a session to read what it means.
- **Send a note.** Hand a note to any session of the group. It starts working on it, and its answer comes back into the same note: done, not done, or a question you answer right there.
- **Sheets.** Each session keeps one page about its work: what is wanted, what was decided, what is open. A new or compacted conversation starts from it, so a long one can be let go.
- **Status.** Under each session's name in the list: what it is doing, what it needs from you, or what it finished.
- **Usage.** How full the plan's 5 hours and week are, and which session or program used them.
- **Forks.** Open a second conversation beside a session, for one job. It starts from the sheet, not from the whole conversation.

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

**Several notes to the same session** wait for each other: it does one, answers in that note, then takes the next. *Only after the one before is done* (offered when you send) ties two together: if the first is not done, the second is not started, and says why.

**What each session is doing** comes from the summary claude.ai itself writes of a session, so it costs nothing. *Needs you*, in amber, is what waits for the person: a decision, or a question in a note.

**Usage.** The percentage in the notes' heading is the window that stops the work first; it turns amber at 80 and red at 95. A click shows both windows and who used them: each session with its agents, and every other program on this machine that uses Claude Code. The shares are read from the records Claude Code keeps in `~/.claude/projects` (token counts only, nothing leaves the server) and weighed by list price, so they are an estimate. Other computers on the same plan count in the percentage, not in the list.

**When the usage runs out in the middle of something,** the session says so, and goes on by itself when it is back.

**The sheet.** The page button in the notes' heading shows it. The session writes it with its `sheet` tool, up to 8,000 characters; earlier versions are kept in `data/`. The first line, what the session looks after and is on now, is all the other sessions see of it. A session that has a sheet, a long conversation (150,000 tokens) and nothing to do for 20 minutes brings the sheet up to date and compacts itself: it goes on from a summary and the sheet. The page button says when that will be, has *Compact now* for doing it at once, and the list says what came of it. One without a sheet is left alone until you press the button.

**Forks.** The branch button opens one, after showing you what it will open and what it starts from. A long note offers it too. Only you open forks, never a session. A fork gets notes like any other session, adds what it learned to the sheet it came from, and closes when you close its last finished note; its conversation then goes to claude.ai's archive. It works on the same files as the session, not on a copy. Two at a time (`NOTES_FORKS_MAX`).

A note you only pin starts nothing: Claude sees it in its context the next time you talk.
Notes written in, or sent to, another session stay out of a session's context; Claude can still list them.

### Setting up forks

How a session is started depends on your machine, so the server runs a command of yours: `NOTES_FORK_CMD`. Without it the button is not shown. It gets these variables:

| | |
|---|---|
| `FORK_ACTION` | `open` or `close` |
| `FORK_OF` | the session it is a fork of (`session_…`) |
| `FORK_N`, `FORK_NAME` | its number, and the name to give it |
| `FORK_SESSION` | on `close`, the fork's own session |

On `open` it starts a Claude Code session with the mod, reachable from claude.ai, and prints its id (`session_…`) on a line; or `error: why`, which is shown to you.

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
