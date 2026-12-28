// Shared by the notes card (content.js) and the session groups in the sidebar (sidebar.js): the server, and the groups.
// The groups live on the notes server, so every browser and every session sees the same ones.
var ccn = (() => {
  const { T } = ccnWords;
  const POLL_MS = 5000;
  const listeners = new Set();
  const call = (path, method, body) => new Promise((ok) => {
    try { chrome.runtime.sendMessage({ path, method, body }, (r) => ok(r || { error: chrome.runtime.lastError?.message || T('no answer') })); }
    catch { ok({ error: T('extension reloaded, refresh the page') }); }
  });
  const api = {
    call,
    groups: [],
    // What a session has for the person, in a line: { mood: needs | done | see | work | stopped, text }; nothing when there is nothing to know.
    // The kind and the time come first, so that only the words are cut when the row is too narrow.
    line(s) {
      const t = s.status; if (!t) return null;
      const at = (ms) => new Date(ms).toLocaleTimeString(ccnWords.locale, { hour: '2-digit', minute: '2-digit' });
      const past = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? '' : m < 60 ? ` ${m} min` : m < 2880 ? ` ${Math.round(m / 60)} h` : ` ${Math.round(m / 1440)} d`; };
      const say = (mood, kind, words) => ({ mood, text: kind + (words ? ' · ' + words : '') });
      if (t.ask) return say('needs', T('Waiting for you'), t.ask);
      if (t.needs && t.state !== 'working') return say('needs', T('Waiting for you'), t.needs);
      if (s.opening) return say('work', T('Opening'));
      if (!s.online) return t.queued ? say('stopped', T('Offline'), T(t.queued > 1 ? '{0} notes waiting' : '{0} note waiting', t.queued)) : t.done ? say('done', T('Done') + past(t.done.at), t.done.text) : null;
      if (t.state === 'working') return say('work', T('Working') + (t.since ? past(t.since) : '') + (t.queued ? T(', {0} next', t.queued) : ''), t.on);
      if (t.state === 'stopped') return say('stopped', T('Out of usage') + (t.until ? T(', back {0}', at(t.until)) : ''));
      if (t.see) return say('see', T('Went on without you'), T('{0} to check', t.see));
      if (t.done && s.id !== api.reading) return say('done', T(t.done.cancelled ? 'Cancelled' : t.done.not ? 'Not done' : 'Done') + past(t.done.at), t.done.text);
      return null;
    },
    reading: null, // the session the person is looking at now
    forks: false, // can this server open forks?
    pick: null, // sidebar.js sets it: starts choosing the sessions of a group
    esc: (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
    current: () => location.pathname.match(/\/code\/(session_[A-Za-z0-9]+)/)?.[1] || null,
    groupOf: (sid) => api.groups.find((g) => g.sessions.some((s) => s.id === sid)),
    nameOf: (sid) => api.groupOf(sid)?.sessions.find((s) => s.id === sid)?.name || T('another session'),
    // the part of its group a session is in, with the forks of its sessions; the master is above them all
    partOf: (g, sid) => { const at = g.sessions.find((s) => s.id === sid)?.fork?.of || sid; return at !== g.master && g.parts?.find((p) => p.sessions.includes(at)) || null; },
    // the master first, then its threads in the order they were picked, a part of the group together where its first one is
    // (a fork comes right after the session it came from)
    ordered: (g) => g.sessions.filter((s) => !s.fork).sort((a, b) => (b.id === g.master) - (a.id === g.master))
      .flatMap((s, i, all) => { const p = api.partOf(g, s.id); return !p ? [s] : all.find((x) => api.partOf(g, x.id) === p) !== s ? [] : p.sessions.map((id) => all.find((x) => x.id === id && id !== g.master)).filter(Boolean); })
      .flatMap((s) => [s, ...g.sessions.filter((f) => f.fork?.of === s.id).sort((a, b) => a.fork.n - b.fork.n)]),
    onGroups: (fn) => { listeners.add(fn); fn(); },
    async refreshGroups() {
      const r = await call('/groups');
      if (r.error || !Array.isArray(r.data)) return;
      const before = JSON.stringify(api.groups);
      api.groups = r.data;
      if (JSON.stringify(r.data) !== before) listeners.forEach((fn) => fn());
    },
  };
  api.refreshGroups();
  call('/config').then((r) => { const other = r.data && ccnWords.set(r.data.lang); if (r.data?.forks) api.forks = true; if (other || r.data?.forks) listeners.forEach((fn) => fn()); });
  setInterval(() => { if (!document.hidden) api.refreshGroups(); }, POLL_MS);
  // A session is read when the person is at the page with it open: they came to it, or moved or typed after it was done.
  let hand = 0, was = null;
  const looks = () => {
    const sid = document.hidden ? null : api.current(), s = sid && api.groupOf(sid)?.sessions.find((x) => x.id === sid);
    if (sid !== was) { if (was !== null) hand = Date.now(); was = sid; }
    const reading = s?.status?.done && hand > s.status.done.at ? sid : null;
    if (reading === api.reading) return;
    api.reading = reading; if (reading) call(`/s/${sid}/seen`, 'POST');
    listeners.forEach((fn) => fn());
  };
  for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { if (Date.now() - hand > 1000) { hand = Date.now(); looks(); } }, { capture: true, passive: true });
  setInterval(looks, 500);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { api.refreshGroups(); } });
  return api;
})();
