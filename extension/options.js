const $ = (id) => document.getElementById(id);
chrome.storage.sync.get(['server', 'token'], (v) => { $('server').value = v.server || ''; $('token').value = v.token || ''; });
$('save').onclick = async () => {
  await chrome.storage.sync.set({ server: $('server').value.trim(), token: $('token').value.trim() });
  chrome.runtime.sendMessage({ path: '/health' }, (r) => { $('s').textContent = r?.data?.ok ? 'saved, server reachable' : 'saved, server not reachable: ' + (r?.error || '?'); });
};
