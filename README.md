# Claude Code Notes

Sticky notes on your Claude Code sessions on claude.ai, and groups of sessions that belong together.

[![a 100-second demo: five threads at work on one project. One stops and asks two questions, answered with a click. Another works through the night, decides two things alone and says so; in the morning one is agreed with and the other corrected](docs/demo.webp)](docs/demo.mp4)

- **Notes.** Claude pins what must not be forgotten; you add your own, by typing or by voice. They stay on the session's page until closed.
- **Groups.** Pick the sessions that go together, in claude.ai's own session list, and say which one is the master. Its threads sit under it, like a tree. Pin or move the master and its threads go along. Point at the symbol of a session to read what it means.
- **Send a note.** Hand a note to any session of the group. It starts working on it, and its answer comes back into the same note: done, not done, or a question you answer right there.
- **Sheets.** Each session keeps one page about its work: what is wanted, what was decided, what is open. A new or compacted conversation starts from it, so a long one can be let go. It is Claude's memory, kept out of your way.
- **Status.** Under a session's name in the list, only when there is something to know: it asks you something, it finished and you have not looked yet, or what it is working on. Nothing there means nothing for you.
- **Forks.** A second conversation beside a session, for one job: from claude.ai's own menu, or by sending a note to a new one. It sits under the session it came from.
- **On your phone.** The same list and the same notes as a web app, with a button on each session that opens it in the Claude app.

![a group in the sidebar, and a note one of its sessions finished](docs/screenshot.png)

## Setup

1. **Server**, on the machine the sessions run on: `node server/server.mjs` (port 8260, on `127.0.0.1`, no dependencies). To use it from another computer, share it privately, e.g. `tailscale serve --bg --tcp 8260 tcp://127.0.0.1:8260`. The pages speak English; `NOTES_LANG=pt` on the server makes them Portuguese (every word is in `extension/words.js`).
2. **Extension**: Chrome → `chrome://extensions` → Developer mode → **Load unpacked** → `extension/`. Click its icon and set the server, e.g. `http://<machine>.<tailnet>.ts.net:8260`.
3. **Mod**, in each session: set `CLAUDE_CODE_PLUGIN_DIRS=<this repo>/mod`, or start Claude Code with `--plugin-dir mod/`.

## Using it

**Where the notes are.** At the bottom of the panel on the right (the side panel or the activity panel, whichever is open), in the session list, or floating anywhere on the page: drag them by their heading and drop them where you want them (minimized too: a panel opens them in its place), or use the button at their top right. They use the page's own fonts and colours, light or dark. The activity panel can be dragged wider by its edge, like the side panel (double click: its own width again).

**Group sessions.** Click the tree button beside the list's heading. Click the sessions that go together; the first is the master, and "Make master" on another moves it. Then *Group*. The arrow on the master folds its threads. The same button edits a group or undoes it.

![choosing the sessions of a group](docs/grouping.png)

**Work that goes on without you.** A session on a schedule, or left alone for the night, meets things only you can say. When it cannot go on, it asks in a note and stops there. When it can, it decides, goes on, and leaves a violet note: what it decided, and why. *Agree* settles it without waking the session; anything else, a button or your own words, goes back to it at once, to be put right. Until you answer it does not count as settled, and a session has three of these open at most. One note can ask several things; the answers go back together.

**Shared notes.** The sessions of a group show the same notes, in this order: what needs your answer, what is done, what is under way, and the ones nobody has yet. Each says which session has it; click that name to open its conversation.

**Write one down for later.** Enter, or *Save* beside the paper plane: nobody works on it until you send it.

**Send a note.** The paper plane, on a note or beside the text box, lists the sessions of the group. A filled dot means the session is online; one that is offline gets the note when it is back.

**The colour says whose turn it is.** Amber is the only one that needs you.

| Colour | On the note | Means |
|---|---|---|
| amber | stopped until you answer | it asked something: type the answer in the note, or pick one of its buttons. With several questions the answers go back together, after the last one |
| violet | went on, check when you can | it took something for granted and works on: keep it, or say how it is |
| green | done ✓ | finished, with a line on what was done. *Checked:* says how the session made sure of it, or that it could not |
| red | not done | it failed, or will not be done, and says why |
| grey | cancelled | you called it off, and it says what is given up by that |
| blue | working on it | a session is on it now |
| teal | sent, in the queue | the session has it, and starts when it finishes what it is doing |
| teal | waits until 26/12, 21:40, then goes on by itself | it can only go on at that time. *What for:* says what you will know or can decide with the result. The session is woken then; *Reply* has it go on at once. If nobody took it up by then it turns amber: *late* |
| pink | not assigned | written down for some day: nobody works on it until you send it |

**Nothing is planned out of your sight.** What a session means to do or look at later, at one certain time, is a teal note: what will happen, what it is for, and the plan if you open it. The scheduling tools are refused for that (rounds that repeat, and a look at something within the hour, still go through them). When it is done the note says what happened, and under *Decided:* what follows from it.

**Calling it off** is a word with the session, not a click that makes it vanish. Close a teal note, or press *Cancel…*, and say why if you want: from then on it does not happen. The session answers what you give up by it, and the note turns grey. When it costs more than you may have seen, it asks you first, with buttons to cancel it anyway or keep it; a note that waited for this one is not started, and says so.

The amber number in the heading says how many of them wait for you. Open a session that has something for you, and the note that says so comes into view and lights up for a moment. A click on a note's number copies it, and an address in a note is a link.

A note shows the last answer; the ones before it are behind *Show 3 earlier*. A session cannot write more than 450 characters in a note.

