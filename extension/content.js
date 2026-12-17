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
    .card{position:fixed;z-index:2147483000;width:260px;box-sizing:border-box;display:flex;flex-direction:column;min-width:180px;min-height:90px;font:12.5px/1.35 ui-sans-serif,system-ui,sans-serif;color:#2b2615;
      background:#fff6c7;border:1px solid #e9d77a;border-radius:10px;box-shadow:0 6px 22px rgba(0,0,0,.18);overflow:hidden}
    .head{display:flex;align-items:center;gap:6px;padding:6px 8px;background:#fde98a;cursor:move;user-select:none;font-weight:600}
    .head .t{flex:1}.head button{all:unset;cursor:pointer;padding:0 4px;opacity:.7}.head button:hover{opacity:1}
    ul{list-style:none;margin:0;padding:4px 0;max-height:46vh;overflow:auto;flex:1}
    .card.sized ul{max-height:none}.card.sized .empty{flex:1}
    .rz{position:absolute;z-index:2}.rz.l,.rz.r{top:0;bottom:0;width:6px;cursor:ew-resize}.rz.l{left:0}.rz.r{right:0}
    .rz.t,.rz.b{left:0;right:0;height:6px;cursor:ns-resize}.rz.t{top:0}.rz.b{bottom:0}
    .rz.tl,.rz.tr,.rz.bl,.rz.br{width:14px;height:14px;z-index:3}.rz.tl{top:0;left:0;cursor:nwse-resize}.rz.br{bottom:0;right:0;cursor:nwse-resize}
    .rz.tr{top:0;right:0;cursor:nesw-resize}.rz.bl{bottom:0;left:0;cursor:nesw-resize}
    li{display:flex;gap:6px;align-items:flex-start;padding:5px 8px;border-bottom:1px dashed #ead98f}
    li:last-child{border-bottom:0}
    .txt{flex:1;white-space:pre-wrap;word-break:break-word;cursor:text}
    .txt[contenteditable]{outline:1px solid #d1b93c;background:#fffbe3;border-radius:3px;padding:1px 2px}
    .meta{display:block;font-size:10.5px;opacity:.55;margin-top:2px}
    .x{all:unset;cursor:pointer;opacity:.45;padding:0 2px;font-size:13px}.x:hover{opacity:1;color:#b3261e}
    .ask{display:flex;gap:6px;align-items:center;font-size:11.5px;white-space:nowrap}
    .ask button,.undo button{all:unset;cursor:pointer;padding:1px 7px;border-radius:5px;font-weight:600}
    .ask .yes{background:#b3261e;color:#fff}.ask .no{background:#efe0a0}
    .undo{display:flex;align-items:center;gap:8px;padding:5px 8px;background:#2b2615;color:#fff6c7;font-size:11.5px}
    .undo span{flex:1}.undo button{background:#fde98a;color:#2b2615}
    .add{display:flex;flex-direction:column;border-top:1px solid #ead98f}
    .add .grip{height:7px;cursor:ns-resize;background:linear-gradient(#ead98f,#ead98f) center/28px 2px no-repeat}
    .add textarea{all:unset;box-sizing:border-box;width:100%;padding:4px 8px 6px;font:inherit;white-space:pre-wrap;word-break:break-word;overflow:auto;min-height:30px}
    .add textarea::placeholder{color:#a3955a}
    .add .hint{font-size:10px;opacity:.5;padding:0 8px 4px;text-align:right}
    .add .row{display:flex;align-items:flex-start}.add .row textarea{flex:1}
    .add .mic{all:unset;cursor:pointer;padding:4px 4px 0;opacity:.55;font-size:13px}.add .mic:hover{opacity:1}
    .add .mic.on{opacity:1;animation:rec 1s infinite}@keyframes rec{50%{opacity:.35}}
    .add .lang{all:unset;cursor:pointer;font:600 9.5px ui-monospace,monospace;opacity:.5;padding:7px 8px 0 0}.add .lang:hover{opacity:1}
    .nid{cursor:text;user-select:all;-webkit-user-select:all}.nid.ok{opacity:1;font-weight:600}
    .empty,.err{padding:6px 8px;opacity:.6}.err{color:#b3261e;opacity:.9}
    .pill{position:fixed;z-index:2147483000;font:600 12px system-ui;background:#fde98a;color:#2b2615;border:1px solid #e9d77a;
      border-radius:999px;padding:4px 10px;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.18)}
  </style><div class="wrap"></div>`;
  const wrap = root.querySelector('.wrap');
  let pos = { right: 18, top: 70 }, busy = false, asking = null;
  // what is being typed in "Add a note…": kept across redraws (the card redraws every few seconds, which used to wipe it)
  let draft = '', draftH = 0, draftSel = null, typing = false, lastHtml = '';
  const MAX = 4000;
  const UNDO_MS = 6000;
  const closing = new Map(); // id -> { note, timer }: closed on the page, not yet on the server
  const shown = () => notes.filter((n) => !closing.has(n.id));
  // dictation (Chrome's Web Speech API): words go into "Add a note…"; language toggles PT / EN
  let rec = null, recBase = '', micLang = 'pt-PT', finishEdit = null;
  chrome.storage.local.get(['pos', 'open', 'draftH', 'micLang'], (v) => { if (v.pos) pos = v.pos; if (v.open === false) open = false; if (v.draftH) draftH = v.draftH; if (v.micLang) micLang = v.micLang; draw(); });
  function mic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { err = 'Dictation needs Chrome speech recognition'; lastHtml = ''; draw(); return; }
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = micLang; rec.continuous = true; rec.interimResults = true;
    recBase = draft.trim() ? draft.replace(/\s*$/, ' ') : '';
    rec.onresult = (e) => {
      let said = ''; for (const r of e.results) said += r[0].transcript;
      draft = (recBase + said.trim()).slice(0, MAX);
      const ta = root.querySelector('.add textarea'); if (ta) { ta.value = draft; ta.dispatchEvent(new Event('fit')); }
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') err = 'Microphone blocked for claude.ai (site settings)'; };
    rec.onend = () => { rec = null; lastHtml = ''; draw(); };
    try { rec.start(); } catch { rec = null; }
    err = ''; lastHtml = ''; draw();
  }
  // a click anywhere outside the note being edited ends the edit (saved), like Enter
  document.addEventListener('pointerdown', (e) => {
    if (!editing || !finishEdit) return;
    const t = root.querySelector(`li[data-id="${editing}"] .txt`);
    if (t && !e.composedPath().includes(t)) finishEdit(true);
  }, true);

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const when = (iso) => { const d = new Date(iso); return d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
  const place = (el) => {
    el.style.top = pos.top + 'px'; el.style.right = pos.right + 'px';
    if (el.classList.contains('card') && pos.w) { el.style.width = pos.w + 'px'; el.style.height = pos.h + 'px'; el.classList.add('sized'); }
  };

  function draw() {
    if (!sid) { host.remove(); return; }
    if (!host.isConnected) document.documentElement.appendChild(host);
    if (!open) {
      lastHtml = '';
      wrap.innerHTML = `<div class="pill" title="Claude Code Notes">📌 ${shown().length}</div>`;
      const p = wrap.firstChild; place(p); p.onclick = () => { open = true; typing = false; busy = false; editing = null; draftSel = null; chrome.storage.local.set({ open }); draw(); };
      return;
    }
    if (editing || busy || typing) return; // never redraw under the person's typing, dragging or resizing
    const html = `<div class="card"><div class="head"><span class="t">📌 Notes</span><button class="min" title="Minimize">–</button></div>
      ${err ? `<div class="err">${esc(err)}</div>` : ''}
      ${shown().length ? `<ul>${shown().map((n) => `<li data-id="${n.id}"><span class="txt" title="Click to edit">${esc(n.text)}<span class="meta">${n.by === 'claude' ? 'Claude' : 'you'} · <span class="nid" title="Click to copy">#${n.id}</span> ${when(n.at)}</span></span>${asking === n.id
        ? '<span class="ask">Close? <button class="yes">Yes</button><button class="no">No</button></span>'
        : '<button class="x" title="Close this note">✕</button>'}</li>`).join('')}</ul>`
        : (err ? '' : loaded ? '<div class="empty">No notes in this session.</div>' : '<div class="empty">Loading…</div>')}
      ${[...closing.values()].map((c) => `<div class="undo" data-id="${c.note.id}"><span>Closed: ${esc(c.note.text.slice(0, 40))}${c.note.text.length > 40 ? '…' : ''}</span><button>Undo</button></div>`).join('')}
      <div class="add"><div class="grip" title="Drag up to make room"></div><div class="row"><textarea rows="1" placeholder="Add a note…  (Enter saves, Shift+Enter new line)" maxlength="${MAX}"></textarea><button class="mic${rec ? ' on' : ''}" title="${rec ? 'Listening… click to stop' : 'Dictate'}">🎤</button><button class="lang" title="Dictation language">${micLang.slice(0, 2).toUpperCase()}</button></div>${draft.length > MAX - 300 ? `<div class="hint">${draft.length}/${MAX}</div>` : ''}</div>
      ${['l', 'r', 't', 'b', 'tl', 'tr', 'bl', 'br'].map((d) => `<div class="rz ${d}" data-d="${d}"></div>`).join('')}</div>`;
    // nothing changed since the last poll: leave the card alone (a redraw would throw away the list's scroll position)
    if (html === lastHtml && wrap.firstChild?.classList?.contains('card')) return;
    const keepScroll = wrap.querySelector('ul')?.scrollTop ?? 0;
    wrap.innerHTML = html; lastHtml = html;
    const card = wrap.firstChild; place(card);
    const list = card.querySelector('ul'); if (list) list.scrollTop = keepScroll;
    card.querySelector('.min').onclick = () => { open = false; typing = false; busy = false; editing = null; draftSel = null; chrome.storage.local.set({ open }); draw(); };
    drag(card, card.querySelector('.head'));
    card.querySelectorAll('.rz').forEach((h) => resize(card, h, h.dataset.d));
    card.querySelectorAll('li').forEach((li) => {
      const id = li.dataset.id, n = notes.find((x) => x.id === id), txt = li.querySelector('.txt');
      const x = li.querySelector('.x'); if (x) x.onclick = () => { asking = id; draw(); };
      const no = li.querySelector('.no'); if (no) no.onclick = () => { asking = null; draw(); };
      const yes = li.querySelector('.yes');
      if (yes) yes.onclick = () => {
        asking = null;
        const s = sid;
        const timer = setTimeout(async () => { closing.delete(id); await call(`/s/${s}/notes/${id}?by=person`, 'DELETE'); refresh(); }, UNDO_MS);
        closing.set(id, { note: n, timer }); draw();
      };
      const nid = li.querySelector('.nid');
      if (nid) nid.onclick = (e) => {
        e.stopPropagation();
        document.getSelection().selectAllChildren(nid);   // selected too, so Ctrl+C works even where the clipboard API is refused
        navigator.clipboard?.writeText('#' + id).then(() => { nid.classList.add('ok'); setTimeout(() => nid.classList.remove('ok'), 700); }).catch(() => {});
      };
      txt.onclick = () => {
        if (editing) return;
        const sel = document.getSelection(); if (sel && !sel.isCollapsed && txt.contains(sel.anchorNode)) return;   // selecting text to copy it is not a click to edit
        editing = id; txt.textContent = n.text; txt.contentEditable = 'plaintext-only'; txt.focus();
        document.getSelection().selectAllChildren(txt); document.getSelection().collapseToEnd();
        const done = async (keep) => {
          if (editing !== id) return; editing = null; finishEdit = null; lastHtml = '';
          const t = txt.textContent.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();   // line breaks stay
          if (keep && t && t !== n.text) { n.text = t; draw(); await call(`/s/${sid}/notes/${id}`, 'PATCH', { text: t, by: 'person' }); }
          refresh();
        };
        txt.onkeypress = txt.onkeyup = (e) => e.stopPropagation();
        txt.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(true); } if (e.key === 'Escape') done(false); };
        txt.onblur = () => done(true);
        finishEdit = done;
      };
    });
    card.querySelectorAll('.undo').forEach((u) => {
      u.querySelector('button').onclick = () => { const c = closing.get(u.dataset.id); if (c) { clearTimeout(c.timer); closing.delete(u.dataset.id); } draw(); };
    });
    const input = card.querySelector('.add textarea');
    const fit = () => { input.style.height = 'auto'; input.style.height = Math.max(draftH, Math.min(input.scrollHeight, innerHeight * 0.5)) + 'px'; };
    input.value = draft; fit();
    if (draftSel) { input.focus(); input.setSelectionRange(draftSel[0], draftSel[1]); }
    input.onfocus = () => { typing = true; };
    input.onblur = () => { typing = false; draftSel = null; };
    input.oninput = () => { draft = input.value; fit(); };
    input.addEventListener('fit', fit);   // dictation filled the box
    card.querySelector('.add .mic').onclick = () => mic();
    card.querySelector('.add .lang').onclick = () => {
      micLang = micLang.startsWith('pt') ? 'en-US' : 'pt-PT'; chrome.storage.local.set({ micLang });
      if (rec) rec.stop();   // the next click listens in the new language
      lastHtml = ''; draw();
    };
    // every key stays in the box: claude.ai's own shortcuts would otherwise move the focus to its prompt
    input.onkeypress = input.onkeyup = (e) => { e.stopPropagation(); draftSel = [input.selectionStart, input.selectionEnd]; };
    input.onkeydown = async (e) => {
      e.stopPropagation();
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault();
      if (rec) { rec.onresult = null; rec.stop(); }
      const t = input.value.trim(); if (!t) return;
      draft = ''; input.value = ''; fit();
      await call(`/s/${sid}/notes`, 'POST', { text: t, by: 'person' });
      typing = false; draftSel = document.activeElement === host ? [0, 0] : null; refresh();
    };
    // the grip above the box: drag it up to make the box taller (the list above gives up the room)
    card.querySelector('.add .grip').onmousedown = (e) => {
      e.preventDefault(); e.stopPropagation();
      const sy = e.clientY, h0 = input.getBoundingClientRect().height; busy = true;
      const move = (m) => { draftH = Math.min(Math.max(30, h0 - (m.clientY - sy)), innerHeight * 0.7); input.style.height = draftH + 'px'; };
      const up = () => { busy = false; removeEventListener('mousemove', move); removeEventListener('mouseup', up); chrome.storage.local.set({ draftH }); };
      addEventListener('mousemove', move); addEventListener('mouseup', up);
    };
  }

  function drag(card, handle) {
    handle.onmousedown = (e) => {
      if (e.target.tagName === 'BUTTON') return;
      const sx = e.clientX, sy = e.clientY, start = { ...pos }; busy = true;
      const move = (m) => { pos = { ...pos, right: Math.max(0, start.right - (m.clientX - sx)), top: Math.max(0, start.top + (m.clientY - sy)) }; place(card); };
      const up = () => { busy = false; removeEventListener('mousemove', move); removeEventListener('mouseup', up); chrome.storage.local.set({ pos }); };
      addEventListener('mousemove', move); addEventListener('mouseup', up);
    };
  }

  // drag any edge or corner; the card is anchored by its right side and its top
  function resize(card, handle, d) {
    handle.onmousedown = (e) => {
      e.preventDefault(); e.stopPropagation();
      const r = card.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, start = { ...pos, w: r.width, h: r.height }; busy = true;
      const move = (m) => {
        const dx = m.clientX - sx, dy = m.clientY - sy, p = { ...start };
        if (d.includes('l')) p.w = start.w - dx;
        if (d.includes('r')) { p.w = start.w + dx; p.right = start.right - dx; }
        if (d.includes('b')) p.h = start.h + dy;
        if (d.includes('t')) { p.h = start.h - dy; p.top = start.top + dy; }
        p.w = Math.min(Math.max(180, p.w), innerWidth - 10); p.h = Math.min(Math.max(90, p.h), innerHeight - 10);
        if (d.includes('r')) p.right = start.right + start.w - p.w;
        if (d.includes('t')) p.top = start.top + start.h - p.h;
        p.right = Math.max(0, p.right); p.top = Math.max(0, p.top);
        pos = p; place(card);
      };
      const up = () => { busy = false; removeEventListener('mousemove', move); removeEventListener('mouseup', up); chrome.storage.local.set({ pos }); };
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
    sid = next; notes = []; err = ''; editing = null; draft = ''; draftSel = null; typing = false; loaded = false; asking = null; closing.clear();
    clearInterval(timer);
    if (sid) { refresh(); timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS); } else draw();
  }
  follow(); setInterval(follow, 1000);
})();
