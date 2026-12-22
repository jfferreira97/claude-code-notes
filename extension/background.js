// All calls to the notes server go through here: a page on https://claude.ai may not fetch an http server itself.
chrome.runtime.onMessage.addListener((msg, _from, reply) => {
  (async () => {
    let { server = '', token = '' } = await chrome.storage.sync.get(['server', 'token']);
    // zero setup: config.json beside the extension (not in git) names your server, used until you set another
    if (!server) { try { const c = await (await fetch(chrome.runtime.getURL('config.json'))).json(); server = c.server || ''; token = token || c.token || ''; } catch { /* no config.json */ } }
    if (!server) return reply({ error: 'no-server' });
    try {
      const r = await fetch(server.replace(/\/+$/, '') + msg.path, {
        method: msg.method || 'GET',
        headers: { 'content-type': 'application/json', ...(token ? { 'x-notes-token': token } : {}) },
        body: msg.body ? JSON.stringify(msg.body) : undefined,
        signal: AbortSignal.timeout(8000), // a server that does not answer shows as an error, not as an empty card
      });
      const data = await r.json().catch(() => null);
      reply(r.ok ? { data } : { error: data?.error || 'http ' + r.status, status: r.status });
    } catch (e) { reply({ error: (e.name === 'TimeoutError' ? 'no answer from ' + server + ' (is Tailscale on?)' : String(e.message || e)) }); }
  })();
  return true;
});
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
