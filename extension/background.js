// All calls to the notes server go through here: a page on https://claude.ai may not fetch an http server itself.
chrome.runtime.onMessage.addListener((msg, _from, reply) => {
  (async () => {
    const { server = '', token = '' } = await chrome.storage.sync.get(['server', 'token']);
    if (!server) return reply({ error: 'no-server' });
    try {
      const r = await fetch(server.replace(/\/+$/, '') + msg.path, {
        method: msg.method || 'GET',
        headers: { 'content-type': 'application/json', ...(token ? { 'x-notes-token': token } : {}) },
        body: msg.body ? JSON.stringify(msg.body) : undefined,
      });
      reply(r.ok ? { data: await r.json() } : { error: 'http ' + r.status });
    } catch (e) { reply({ error: String(e.message || e) }); }
  })();
  return true;
});
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
