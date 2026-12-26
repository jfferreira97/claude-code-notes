// The extension's own files run on this page as they are. This stands in for the few things Chrome gives an extension: its
// storage, and the way to the notes server, which here is where the page comes from.
var chrome = (() => {
  const KEY = 'ccn.', read = (k) => { try { return JSON.parse(localStorage.getItem(KEY + k)) ?? undefined; } catch { return undefined; } };
  const FIXED = { mode: 'left', lookEvery: 2e9 }; // the notes stay under the list; claude.ai's page is not here to be checked
  let asked = false;
  async function call({ path, method = 'GET', body }) {
    // what only the extension on claude.ai can know: that its page changed, a session's new name, that a conversation was read
    if (path === '/page' || path.startsWith('/sessions/')) return { data: {} };
    if (method === 'GET' && /^\/s\/\w+\/notes$/.test(path)) path += '?asked=1'; // the conversation is not on this page: what was asked there comes as a note
    const token = read('token');
    try {
      const r = await fetch(path, { method, cache: 'no-store', keepalive: method !== 'GET', headers: { 'content-type': 'application/json', ...(token ? { 'x-notes-token': token } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(8000) });
      const data = await r.json().catch(() => null);
      if (r.status === 401 && !asked) { asked = true; const t = prompt(ccnWords.T('Notes server token')); if (t) { localStorage.setItem(KEY + 'token', JSON.stringify(t.trim())); location.reload(); } }
      return r.ok ? { data } : { error: data?.error || 'http ' + r.status, status: r.status };
    } catch { return { error: ccnWords.T('no answer (is Tailscale on?)') }; }
  }
  return {
    runtime: { lastError: null, sendMessage: (msg, reply) => { call(msg).then(reply); }, getManifest: () => ({ version: 'app' }) },
    storage: {
      local: {
        get: (keys, then) => { const v = {}; for (const k of [keys].flat()) { const x = FIXED[k] ?? read(k); if (x !== undefined) v[k] = x; } queueMicrotask(() => then(v)); },
        set: (v) => { for (const [k, x] of Object.entries(v)) localStorage.setItem(KEY + k, JSON.stringify(x)); },
        remove: (k) => localStorage.removeItem(KEY + k),
      },
      onChanged: { addListener() {} },
    },
  };
})();
