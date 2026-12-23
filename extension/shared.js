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
    usage: null, // how full the plan is and who used it: { windows, used }
    // what a session is doing, in a line: { mood: work | needs | stopped | idle, text }
    line(s) {
      const t = s.status; if (!t) return null;
      const at = (ms) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }), past = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'now' : m < 60 ? m + ' min' : m < 2880 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + ' days'; };
      if (t.needs && t.state !== 'working') return { mood: 'needs', text: 'Needs you: ' + t.needs };
      if (!s.online) return { mood: 'idle', text: 'Offline' };
      if (t.state === 'compacting') return { mood: 'work', text: 'Making its conversation shorter' };
      if (t.state === 'working') return { mood: 'work', text: (t.said || 'Working') + (t.since && Date.now() - t.since > 60000 ? ' · ' + past(t.since) : '') };
      if (t.state === 'stopped') return { mood: 'stopped', text: t.until ? `Out of usage, goes on by itself at ${at(t.until)}` : 'Out of usage' };
      if (t.compacted?.why) return { mood: 'idle', text: `Not compacted: ${t.compacted.why} · ${past(t.compacted.at)}` };
      if (t.compacted) return { mood: 'idle', text: `Compacted, it was ${Math.round(t.compacted.from / 1000)}k${s.tokens < t.compacted.from ? `, now ${Math.round(s.tokens / 1000)}k` : ''} · ${past(t.compacted.at)}` };
      return t.said ? { mood: 'idle', text: t.said + (t.since ? ' · ' + past(t.since) : '') } : null;
    },
    forks: false, // can this server open forks?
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
  api.refreshUsage = async () => { const r = await call('/usage'); if (r.data?.windows) { const was = JSON.stringify(api.usage); api.usage = r.data; if (JSON.stringify(r.data) !== was) listeners.forEach((fn) => fn()); } };
  api.refreshUsage(); setInterval(() => { if (!document.hidden) api.refreshUsage(); }, 60000);
  api.refreshGroups();
  call('/config').then((r) => { if (r.data?.forks) { api.forks = true; listeners.forEach((fn) => fn()); } });
  setInterval(() => { if (!document.hidden) api.refreshGroups(); }, POLL_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { api.refreshGroups(); api.refreshUsage(); } });
  return api;
})();
