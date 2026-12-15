// Claude Code Notes: a small sticky-note card on every claude.ai/code/session_… page.
// The notes belong to that session. Closing or editing one is logged by the server, and the session's mod tells Claude.
(() => {
  const POLL_MS = 4000;
  let sid = null, notes = [], open = true, err = '', editing = null, timer = null, loaded = false;

  const call = (path, method, body) => new Promise((ok) => {
    try { chrome.runtime.sendMessage({ path, method, body }, (r) => ok(r || { error: chrome.runtime.lastError?.message || 'no answer' })); }
    catch (e) { ok({ error: 'extension reloaded, refresh the page' }); }
  });

  // ---- the card, in a shadow root so claude.ai's styles and ours never mix
  const host = document.createElement('div');
  host.id = 'claude-code-notes';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host{all:initial}
    .card{position:fixed;z-index:2147483000;width:260px;font:12.5px/1.35 ui-sans-serif,system-ui,sans-serif;color:#2b2615;
      background:#fff6c7;border:1px solid #e9d77a;border-radius:10px;box-shadow:0 6px 22px rgba(0,0,0,.18);overflow:hidden}
    .head{display:flex;align-items:center;gap:6px;padding:6px 8px;background:#fde98a;cursor:move;user-select:none;font-weight:600}
    .head .t{flex:1}.head button{all:unset;cursor:pointer;padding:0 4px;opacity:.7}.head button:hover{opacity:1}
    ul{list-style:none;margin:0;padding:4px 0;max-height:46vh;overflow:auto}
    li{display:flex;gap:6px;align-items:flex-start;padding:5px 8px;border-bottom:1px dashed #ead98f}
    li:last-child{border-bottom:0}
    .txt{flex:1;white-space:pre-wrap;word-break:break-word;cursor:text}
    .txt[contenteditable]{outline:1px solid #d1b93c;background:#fffbe3;border-radius:3px;padding:1px 2px}
    .meta{display:block;font-size:10.5px;opacity:.55;margin-top:2px}
    .x{all:unset;cursor:pointer;opacity:.45;padding:0 2px;font-size:13px}.x:hover{opacity:1;color:#b3261e}
    .add{display:flex;border-top:1px solid #ead98f}
    .add input{all:unset;flex:1;padding:6px 8px;font:inherit}.add input::placeholder{color:#a3955a}
    .empty,.err{padding:6px 8px;opacity:.6}.err{color:#b3261e;opacity:.9}
    .pill{position:fixed;z-index:2147483000;font:600 12px system-ui;background:#fde98a;color:#2b2615;border:1px solid #e9d77a;
      border-radius:999px;padding:4px 10px;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.18)}
  </style><div class="wrap"></div>`;
  const wrap = root.querySelector('.wrap');
  let pos = { right: 18, top: 70 };
  chrome.storage.local.get(['pos', 'open'], (v) => { if (v.pos) pos = v.pos; if (v.open === false) open = false; draw(); });

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const when = (iso) => { const d = new Date(iso); return d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
  const place = (el) => { el.style.top = pos.top + 'px'; el.style.right = pos.right + 'px'; };

  function draw() {
    if (!sid) { host.remove(); return; }
    if (!host.isConnected) document.documentElement.appendChild(host);
    if (!open) {
      wrap.innerHTML = `<div class="pill" title="Claude Code Notes">📌 ${notes.length}</div>`;
      const p = wrap.firstChild; place(p); p.onclick = () => { open = true; chrome.storage.local.set({ open }); draw(); };
      return;
    }
    if (editing) return; // never redraw under the person's typing
    wrap.innerHTML = `<div class="card"><div class="head"><span class="t">📌 Notes</span><button class="min" title="Minimize">–</button></div>
      ${err ? `<div class="err">${esc(err)}</div>` : ''}
      ${notes.length ? `<ul>${notes.map((n) => `<li data-id="${n.id}"><span class="txt" title="Click to edit">${esc(n.text)}<span class="meta">${n.by === 'claude' ? 'Claude' : 'you'} · ${when(n.at)}</span></span><button class="x" title="Close this note">✕</button></li>`).join('')}</ul>`
        : (err ? '' : loaded ? '<div class="empty">No notes in this session.</div>' : '<div class="empty">Loading…</div>')}
      <div class="add"><input placeholder="Add a note…" maxlength="500"></div></div>`;
    const card = wrap.firstChild; place(card);
    card.querySelector('.min').onclick = () => { open = false; chrome.storage.local.set({ open }); draw(); };
    drag(card, card.querySelector('.head'));
    card.querySelectorAll('li').forEach((li) => {
      const id = li.dataset.id, n = notes.find((x) => x.id === id), txt = li.querySelector('.txt');
      li.querySelector('.x').onclick = async () => { notes = notes.filter((x) => x.id !== id); draw(); await call(`/s/${sid}/notes/${id}?by=person`, 'DELETE'); refresh(); };
      txt.onclick = () => {
        if (editing) return;
        editing = id; txt.textContent = n.text; txt.contentEditable = 'plaintext-only'; txt.focus();
        document.getSelection().selectAllChildren(txt); document.getSelection().collapseToEnd();
        const done = async (keep) => {
          if (editing !== id) return; editing = null;
          const t = txt.textContent.replace(/\s+/g, ' ').trim();
          if (keep && t && t !== n.text) { n.text = t; draw(); await call(`/s/${sid}/notes/${id}`, 'PATCH', { text: t, by: 'person' }); }
          refresh();
        };
        txt.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(true); } if (e.key === 'Escape') done(false); };
        txt.onblur = () => done(true);
      };
    });
    const input = card.querySelector('.add input');
    input.onkeydown = async (e) => {
      e.stopPropagation(); // claude.ai's own shortcuts stay out of it
      if (e.key !== 'Enter') return;
      const t = input.value.trim(); if (!t) return;
      input.value = '';
      await call(`/s/${sid}/notes`, 'POST', { text: t, by: 'person' }); refresh();
    };
  }

  function drag(card, handle) {
    handle.onmousedown = (e) => {
      if (e.target.tagName === 'BUTTON') return;
      const sx = e.clientX, sy = e.clientY, start = { ...pos };
      const move = (m) => { pos = { right: Math.max(0, start.right - (m.clientX - sx)), top: Math.max(0, start.top + (m.clientY - sy)) }; place(card); };
      const up = () => { removeEventListener('mousemove', move); removeEventListener('mouseup', up); chrome.storage.local.set({ pos }); };
      addEventListener('mousemove', move); addEventListener('mouseup', up);
    };
  }

  async function refresh() {
    if (!sid) return;
    const r = await call(`/s/${sid}/notes`);
    if (r.error) err = r.error === 'no-server' ? 'Set the notes server: click the extension icon.' : 'Notes server: ' + r.error;
    else { err = ''; notes = r.data; }
    loaded = true;
    draw();
  }

  // claude.ai is a single-page app: follow the URL
  function follow() {
    const m = location.pathname.match(/\/code\/(session_[A-Za-z0-9]+)/);
    const next = m ? m[1] : null;
    if (next === sid) return;
    sid = next; notes = []; err = ''; editing = null; loaded = false;
    clearInterval(timer);
    if (sid) { refresh(); timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS); } else draw();
  }
  follow(); setInterval(follow, 1000);
})();