**Slide a note:** hold it with the mouse and drag it to the right to send it, or to the left to close it. It lights up when you can let go; Escape puts it back, and a closed note has an Undo for a few seconds. The buttons do the same. A double click edits the text. Drag a note up or down to give it another place in the list: from then on the order is yours, on every device.

**Nothing you write is lost.** What is half written stays with its session, also when you look at another one or the page is loaded again. A note that could not be saved goes back into the box.

**No note is left without an answer.** If a session stops while a note still says *working on it*, it is asked once, 5 minutes later, to answer in it (after an hour, if it has work of its own running in the background). If it still says nothing, an hour later the note turns into a question for you.

**Several notes to the same session** wait for each other: it does one, answers in that note, then takes the next. *Only after the one before is done* (offered when you send) ties two together, also when they go to different sessions: if the first is not done, or you close it unfinished, the second is not started, and says why. Answer in it to have it start anyway. With the mouse on *waiting until #… is done*, the note it waits for stands out.

**The line under a session's name:**

| In the list | Means |
|---|---|
| Went on without you · 1 to check (violet) | it took something for granted and works on: a note says what, and why |
| Waiting for you · … (amber) | it waits for you: a question, a choice to pick, or a permission. It stays until you answer; if the session has worked on since, opening it is enough |
| Done 12 min · … (bold) | it finished, and you have not opened it since. Opening it, here or on another device, or closing the note, takes the line away |
| Working 4 min, 2 next · … | the note it is on, and how many wait behind it |
| Out of usage, back 02:03 | it goes on by itself then |
| nothing | nothing for you |

The words are the note's own, or, for work without a note, the summary claude.ai writes of a session, so they cost nothing. Rows never change places. A folded group says the most urgent of its threads.

**When the usage runs out in the middle of something,** the session says so, and goes on by itself when it is back.

**The sheet.** Up to 8,000 characters, in `data/<session>.sheet.md`; earlier versions are kept beside it. The first line, what the session looks after and is on now, is all the other sessions see of it. It keeps itself up to date, so you can `/clear` whenever you like:

- When the session has changed something (files, commands) and has then been left alone for 8 minutes, the whole sheet is written again: what is done or no longer true comes out. Never in the middle of the work, and not for plain questions.
- `/clear` first puts into it what it does not have yet, also what was only said in the conversation. This takes a few seconds. If it fails, nothing is cleared and you are told why; a second `/clear` goes through.
- A long conversation (150,000 tokens) with nothing to do for 20 minutes is compacted, and goes on from a summary and the sheet. Start the session with `SESSION_NOTES_COMPACT=off` in its environment to keep it whole.

Each time costs one request that reads the conversation, from the cache as a rule, and adds nothing to it. A session outside a group and without a sheet is left alone.

**Forks.** Use *Fork* in claude.ai's own menu, on any device: it has the whole conversation, and is started by itself within about 15 seconds. Or send a note *In a new fork…*: it starts from the sheet, which is lighter, and is named after the note; a long note offers it first. Only you open forks, never a session. A fork works on the same files as its session, not on a copy. It closes when you delete or archive its conversation; closing its notes leaves it open. Two at a time (`NOTES_FORKS_MAX`). If one turns into lasting work, tell it that it stays: it becomes a session like the others, with a sheet of its own.

**Parts of a group.** Some sessions of a group can share a main sheet (up to 4,000 characters) with what holds for all of them. Each starts with it, beside its own, and is told when another one changes it. In the list they are together, one step in, under a heading with the name of the part; it folds like the group, and then says what one of them has for you.

A note you only pin starts nothing: Claude sees it in its context the next time you talk.
Notes written in, or sent to, another session stay out of a session's context; Claude can still list them.

### On a phone

Open the server's address in the phone's browser (`http://<machine>.<tailnet>.ts.net:8260`) and add it to the home screen. There is nothing else to install or to host.

<img src="docs/phone.png" width="300" alt="the groups and the notes on a phone">

It is the extension itself, running on a page of its own, so it looks and works the same and changes with it. Touch a session to see its notes; the button at the end of its row opens the conversation in the Claude app, and + starts a new one. Slide a note to send or close it, hold it and move it to give it another place, touch it twice to edit it. The end of a row says when the session last answered, or shows a dot while it works.

Sessions in no group are listed too. What a session asked in its conversation, which is not on this page, is there as a question in the notes, and your answer goes back to it. A permission, or a choice in the middle of its work, can only be given in Claude.

Over plain http a phone gives a page no microphone: use the one on its keyboard.

### Setting up forks

How a session is started depends on your machine, so the server runs a command of yours: `NOTES_FORK_CMD`. Without it there are no forks. It gets these variables:

| | |
|---|---|
| `FORK_ACTION` | `open`, `close`, or `stay` (it is a lasting session from now on: do not stop it) |
| `FORK_OF` | the session it is a fork of (`session_…`) |
| `FORK_N`, `FORK_NAME` | its number, and the name to give it |
| `FORK_SESSION` | on `close` and `stay`, the fork's own session; on `open`, only for one made from claude.ai's menu: it exists already, so start it (`claude remote-control --session-id …`) instead of making one |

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

`test/words.cjs` fails when a word on the page, a row of the table of colours above or a state the mod knows is not in step with `extension/words.js`, the one list of them. `test/later.cjs` runs the mod with a stand-in for the engine (it needs `typescript`): what a session may plan, and what it is told when the time comes or when you call it off.

The real extension, on a stand-in page with claude.ai's own structure, against the real server on a spare port. `test/comfort.cjs` takes the server away while something is being written, and looks at what is left. `test/same.cjs` opens the extension and the phone page side by side and fails when a note, a line, a button or what an action does is not the same in both.

MIT
