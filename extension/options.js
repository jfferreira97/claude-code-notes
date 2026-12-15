const $ = (id) => document.getElementById(id);
chrome.storage.sync.get(['server', 'token'], async (v) => {
  let def = ''; try { def = (await (await fetch(chrome.runtime.getURL('config.json'))).json()).server || ''; } catch {}
  $('server').value = v.server || def; $('token').value = v.token || '';
  chrome.runtime.sendMessage({ path: '/health' }, (r) => { $('s').textContent = r?.data?.ok ? 'connected' : 'not reachable: ' + (r?.error || '?'); });
});
$('save').onclick = async () => {
  await chrome.storage.sync.set({ server: $('server').value.trim(), token: $('token').value.trim() });
  chrome.runtime.sendMessage({ path: '/health' }, (r) => { $('s').textContent = r?.data?.ok ? 'saved, server reachable' : 'saved, server not reachable: ' + (r?.error || '?'); });
};
