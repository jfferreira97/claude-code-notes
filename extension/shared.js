// Shared by the notes card (content.js) and the session groups in the sidebar (sidebar.js): the server, and the groups.
// The groups live on the notes server, so every browser and every session sees the same ones.
var ccn = (() => {
  const POLL_MS = 5000;
  const listeners = new Set();
  const call = (path, method, body) => new Promise((ok) => {
    try { chrome.runtime.sendMessage({ path, method, body }, (r) => ok(r || { error: chrome.runtime.lastError?.message || 'no answer' })); }
    catch { ok({ error: 'extension reloaded, refresh the page' }); }
  });
  const api = {
    call,
    groups: [],
    // What a session has for the person, in a line: { mood: needs | done | see | work | stopped, text }; nothing when there is nothing to know.
    // The kind and the time come first, so that only the words are cut when the row is too narrow.
    line(s) {
      const t = s.status; if (!t) return null;
      const at = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const past = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? '' : m < 60 ? ` ${m} min` : m < 2880 ? ` ${Math.round(m / 60)} h` : ` ${Math.round(m / 1440)} d`; };
      const say = (mood, kind, words) => ({ mood, text: kind + (words ? ' · ' + words : '') });
      if (t.ask) return say('needs', 'Waiting for you', t.ask);
      if (t.needs && t.state !== 'working') return say('needs', 'Waiting for you', t.needs);
      if (s.opening) return say('work', 'Opening');
      if (!s.online) return t.queued ? say('stopped', 'Offline', `${t.queued} note${t.queued > 1 ? 's' : ''} waiting`) : t.done ? say('done', 'Done' + past(t.done.at), t.done.text) : null;
      if (t.state === 'working') return say('work', `Working${t.since ? past(t.since) : ''}${t.queued ? `, ${t.queued} next` : ''}`, t.on);
      if (t.state === 'stopped') return say('stopped', 'Out of usage' + (t.until ? ', back ' + at(t.until) : ''));
      if (t.done && s.id !== api.reading) return say('done', (t.done.not ? 'Not done' : 'Done') + past(t.done.at), t.done.text);
      if (t.see) return say('see', 'Went on without you', `${t.see} to check`);
      return null;
    },
    reading: null, // the session the person is looking at now
    forks: false, // can this server open forks?
    pick: null, // sidebar.js sets it: starts choosing the sessions of a group
    esc: (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
    current: () => location.pathname.match(/\/code\/(session_[A-Za-z0-9]+)/)?.[1] || null,
    groupOf: (sid) => api.groups.find((g) => g.sessions.some((s) => s.id === sid)),
    nameOf: (sid) => api.groupOf(sid)?.sessions.find((s) => s.id === sid)?.name || 'another session',
    // the master first, then its threads in the order they were picked
    // (a fork comes right after the session it came from)
    ordered: (g) => g.sessions.filter((s) => !s.fork).sort((a, b) => (b.id === g.master) - (a.id === g.master))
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
  call('/config').then((r) => { if (r.data?.forks) { api.forks = true; listeners.forEach((fn) => fn()); } });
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
