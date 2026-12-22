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
    pick: null, // sidebar.js sets it: starts choosing the sessions of a group
    esc: (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]),
    current: () => location.pathname.match(/\/code\/(session_[A-Za-z0-9]+)/)?.[1] || null,
    groupOf: (sid) => api.groups.find((g) => g.sessions.some((s) => s.id === sid)),
    nameOf: (sid) => api.groupOf(sid)?.sessions.find((s) => s.id === sid)?.name || 'another session',
    // the master first, then its threads in the order they were picked
    ordered: (g) => [...g.sessions].sort((a, b) => (b.id === g.master) - (a.id === g.master)),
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
  setInterval(() => { if (!document.hidden) api.refreshGroups(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) api.refreshGroups(); });
  return api;
})();
