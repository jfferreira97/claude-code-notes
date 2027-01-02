// The notes and the groups on a phone. The list is drawn here the way claude.ai draws its own, from the sessions the server knows;
// sidebar.js makes the tree and the lines under the names, content.js the notes, as on a computer.
// A touch on a session shows its notes. The button at its end opens it in the Claude app.
(() => {
  const list = document.getElementById('list'), unopened = document.getElementById('unopened'), { esc } = ccn, { T } = ccnWords;
  const icon = (d) => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const OPEN = icon('M7 3.5H4.5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1V9M9.5 3h3.5v3.5M13 3 7.8 8.2');
  const phone = /iPhone|iPad|Android/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const chosen = () => location.pathname.match(/\/code\/(session_\w+)/)?.[1];
  // As wide as the session list is on a computer and fitted to the screen, so everything keeps its proportions; lying on its side,
  // the same size with more room. With no larger scale allowed, the phone does not zoom in on a box that is being written in.
  const frame = () => {
    const short = Math.min(screen.width, screen.height), scale = Math.min(1.2, short / 372), flat = /landscape/.test(screen.orientation?.type || (matchMedia('(orientation:landscape)').matches ? 'landscape' : ''));
    document.querySelector('meta[name=viewport]').content = `width=${Math.round((flat ? Math.max(screen.width, screen.height) : short) / scale)},initial-scale=${scale.toFixed(4)},maximum-scale=${scale.toFixed(4)},user-scalable=no,viewport-fit=cover`;
  };
  if (phone) { frame(); addEventListener('orientationchange', () => setTimeout(frame, 50)); }
  // the conversation itself is not on this page, so nothing here counts as having read it; opening it does
  ccn.current = () => null;

  const ago = (ms) => { if (!ms) return ''; const m = Math.floor((Date.now() - ms) / 60000); return m < 1 ? T('now') : m < 60 ? m + ' min' : m < 1440 ? Math.floor(m / 60) + ' h' : Math.floor(m / 1440) + ' d'; };
  let alone = [], drawn = '', loaded = false, failed = '';
  function choose(sid) { history.replaceState(null, '', '/code/' + sid); localStorage.setItem('chosen', sid); draw(); }
  function draw() {
    unopened.querySelector('span').textContent = T('Nothing opened?'); unopened.querySelector('button').textContent = T('Open on claude.ai'); document.documentElement.lang = ccnWords.lang; document.title = T('Notes'); document.querySelector('.dframe-sidebar').setAttribute('aria-label', T('Sessions'));
    if (!loaded) return; // half of the list would choose the wrong session
    const all = [...ccn.groups.flatMap((g) => ccn.ordered(g)), ...alone.filter((s) => !ccn.groupOf(s.id))].filter((s) => /^session_/.test(s.id));
    if (all.length && !all.some((s) => s.id === chosen())) { const last = localStorage.getItem('chosen'); return choose((all.find((s) => s.id === last) || all[0]).id); }
    // the line under the name of a session in a group is sidebar.js's work; one in no group gets the same here
    const line = (s) => { const l = !ccn.groupOf(s.id) && ccn.line(s); return l ? ` data-line="${esc(l.text)}" data-mood="${l.mood}"` : ''; };
    const row = (s) => `<div data-row-key="code:${s.id}" class="df-drag-shiftable"><div><ul class="r" role="none"><li class="sb-row"><a class="sb-row-main" href="/code/${s.id}"${line(s)}${s.id === chosen() ? ' aria-current="page"' : ''}><div class="dframe-fade-label"><span data-plain-title>${esc(s.name)}</span></div></a><span class="ago" data-ago="${s.id}"></span><button type="button" class="cds-btn open" data-open="${s.id}" aria-label="${T('Open {0} in Claude', esc(s.name))}">${OPEN}</button></li></ul></div></div>`;
    const html = `<div data-row-key="label:recents" class="df-drag-shiftable"><div class="sb-head"><h2>${T('Sessions')}</h2><div style="display:flex;gap:4px"><span data-new><button type="button" class="cds-btn" aria-label="${T('New session in Claude')}"><i class="plus"></i></button></span><span data-again><button type="button" class="cds-btn" aria-label="${T('Refresh')}"><span aria-hidden="true"><i class="again"></i></span></button></span></div></div></div><div style="display:contents">${all.map(row).join('') || `<div class="none">${T(failed ? 'The notes server gives no answer. Is Tailscale on?' : 'No sessions yet.')}</div>`}</div>`;
    if (html !== drawn) list.innerHTML = drawn = html;
    // at the end of the row: a dot while it works, "offline", or when it last answered
    for (const s of all) {
      const el = list.querySelector(`[data-ago="${s.id}"]`), run = s.online && s.status?.state === 'working', t = run ? '' : s.online ? ago(s.status?.last) : T('offline'); if (!el) continue;
      if (el.textContent !== t) el.textContent = t; el.classList.toggle('run', run); if (run) el.setAttribute('aria-label', T('Working')); else el.removeAttribute('aria-label');
    }
  }

  // ---- to the conversation, in the Claude app (support.claude.com, "Open the Claude mobile app with a link")
  let late = 0;
  const web = (sid) => 'https://claude.ai/code/' + sid;
  function open(sid) {
    if (sid !== 'new') ccn.call(`/s/${sid}/seen`, 'POST').then(() => ccn.refreshGroups());
    if (!phone) return window.open(web(sid), '_blank', 'noopener');
    clearTimeout(late); late = setTimeout(() => { if (!document.hidden) { unopened.hidden = false; unopened.dataset.sid = sid; late = setTimeout(() => { unopened.hidden = true; }, 8000); } }, 4000);
    location.href = 'claude://code/' + sid;
  }
  document.addEventListener('visibilitychange', () => { clearTimeout(late); unopened.hidden = true; if (!document.hidden) others(); else dispatchEvent(new Event('pagehide')); }); // a phone may end a page it has put away, without a word
  unopened.querySelector('button').onclick = () => { unopened.hidden = true; window.open(web(unopened.dataset.sid), '_blank', 'noopener'); };
  list.addEventListener('click', (e) => {
    if (e.target.closest('[data-again]')) return location.reload();
    if (e.target.closest('[data-new]')) return open('new');
    const b = e.target.closest('[data-open]'); if (b) return open(b.dataset.open);
    const a = e.target.closest('a'); if (!a) return;
    e.preventDefault(); const sid = a.getAttribute('href').split('/').pop();
    if (e.isTrusted) choose(sid); else open(sid); // the notes press it themselves for the name of a session in a note
  });

  async function others() { const r = await ccn.call('/sessions'); if (Array.isArray(r.data)) alone = r.data; failed = r.error || ''; draw(); }
  ccn.onGroups(draw); Promise.all([ccn.refreshGroups(), others()]).then(() => { loaded = true; draw(); }); setInterval(() => { if (!document.hidden) others(); }, 10000);

  // ---- the keyboard takes half of the screen: the page is as high as what is left
  const seen = window.visualViewport; let tall = 0;
  const fit = () => {
    tall = Math.max(tall, seen.height); const keys = seen.height < tall * 0.75;
    // opened from its icon, an iPhone ends the page above the bottom of the screen, by the height of its status bar, and shows nothing
    // drawn below that: no room has to be kept free there as well
    const short = innerWidth * screen.height / screen.width - seen.height;
    document.documentElement.style.setProperty('--h', seen.height + 'px');
    document.documentElement.classList.toggle('short', !!navigator.standalone && !keys && innerWidth < innerHeight && short > 20 && short < 80);
    document.documentElement.classList.toggle('keys', keys); scrollTo(0, 0);
  };
  seen.addEventListener('resize', fit); seen.addEventListener('scroll', () => scrollTo(0, 0)); fit();
  addEventListener('orientationchange', () => { tall = 0; });

  // ---- the notes were made for a mouse. Their look stays; what a finger needs is added to it
  const MORE = `.where,.rz,.grip{display:none !important}.dock .empty{flex:1}.dock ul{padding:0 6px;scrollbar-width:none;scrollbar-gutter:auto}.dock .add{padding:6px 6px 8px}.wrap,.card.dock{height:100%}.card.dock{max-height:none !important}.card.dock.shut{height:auto}
    ${window.isSecureContext && (window.SpeechRecognition || window.webkitSpeechRecognition) ? '' : '.mic,.lang{display:none !important}' /* the keyboard has a microphone of its own */}
    .ib{position:relative}.ib::after{content:"";position:absolute;inset:-7px -1px}.head{height:40px}
    li[data-id^="ask-"] :is(.nid,.acts .go){display:none} /* asked in the conversation: it can be answered or closed, not sent on */
    /* the same look, with more room around it for a finger */
    .nid,.bs button,.lnk,.to-s,.ask button,.undo button,.store{position:relative}:is(.nid,.bs button,.lnk,.to-s,.ask button,.undo button,.store)::before{content:"";position:absolute;inset:-5px -8px -8px}
    .bs button::before{inset:-6px -3px}.lnk::before{inset:-7px}.ask button::before{inset:-8px -1px}.undo button::before{inset:-6px -4px}.store::before{inset:-8px -3px}
    li{touch-action:pan-y;-webkit-touch-callout:none;-webkit-user-select:none}
    .txt[contenteditable],.sent .say,.pt .q,.nid,textarea{-webkit-user-select:text}`;
  const dress = () => {
    const host = document.getElementById('claude-code-notes'), root = host?.shadowRoot; if (!root) return;
    if (!root.getElementById('finger')) {
      const s = document.createElement('style'); s.id = 'finger'; s.textContent = MORE; root.append(s);
      new MutationObserver(dress).observe(root.querySelector('.wrap'), { childList: true });
      fingers(host);
    }
    host.toggleAttribute('data-shut', !!root.querySelector('.card.shut'));
  };
  new MutationObserver(dress).observe(document.querySelector('.side-body'), { childList: true });

  // A finger that slides a note sideways, or holds it and moves it up or down, does what a held mouse button does on a computer;
  // any other movement scrolls. Two quick touches are the double click that edits.
  function fingers(host) {
    let on = null, last = { at: 0 };
    const mouse = (type, t, el = document.body) => el.dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, cancelable: true, button: 0, buttons: type === 'mouseup' ? 0 : 1, clientX: t.clientX, clientY: t.clientY }));
    const grab = (t) => { on.held = true; mouse('mousedown', on.from, on.el); mouse('mousemove', t); };
    host.addEventListener('touchstart', (e) => {
      clearTimeout(on?.timer); on = null;
      const el = e.composedPath()[0], t = e.touches[0];
      if (e.touches.length > 1 || !el.closest?.('li') || el.closest('button,textarea,[contenteditable],.say,.nid')) return;
      on = { el, from: { clientX: t.clientX, clientY: t.clientY }, timer: setTimeout(() => { on.ready = true; el.closest('li').animate([{ transform: 'none' }, { transform: 'scale(1.015)' }, { transform: 'none' }], 180); }, 380) };
    }, { passive: true });
    host.addEventListener('touchmove', (e) => {
      if (!on) return;
      const t = e.touches[0], x = Math.abs(t.clientX - on.from.clientX), y = Math.abs(t.clientY - on.from.clientY);
      if (on.held) { e.preventDefault(); return void mouse('mousemove', t); }
      if (on.ready) { e.preventDefault(); if (Math.max(x, y) > 7) grab(t); return; }
      if (x > 10 && x > y * 1.5) { clearTimeout(on.timer); e.preventDefault(); grab(t); } else if (y > 8 || x > 10) { clearTimeout(on.timer); on = null; }
    }, { passive: false });
    host.addEventListener('touchend', (e) => {
      const was = on; on = null; if (!was) return; clearTimeout(was.timer);
      const t = e.changedTouches[0];
      if (was.held) { e.preventDefault(); return void mouse('mouseup', t); }
      const txt = was.el.closest('.txt'), id = txt?.closest('li').dataset.id;
      if (txt && !was.ready && last.id === id && Date.now() - last.at < 350) { e.preventDefault(); last = { at: 0 }; mouse('dblclick', t, txt); } else last = { id, at: Date.now() };
    }, { passive: false });
    host.addEventListener('touchcancel', () => { if (on) { clearTimeout(on.timer); if (on.held) document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); } on = null; });
  }
})();
