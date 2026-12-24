// What the server does with a decision a session took without the person, and with a question it cannot go on without.
process.env.NOTES_SETTLE_MS = '0';
const A = 'session_e2eAlone';
require('./harness.cjs')(async ({ ok, raw, as, SID }) => {
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop' }, { id: A, name: 'Research' }] });
  const a = as(A), m = as(SID), all = () => a('/notes'), one = async (id) => (await all()).find((n) => n.id === id), kinds = async () => (await a('/events')).events.map((e) => e.kind);
  const made = []; for (const t of ['one\nwhy', 'two', 'three']) made.push(await a('/notes', 'POST', { text: t, by: 'claude', see: true }));
  const more = await raw(`/s/${A}/notes`, 'POST', { text: 'four', by: 'claude', see: true });
  ok(more.status === 409 && /3 decisions/.test((await more.json()).error), 'three decisions wait for the person at most');
  ok((await a('/inbox')).length === 0, 'they do not come back to the session as work');
  ok((await raw('/groups').then((r) => r.json()))[0].sessions.find((s) => s.id === A).status.see === 3, 'its status counts them');
  await a('/sheet', 'PUT', { text: 'On the research now. One is not confirmed.' }); await new Promise((r) => setTimeout(r, 30));
  await m(`/notes/${made[0].id}/point`, 'POST', { i: 0, text: 'Agree' });
  ok((await kinds()).at(-1) === 'agreed' && !(await one(made[0].id)).sent && (await a('/inbox')).length === 0, 'agreed with: the session hears of it, and is not woken');
  ok(!!(await one(made[0].id)), 'it stays until the sheet has it');
  await m(`/notes/${made[0].id}/point`, 'POST', { i: 0, text: '' }); const last = (await a('/events')).events.at(-1);
  ok(last.kind === 'news' && last.note.text.includes('not confirmed') && last.note.text.includes(made[0].id), 'an agreement taken back: the session hears that it is not confirmed');
  await m(`/notes/${made[0].id}/point`, 'POST', { i: 0, text: 'Agree' });
  await a('/sheet', 'PUT', { text: 'On the research now. One is settled.' }); ok(!(await one(made[0].id)), 'and goes away by itself after that');
  await m(`/notes/${made[1].id}/point`, 'POST', { i: 0, text: 'No, leave them in' }); const got = (await a('/inbox'))[0];
  ok(got?.id === made[1].id && got.see && got.sent.thread[0].text === 'No, leave them in', 'not agreed with: it comes back to the session, with their words');
  ok((await raw(`/s/${A}/notes/${made[1].id}/point`, 'POST', { i: 0, text: 'again' })).status === 400, 'an answer that was sent is not changed any more');
  await m(`/notes/${made[2].id}`, 'DELETE'); ok((await kinds()).at(-1) === 'closed', 'closed without a word: the session hears that too');
  const q = await a('/notes', 'POST', { text: 'Which of the two budgets?', by: 'claude', ask: true, choices: ['This year', 'Next year'] });
  ok(q.sent.to === A && q.sent.state === 'question' && !(await a('/inbox')).some((n) => n.id === q.id), 'a question of its own waits for the person');
  await m(`/notes/${q.id}/point`, 'POST', { i: 0, text: 'This year' }); ok((await a('/inbox')).some((n) => n.id === q.id && n.ask && n.sent.thread.at(-1).text === 'This year'), 'and the answer brings it back to work');
  const open = await a('/notes', 'POST', { text: 'What is missing?', by: 'claude', ask: true }); ok(open.points.length === 1 && !open.points[0].choices, 'also one without buttons');
});
