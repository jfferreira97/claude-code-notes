// Claude Code Notes: the notes of the session, on every claude.ai/code/session_… page. They live in the panel on the
// right, in the session list, or float over the page (the button in their heading), in the page's own fonts and colours.
// The notes belong to that session. Closing or editing one is logged by the server, and the session's mod tells Claude.
// A note can also be sent to a session of the group (see sidebar.js): that session starts working on it, and its answer
// comes back into the same note.
(() => {
  const POLL_MS = 4000;
  let sid = null, notes = [], open = true, err = '', editing = null, timer = null, loaded = false;

  const { call, esc, page } = ccn, { T, kinds } = ccnWords; // words.js: the kinds of notes, their colours, and every word shown

  // ---- the look: the page's own design tokens (copied from it, so light, dark and a changed theme follow), with plain fallbacks
  const TOKENS = { fg: ['text-primary', 'CanvasText'], fg2: ['text-secondary', 'color-mix(in srgb,CanvasText 60%,transparent)'], ph: ['text-placeholder', 'color-mix(in srgb,CanvasText 45%,transparent)'],
    line: ['border-line', 'color-mix(in srgb,CanvasText 14%,transparent)'], hover: ['bg-neutral-hover', 'color-mix(in srgb,CanvasText 8%,transparent)'], fill: ['bg-neutral', 'color-mix(in srgb,CanvasText 5%,transparent)'],
    surface: ['surface-3', 'Canvas'], solid: ['fill-primary', 'CanvasText'], page: ['page-bg', 'Canvas'], accent: ['text-accent', '#2f7de1'], good: ['text-success', '#2f9e44'], warn: ['text-warning', '#d9822b'], bad: ['text-danger', '#e5484d'],
    shadow: ['shadow-lg', '0 12px 28px -2px rgba(0,0,0,.24)'], sans: ['font-sans', 'ui-sans-serif,system-ui,sans-serif'], mono: ['font-mono', 'ui-monospace,monospace'] };
  const icon = (d, w = 16) => `<svg viewBox="0 0 16 16" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const PLANE = icon('M14 2 7.2 8.8M14 2 9.6 14 7.2 8.8 2 6.4Z'), CROSS = icon('M4 4l8 8M12 4l-8 8'), MINUS = icon('M3.5 8h9'), DOWN = icon('M4 6l4 4 4-4', 12), TICK = icon('M3.5 8.5l3 3 6-7', 14),
    MIC = icon('M8 1.8a2 2 0 0 1 2 2v3.7a2 2 0 0 1-4 0V3.8a2 2 0 0 1 2-2ZM3.8 7.4a4.2 4.2 0 0 0 8.4 0M8 11.6v2.6'), PIN = icon('M9.8 1.9l4.3 4.3-2.4.7-2.5 2.5.1 3-1 1-5.7-5.7 1-1 3 .1 2.5-2.5ZM5.4 10.6 2 14'),
    LEFT = icon('M3.5 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM6.5 2.5v11'), RIGHT = icon('M3.5 2.5h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM9.5 2.5v11'),
    FORK = icon('M4.5 5.2v5.6M4.5 5.2a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM4.5 14a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM11.5 5.2a1.6 1.6 0 1 0 0-3.2 1.6 1.6 0 0 0 0 3.2ZM11.5 5.2c0 3.6-7 1.9-7 5.6'),
    FLOAT = icon('M8.5 2.5h-5a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-5M10.5 2.5h3v3M13.5 2.5 8 8');
  const STYLE = `<style>
    :host{all:initial}:host(.dock){display:block;box-sizing:border-box;flex:none;width:100%;min-width:0}:host(.right) .wrap{padding:0 6px 4px}
    *{box-sizing:border-box}
    .card,.pill,.menu{font:400 13px/18px var(--sans);font-variation-settings:var(--axes);color:var(--fg);-webkit-font-smoothing:antialiased}
    button{all:unset;box-sizing:border-box;cursor:pointer}button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
    /* the page's own greys, a step up from what is behind; the yellow is only the spine of each note, which turns the colour of its state once a session has it */
    .card{display:flex;flex-direction:column;position:relative}
    .card.float{position:fixed;z-index:2147483000;width:300px;min-width:220px;min-height:90px;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);overflow:hidden;transition:opacity .12s}.card.float.over{opacity:.55}
    .card .off{display:flex;align-items:flex-start;gap:6px;margin:0 6px 6px;padding:6px 4px 6px 10px;border-radius:8px;background:color-mix(in srgb,var(--warn) 12%,transparent);color:var(--fg2);font-size:12px;line-height:17px}.card .off span{flex:1}
    .pill.over{opacity:.55}.dot{flex:none;width:7px;height:7px;border-radius:50%;background:var(--warn)}.fold .dot{margin-left:3px}
    .card.dock{background:color-mix(in srgb,var(--fg) 3%,transparent);border:1px solid var(--line);border-radius:12px;padding-bottom:2px}
    .head{display:flex;align-items:center;gap:2px;height:36px;flex:none;padding:0 6px 0 12px;user-select:none}
    .head{cursor:grab}.dock .head{padding-left:10px}
    .head .t{flex:1;min-width:0;display:flex;align-items:center;gap:6px;font-size:12px;font-variation-settings:var(--strong);font-weight:500;color:var(--fg2)}
    .head .t b{font-weight:inherit;color:var(--ph)}.head .t.fold{cursor:pointer;flex:0 1 auto}.head .t.fold:hover{color:var(--fg)}
    .you{font-style:normal;padding:0 6px;border-radius:999px;font-size:11px;line-height:16px;font-weight:500;font-variation-settings:var(--strong);color:var(--warn);background:color-mix(in srgb,var(--warn) 20%,transparent)}
    .head .t svg{transition:transform .14s ease}.shut .head .t svg{transform:rotate(-90deg)}
    @media (prefers-reduced-motion:reduce){.head .t svg{transition:none}}
    .ib{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:6px;color:var(--fg2)}.ib:hover,.ib.on{background:var(--hover);color:var(--fg)}
    ul{position:relative;list-style:none;margin:0;padding:0 6px;flex:1;min-height:0;overflow-x:hidden;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:transparent transparent;scrollbar-gutter:stable}
    .card:hover ul,ul:focus-within{scrollbar-color:var(--line) transparent}
    .float ul{max-height:46vh}.float.sized ul{max-height:none}.float.sized .empty{flex:1}.dock ul{padding:0 0 0 6px}
    li{position:relative;padding:7px 9px 7px 15px;border-radius:8px;background:color-mix(in srgb,var(--fg) 5%,transparent);border:1px solid var(--line);transition:background .12s}li:hover,li:focus-within{background:color-mix(in srgb,var(--fg) 8%,transparent)}li + li{margin-top:6px}
    ul li.slid{background:color-mix(in srgb,var(--fg) 9%,var(--surface));box-shadow:0 6px 18px rgba(0,0,0,.28);z-index:1}
    .under{--p:0;position:absolute;display:flex;align-items:center;padding:0 14px;border-radius:8px;overflow:hidden;font-size:12.5px;font-weight:500;font-variation-settings:var(--strong)}.under.send{--k:var(--accent)}.under.shut{--k:var(--bad);justify-content:flex-end}
    .under::before{content:'';position:absolute;inset:0;background:var(--k);opacity:calc(.06 + .2*var(--p));transition:opacity .16s}.under.armed::before{opacity:.42}
    .under .lb{position:relative;display:flex;align-items:center;gap:7px;opacity:calc(.25 + .75*var(--p));transform:scale(calc(.8 + .2*var(--p)))}.under.shut .lb{flex-direction:row-reverse;text-align:right;line-height:1.3;white-space:nowrap}.under.armed .lb{animation:pop .3s cubic-bezier(.2,1.6,.4,1)}
    .sorting li:not(.slid){transition:transform .18s ease-out}.ref{cursor:help;text-decoration:underline dotted;text-underline-offset:3px}
    li{transition:background .12s,opacity .16s,box-shadow .16s}.dim li{opacity:.38}.dim li.asks{opacity:1}.dim li.lit{opacity:1;background:color-mix(in srgb,var(--c) 20%,var(--surface));box-shadow:0 0 0 1.5px var(--c),0 6px 20px rgba(0,0,0,.3);animation:nudge .34s cubic-bezier(.2,1.5,.4,1)}
    @keyframes nudge{0%{transform:scale(1)}45%{transform:scale(1.025)}100%{transform:scale(1)}}@media (prefers-reduced-motion:reduce){.dim li.lit{animation:none}.sorting li:not(.slid){transition:none}}
    @keyframes pop{0%{transform:scale(1)}45%{transform:scale(1.18)}100%{transform:scale(1)}}@media (prefers-reduced-motion:reduce){.under.armed .lb{animation:none}}
    li::before{content:'';position:absolute;left:5px;top:8px;bottom:8px;width:3px;border-radius:2px;background:var(--c)}
    .txt{white-space:pre-wrap;overflow-wrap:anywhere;padding-right:46px}li{cursor:pointer;user-select:none}.txt[contenteditable],.sent .say,.reply{user-select:text}
    li:not(.full) .txt:not([contenteditable]){display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:5;overflow:hidden}
    .txt[contenteditable]{cursor:text;outline:1px solid var(--accent);outline-offset:4px;border-radius:4px;padding-right:0}
    .meta{display:flex;gap:0 6px;font-size:11px;line-height:16px;color:var(--ph);margin-top:2px;white-space:nowrap;flex-wrap:wrap}
    .meta .nid{font-family:var(--mono);cursor:pointer;user-select:all;-webkit-user-select:all}.nid:hover{color:var(--fg);text-decoration:underline}.meta .nid.ok{color:var(--good);text-decoration:none}.nid.ok::after{content:' ✓'}
    .to-s:hover{text-decoration:underline}.lnk{color:var(--fg2);font-size:12px}.lnk:hover{color:var(--fg);text-decoration:underline}.exp[hidden]{display:none}
    .acts{position:absolute;top:4px;right:4px;display:flex;opacity:.55}li:hover .acts,li:focus-within .acts{opacity:1}
    .ask{position:absolute;top:4px;right:4px;display:flex;gap:2px;align-items:center;font-size:12px;background:var(--surface);border-radius:8px;padding-left:8px}
    .ask button,.undo button{padding:3px 8px;border-radius:6px;font-weight:500;font-variation-settings:var(--strong)}.ask button:hover,.undo button:hover{background:var(--hover)}.ask .yes{color:var(--bad)}
    .sent{margin-top:6px;font-size:12.5px;line-height:17px}
    ${ccnWords.css}
    a{color:inherit;text-decoration:underline;text-decoration-color:color-mix(in srgb,currentColor 45%,transparent);text-underline-offset:2px;cursor:pointer}a:hover{color:var(--accent)}
    li.here{animation:here 2.4s ease-out}@keyframes here{0%,55%{background:color-mix(in srgb,var(--c) 22%,var(--surface));box-shadow:0 0 0 1.5px var(--c)}}
    .lead{color:var(--fg);font-weight:500;font-variation-settings:var(--strong)}.rest{display:block;margin-top:2px;color:var(--fg2)}.st.s2{display:block;margin-top:6px;font-size:12px;line-height:17px;font-weight:500;font-variation-settings:var(--strong);color:var(--c)}
    .pts{display:grid;gap:12px;margin-top:8px;font-size:12.5px;line-height:17px;cursor:default}.pts.many .pt{padding-left:16px;position:relative}.pt .no{position:absolute;left:0;top:0;color:var(--c);font-weight:500;font-variation-settings:var(--strong)}.pt .q{overflow-wrap:anywhere;user-select:text}.pt .q.old .lead{color:var(--fg2);font-weight:400}
    /* the buttons and the person's own words share a line where there is room */
    .bs{display:flex;flex-wrap:wrap;gap:6px}.pt .q + .bs{margin-top:6px}.bs button{max-width:100%;padding:5px 11px;border-radius:8px;line-height:17px;font-weight:500;font-variation-settings:var(--strong);overflow-wrap:anywhere;background:color-mix(in srgb,var(--fg) 8%,transparent);transition:background .12s}.bs button:hover{background:color-mix(in srgb,var(--fg) 15%,transparent)}
    .bs .main{color:var(--c);background:color-mix(in srgb,var(--c) 18%,transparent)}.bs .main:hover{background:color-mix(in srgb,var(--c) 30%,transparent)}
    .pt:not(.typed) .go,.pt.typed [data-say]{display:none}.bs .go{align-self:end}
    /* an answer on its way: the one that was chosen stays, nothing can be pressed twice */
    .pt.sending{pointer-events:none}.pt.sending .bs>*,.pt.sending .chg{opacity:.35}.pt.sending .bs>.picked{opacity:1}textarea:disabled{opacity:.5}
    .bs .field{flex:1 1 130px;min-width:0;border-radius:8px;margin:0}.bs textarea{padding:4px 9px;line-height:17px}
    .pt .a{color:var(--good);font-weight:500;font-variation-settings:var(--strong);overflow-wrap:anywhere}.pt .a.me{color:var(--fg)}.pt .a + .chg{margin-left:8px}
    .sent .st{font-size:12px;font-weight:500;font-variation-settings:var(--strong);color:var(--c)}
    .sent .say{cursor:text;margin-top:3px;white-space:pre-wrap;overflow-wrap:anywhere}.sent .say.me,.sent .say.chk{color:var(--fg2)}
    .lnks{display:flex;gap:14px}.sent .say.why{color:var(--fg2)}.say b{font-weight:500;font-variation-settings:var(--strong)}
    .callo{margin-top:8px;padding:8px 10px;border-radius:10px;background:color-mix(in srgb,var(--c) 9%,transparent);cursor:default}.callo .bs{margin-top:8px}.callo .callit{color:var(--bad)}.callo button:disabled{opacity:.5}
    .field{border:1px solid var(--line);border-radius:10px;background:var(--fill)}.field:focus-within{border-color:color-mix(in srgb,var(--fg) 30%,transparent)}
    textarea{all:unset;display:block;box-sizing:border-box;width:100%;padding:6px 10px;white-space:pre-wrap;overflow-wrap:anywhere;overflow-y:auto;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:var(--line) transparent;cursor:text}
    textarea::placeholder{color:var(--ph)}.sent .field{margin-top:6px;border-radius:8px}.sent textarea{padding:4px 8px}
    .add{flex:none;padding:6px 8px 8px;position:relative}.dock .add{padding:6px 8px 6px 6px}
    .add textarea{min-height:30px}.add .row{display:flex;align-items:center;padding:0 4px 4px}.add .row .sp{flex:1}
    .add .grip{position:absolute;left:0;right:0;top:0;height:7px;cursor:ns-resize}.add .grip:hover::after{content:"";position:absolute;left:50%;top:2px;width:28px;height:3px;margin-left:-14px;border-radius:2px;background:var(--line)}
    .lang{font-size:11px;color:var(--ph);padding:3px 5px;border-radius:6px}.lang:hover{background:var(--hover);color:var(--fg)}
    .mic.on{color:var(--bad);animation:rec 1.2s infinite}@keyframes rec{50%{opacity:.4}}
    .add .go.ready{background:var(--solid);color:var(--page)}
    .store{flex:none;margin-right:4px;padding:3px 8px;border-radius:7px;font-size:12px;color:var(--ph)}.store.ready{color:var(--fg)}.store:hover{background:var(--hover)}
    .hint{font-size:11px;color:var(--ph);padding:0 6px}
    .undo{flex:none;display:flex;align-items:center;gap:8px;margin:4px 8px 0;padding:3px 4px 3px 10px;border-radius:8px;background:var(--hover);font-size:12px}.undo span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .empty,.err{padding:2px 14px 6px;color:var(--ph)}.err{color:var(--bad)}.dock .empty,.dock .err{padding-left:10px}
    .rz{position:absolute;z-index:2}.rz.l,.rz.r{top:0;bottom:0;width:6px;cursor:ew-resize}.rz.l{left:0}.rz.r{right:0}
    .rz.t,.rz.b{left:0;right:0;height:5px;cursor:ns-resize}.rz.t{top:0}.rz.b{bottom:0}
    .rz.tl,.rz.tr,.rz.bl,.rz.br{width:12px;height:12px;z-index:3}.rz.tl{top:0;left:0;cursor:nwse-resize}.rz.br{bottom:0;right:0;cursor:nwse-resize}
    .rz.tr{top:0;right:0;cursor:nesw-resize}.rz.bl{bottom:0;left:0;cursor:nesw-resize}
    .pill{position:fixed;z-index:2147483000;display:flex;align-items:center;gap:6px;height:28px;padding:0 10px;font-size:12px;background:var(--surface);border:1px solid var(--line);border-radius:999px;cursor:pointer;box-shadow:var(--shadow)}
    .veil{position:fixed;inset:0;z-index:2147483001}
    .slot{position:fixed;z-index:2147482999;pointer-events:none;border:1.5px dashed color-mix(in srgb,var(--accent) 45%,transparent);border-radius:12px;transition:background .12s,border-color .12s}
    .slot.in{border:1.5px solid var(--accent);background:color-mix(in srgb,var(--accent) 16%,transparent)}
    .card.pop{animation:pop .2s cubic-bezier(.2,1.4,.4,1)}@keyframes pop{from{transform:scale(.96);opacity:.5}}
    @media (prefers-reduced-motion:reduce){.card.pop{animation:none}.slot{transition:none}}
    .menu{position:fixed;z-index:2147483001;width:264px;max-height:50vh;overflow-y:auto;padding:5px;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow);scrollbar-width:thin;scrollbar-color:var(--line) transparent}
    .menu .h{padding:4px 8px 5px;font-size:12px;color:var(--fg2)}
    .menu button{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border-radius:7px}.menu button:hover,.menu button:focus-visible{background:var(--hover);outline:none}.menu button:disabled{opacity:.45;background:none}
    .menu .n{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.menu .r{font-size:11px;color:var(--ph);display:flex}
    .menu i{flex:none;width:7px;height:7px;border-radius:50%;background:var(--good)}.menu .off i{background:none;box-shadow:inset 0 0 0 1.5px var(--ph)}.menu .thread{padding-left:22px}.menu .fk{padding-left:36px}
    .menu hr{border:0;border-top:1px solid var(--line);margin:5px 4px}.menu .ic{display:flex;color:var(--fg2);margin:0 -2px}.menu .big{padding:0 8px 6px 30px;font-size:11.5px;line-height:16px;color:var(--fg2)}
    .menu .ck{flex:none;width:13px;height:13px;border:1px solid var(--ph);border-radius:4px;display:grid;place-items:center;margin:0 -3px}.menu [aria-checked=true] .ck{background:var(--solid);border-color:var(--solid);color:var(--page)}.menu [aria-checked=false] .ck svg{visibility:hidden}
    .box{width:300px;max-height:70vh;padding:12px 14px}.box h4{margin:0 0 6px;font:inherit;font-weight:500;font-variation-settings:var(--strong)}
    .box p{margin:0 0 8px;color:var(--fg2);font-size:12.5px;line-height:18px}.box .q{color:var(--fg);padding-left:9px;border-left:3px solid #f5cf4e;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;overflow-wrap:anywhere}
    .box .bad{color:var(--bad)}
    .box b{font-weight:500;color:var(--fg)}.box label{position:relative;display:block}.box label svg{position:absolute;right:9px;top:9px;pointer-events:none;color:var(--fg2)}
    .box select{all:unset;box-sizing:border-box;width:100%;margin-bottom:8px;padding:5px 26px 5px 9px;border:1px solid var(--line);border-radius:8px;background:var(--fill)}.box select:focus-visible{outline:2px solid var(--accent)}.box option{background:var(--surface);color:var(--fg)}
    .box .btns{display:flex;justify-content:flex-end;gap:6px;margin-top:4px}.menu .btns button{display:block;width:auto;padding:5px 12px;border-radius:8px}.menu .btns .do{background:var(--solid);color:var(--page)}.menu .btns .do[disabled]{opacity:.5;cursor:default}
  </style>`;
  // the notes, and the menus they open (apart, on the page itself: a panel would cut a menu off), each in a shadow root so
  // claude.ai's styles and ours never mix
  const mk = (id, inner) => { const h = document.createElement('div'); h.id = id; const r = h.attachShadow({ mode: 'open' }); r.innerHTML = STYLE + inner; return [h, r]; };
  const [host, root] = mk('claude-code-notes', '<div class="wrap"></div>'), [popHost, pop] = mk('claude-code-notes-menu', '<div class="tos"></div><div class="drop"></div>');
  const wrap = root.querySelector('.wrap'), tos = pop.querySelector('.tos'), drop = pop.querySelector('.drop');
  // what is done in the notes is not the page's business (its shortcuts, its drag and drop, its focus rules)
  for (const t of ['pointerdown', 'mousedown', 'click', 'dblclick', 'keydown', 'keyup', 'keypress', 'paste']) for (const h of [host, popHost]) h.addEventListener(t, (e) => e.stopPropagation());
  function theme() {
    const c = getComputedStyle(document.querySelector(page.tokens) || document.body), axes = getComputedStyle(document.body).fontVariationSettings || 'normal';
    for (const h of [host, popHost]) {
      for (const [k, [name, none]] of Object.entries(TOKENS)) { const v = c.getPropertyValue('--cds-' + name).trim() || none; if (h.style.getPropertyValue('--' + k) !== v) h.style.setProperty('--' + k, v); }
      h.style.setProperty('--axes', axes); h.style.setProperty('--strong', /"wght" \d+/.test(axes) ? axes.replace(/"wght" \d+/, '"wght" 480') : axes);
      h.style.colorScheme = c.colorScheme;
    }
  }

  // ---- where the notes are: 'right' (the side panel or the activity panel, whichever is open), 'left' (the session list) or 'float'
  let mode = 'right', dockH = 340, peek = false, shape = '';
  // the panel's own box is a flex column: the notes are one more item in it, so the page makes the room by itself
  const seat = (mode) => {
    const fits = (el) => el && el.offsetWidth > 120 && el.getBoundingClientRect().right > 60;
    if (mode === 'left') { const foot = document.querySelector(page.sidebarFoot); return fits(foot?.parentElement) ? { parent: foot.parentElement, before: foot } : null; }
    const parent = mode === 'right' && [page.sidePanel, page.activityBody].map((q) => [...document.querySelectorAll(q)].find(fits)).find(Boolean);
    return parent ? { parent, before: null } : null;
  };
  // puts the notes where they belong now, and says whether that changed. A closed panel leaves the small pill on the page.
  function mount() {
    const at = seat(mode), parent = at?.parent || document.documentElement, is = at ? 'dock' : mode === 'float' ? 'float' : peek ? 'float' : 'pill';
    if (at) peek = false;
    if (host.parentElement !== parent || (at && host.nextElementSibling !== at.before)) { parent.insertBefore(host, at?.before || null); typing = busy = false; editing = null; draftSel = null; }
    if (!popHost.isConnected) document.documentElement.append(popHost);
    host.classList.toggle('dock', !!at); host.classList.toggle('right', !!at && mode === 'right');
    const now = is + mode, changed = now !== shape; shape = now;
    if (changed) lastHtml = '';
    return { is, changed };
  }
  const replying = new Set(), full = new Set(), older = new Set(); // notes opened for a reply; long notes shown whole; notes that show what was said before
  let pos = { right: 18, top: 70 }, busy = false, asking = null;
  // What is typed and not sent yet belongs to its session, and outlives a redraw, a look at another session and a reload: a new note,
  // the new ones on their way to the server, and by note what is typed under it (a reply, an answer to a point, why it is cancelled).
  const bags = new Map(), TYPED = 'typed.', PARTS = ['replies', 'saying', 'reasons'];
  function bagOf(sid) {
    let b = bags.get(sid); if (b) return b;
    b = { sid, draft: '', going: [], replies: new Map(), saying: new Map(), reasons: new Map() }; bags.set(sid, b);
    if (sid) chrome.storage.local.get([TYPED + sid], (v) => {
      const was = v[TYPED + sid]; if (!was) return;
      if (!b.draft) b.draft = was.draft || ''; for (const k of PARTS) for (const [id, text] of was[k] || []) if (!b[k].has(id)) b[k].set(id, text);
      if (bag === b) { lastHtml = ''; draw(); fill(); }
    });
    return b;
  }
  function keep(b) {
    const out = { draft: [...b.going, b.draft].filter((t) => t.trim()).join('\n') }; for (const k of PARTS) out[k] = [...b[k]].filter(([, t]) => t.trim());
    if (out.draft || PARTS.some((k) => out[k].length)) chrome.storage.local.set({ [TYPED + b.sid]: out }); else chrome.storage.local.remove(TYPED + b.sid);
  }
  let bag = bagOf(null), draftH = 0, draftSel = null, typing = false, lastHtml = '', partly = false;
  const fill = () => { const box = root.querySelector('.add textarea'); if (box && box.value !== bag.draft) { box.value = bag.draft; box.dispatchEvent(new Event('fit')); } };
  const sending = new Map(); // note id + ':' + point -> the answer on its way
  const MAX = 4000;
  const UNDO_MS = 6000;
  const closing = new Map(); // id -> { note, timer, sid }: closed on the page, not yet on the server
  // leaving the page or the session: what was closed is closed now, there is no Undo to wait for any more
  function closeNow() {
    for (const [id, c] of closing) { clearTimeout(c.timer); call(`/s/${c.sid}/notes/${id}?by=person`, 'DELETE'); }
    notes = notes.filter((n) => !closing.has(n.id)); closing.clear();
  }
  addEventListener('pagehide', () => { if (editing) finishEdit?.(true); closeNow(); });
  // what waits for the person first, then what they have to read, then what is under way, then their own list
  // once the person has moved one, the order is theirs: a note that came later stands after the one it would have followed
  const shown = () => {
    const turn = (n) => kinds[kindOf(n)]?.place ?? 3, own = notes.filter((n) => !closing.has(n.id) && !(sure(n) && n.points.every((p) => Date.now() - Date.parse(p.answer.at) > 600_000))).sort((a, b) => turn(a) - turn(b)), out = own.filter((n) => n.pos != null).sort((a, b) => a.pos - b.pos);
    if (out.length) own.forEach((n, i) => { if (n.pos == null) out.splice(out.indexOf(own[i - 1]) + 1, 0, n); });
    return out.length ? out : own;
  };
  // dictation (Chrome's Web Speech API): words go into "Add a note…"; language toggles PT / EN
  let rec = null, recBase = '', micLang = 'pt-PT', finishEdit = null, unsaved = null;
  chrome.storage.local.get(['pos', 'open', 'draftH', 'micLang', 'mode', 'dockH', 'railW'], (v) => { if (v.railW) railW = v.railW; if (['left', 'right', 'float'].includes(v.mode)) mode = v.mode; if (v.dockH) dockH = v.dockH; if (v.pos) pos = v.pos; if (v.open === false) open = false; if (v.draftH) draftH = v.draftH; if (v.micLang) micLang = v.micLang; draw(); });
  function mic() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { err = T('Dictation needs Chrome speech recognition'); lastHtml = ''; draw(); return; }
    if (rec) { rec.stop(); return; }
    rec = new SR(); rec.lang = micLang; rec.continuous = true; rec.interimResults = true;
    const my = bag; recBase = my.draft.trim() ? my.draft.replace(/\s*$/, ' ') : ''; // it goes on writing where it was started
    rec.onresult = (e) => {
      let said = ''; for (const r of e.results) said += r[0].transcript;
      my.draft = (recBase + said.trim()).slice(0, MAX); keep(my); fill();
    };
    rec.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') err = T('Microphone blocked for claude.ai (site settings)'); };
    rec.onend = () => { rec = null; lastHtml = ''; draw(); };
    try { rec.start(); } catch { rec = null; }
    err = ''; lastHtml = ''; draw();
  }
  // a click anywhere outside the note being edited ends the edit (saved), like Enter. Not on the heading: a redraw now would take it
  // from under the mouse that is about to drag it (losing the focus ends the edit there).
  document.addEventListener('pointerdown', (e) => {
    if (!editing || !finishEdit) return;
    const t = root.querySelector(`li[data-id="${editing}"] .txt`);
    const path = e.composedPath(); if (t && !path.includes(t) && !path.includes(root.querySelector('.head'))) finishEdit(true);
  }, true);

  const copy = async (text) => {
    try { await navigator.clipboard.writeText(text); return true; } catch {} // refused, or not there at all: the phone page comes over plain http
    const t = document.createElement('textarea'); t.value = text; t.readOnly = true; // read only: no keyboard comes up on a phone
    t.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'; document.body.append(t);
    try { t.focus({ preventScroll: true }); t.setSelectionRange(0, text.length); return document.execCommand('copy'); } catch { return false; } finally { t.remove(); }
  };
  // a text with its addresses as links. Sliding a note by one does not open it: the mouse is let go elsewhere
  const rich = (text) => String(text).split(/(https?:\/\/[^\s<>"]+)/).map((t, i) => {
    if (!(i % 2)) return esc(t);
    let url = t.replace(/[.,;:!?'*\]]+$/, ''); if (url.endsWith(')') && !url.includes('(')) url = url.replace(/\)+[.,;:!?]*$/, ''); // the end of the sentence is not part of it
    return `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(url)}</a>${esc(t.slice(url.length))}`;
  }).join('');
  const when = (iso) => { const d = new Date(iso); return d.toLocaleDateString(ccnWords.locale, { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString(ccnWords.locale, { hour: '2-digit', minute: '2-digit' }); };
  const place = (el) => {
    if (el.classList.contains('dock')) { el.style.maxHeight = `min(${dockH}px, 60vh)`; return; }
    if (el.classList.contains('card') && pos.w) { el.style.width = Math.min(pos.w, innerWidth - 10) + 'px'; el.style.height = pos.h + 'px'; el.classList.add('sized'); }
    // whatever the window's size, the whole heading stays in it
    el.style.top = Math.max(0, Math.min(pos.top, innerHeight - 40)) + 'px'; el.style.right = Math.max(0, Math.min(pos.right, document.documentElement.clientWidth - el.offsetWidth)) + 'px';
  };
  addEventListener('resize', () => { const el = wrap.firstElementChild; if (el) place(el); });

  // ---- sending a note to a session of the group
  const late = (n) => n.sent?.state === 'waiting' && Date.now() - Date.parse(n.sent.until) > 600_000; // its time came and nobody took it up
  const soon = (iso) => (new Date(iso).toDateString() === new Date().toDateString() ? new Date(iso).toLocaleTimeString(ccnWords.locale, { hour: '2-digit', minute: '2-digit' }) : when(iso));
  // the kind of a note: one the person called off is not done on the server, and says why it is not
  const kindOf = (n) => (n.sent ? (n.sent.state === 'notdone' && n.sent.cancel ? 'cancelled' : n.sent.state) : n.see ? 'see' : 'kept');
  const stateOf = (n) => {
    const s = ccn.groupOf(n.sent.to)?.sessions.find((x) => x.id === n.sent.to), q = n.sent.before;
    if (s?.opening && n.sent.state === 'sent') return T('opening the fork…');
    if (n.sent.cancel && n.sent.thread?.at(-1)?.cancel && ['sent', 'received', 'working'].includes(n.sent.state)) return T(s && !s.online ? 'cancelled, the session answers when it is back' : 'cancelling, its session answers in a moment');
    if (n.sent.state === 'waiting') return late(n) ? T('late since {0}', soon(n.sent.until)) + (s?.online ? '' : T(', the session is offline')) : T(kinds.waiting.says, soon(n.sent.until));
    if (n.sent.held) return T('waiting until #{0} is done', n.sent.after);
    if (q && s?.online) return T('in the queue, {0} before it', q);
    if (n.sent.state === 'sent' && s && !s.online) return T('waiting, the session is offline');
    return T(kinds[kindOf(n)]?.says || n.sent.state) + (n.sent.state === 'question' && n.points?.length > 1 ? T(', {0} to go', n.points.filter((p) => !p.answer).length) : '');
  };
  function sentHtml(n) {
    const s = n.sent, me = s.to === sid, ask = (s.state === 'question' && !n.points) || replying.has(n.id) || !!bag.replies.get(n.id)?.trim();
    const fork = ccn.groupOf(s.to)?.sessions.find((x) => x.id === s.to)?.fork; // a fork is called after its note: saying it again helps nobody
    const name = esc(fork ? T('fork of {0}', ccn.nameOf(fork.of)) : ccn.groupOf(s.to) ? ccn.nameOf(s.to) : s.name || ccn.nameOf(s.to));
    const where = !me || ccn.groupOf(sid) ? (me || !ccn.groupOf(s.to) ? '→ ' + name : `<button class="to-s" data-open="${s.to}" title="${T('Open this conversation')}">→ ${name}</button>`) + ' · ' : ''; // the same words on the page of every session of the group
    // the last answer counts, with what was said after it; the ones before it are folded away
    const last = s.thread.findLastIndex((t) => t.by === 'claude'), before = Math.max(0, last), all = older.has(n.id), thread = all ? s.thread : s.thread.slice(before);
    const line = (head, text, more = 'chk') => (text ? `<div class="say ${more}"><b>${T(head)}</b> ${rich(text)}</div>` : ''), waits = s.state === 'waiting';
    return `<div class="sent ${s.state}"><span class="st">${where}${s.held ? `<span class="ref" title="${T('Shows the note it waits for')}">${esc(stateOf(n))}</span>` : esc(stateOf(n))}</span>${line('What for:', n.why, 'why')}${before ? `<div><button class="old lnk">${all ? T('Hide earlier') : T('Show {0} earlier', before)}</button></div>` : ''}${thread.map((t) => t.points && n.points ? pointsHtml(n) : `<div class="say${t.by === 'claude' ? '' : ' me'}">${t.by === 'claude' ? rich(ccnWords.said(t.text)) : t.cancel ? T('you: cancel it') + (t.text ? '. ' + rich(t.text) : '') : T('you: ') + rich(t.text)}</div>${line('Decided:', t.decided, 'dec')}${line('Checked:', t.checked)}`).join('')}${waits && plans.has(n.id) ? line('Plan:', n.plan) : ''}${waits && asking === n.id ? cancelHtml(n) : ask
      ? `<div class="field"><textarea class="reply" rows="1" maxlength="4000" placeholder="${T('Answer, Enter sends')}"></textarea></div>`
      : ['done', 'notdone', 'waiting'].includes(s.state) ? `<div class="lnks"><button class="more lnk">${T('Reply')}</button>${waits ? `<button class="off1 lnk">${T('Cancel…')}</button>` : ''}${waits && n.plan ? `<button class="plan lnk">${T(plans.has(n.id) ? 'Hide the plan' : 'Show the plan')}</button>` : ''}</div>` : ''}</div>`;
  }
  // Calling off what waits for its time: what it was for is in the note above, and what falls with it is said here. The reason goes to
  // the session, which answers what is given up.
  const plans = new Set(); // the plans that are open
  function cancelHtml(n) {
    const falls = notes.filter((x) => x.sent?.after === n.id && ['sent', 'received'].includes(x.sent.state));
    return `<div class="callo"><div class="lead">${T('Cancel what was set for {0}?', esc(soon(n.sent.until)))}</div><div class="rest">${T('The session says what is given up, and asks you first if it matters.')}${falls.map((x) => `<br>${T('Not started either: {0}', esc('#' + x.id + ' ' + x.text.split('\n')[0].slice(0, 60)))}`).join('')}</div>
      <div class="field"><textarea class="reason" rows="1" maxlength="4000" placeholder="${T('Why? (you can leave it empty)')}"></textarea></div><div class="bs"><button class="callit">${T('Cancel it')}</button><button class="main keep">${T('Keep it')}</button></div></div>`;
  }
  // what waits for a word of the person: one thing or several, each with the buttons the session found fitting, and always room for
  // their own words. An answered one folds to a line, so what is left stands out.
  // the first line says what it is about, the rest why
  const twoTone = (text) => { const [a, ...b] = text.split('\n'), rest = b.join('\n').trim(); return `<span class="lead">${rich(a)}</span>${rest ? `<span class="rest">${rich(rest)}</span>` : ''}`; };
  const buttonsOf = (n, p) => p.choices || (n.see ? ['Agree'] : []);
  function pointsHtml(n) {
    const open = n.see ? !n.sent : n.sent?.state === 'question', many = n.points.length > 1;
    return `<div class="pts${many ? ' many' : ''}">${n.points.map((p, i) => { const bs = buttonsOf(n, p), a = p.answer, own = a && !bs.includes(a.text), on = sending.get(n.id + ':' + i); return `<div class="pt${on == null ? '' : ' sending'}" data-i="${i}">${many ? `<span class="no">${i + 1}</span>` : ''}${p.text ? `<div class="q${open ? '' : ' old'}">${twoTone(p.text)}</div>` : ''}${a && open && n.see && !many ? `<button class="chg lnk">${T('Change')}</button>` : a
      ? `<div><span class="a${own && n.see ? ' me' : ''}">${own && n.see ? T('you: ') : '✓ '}${rich(n.see && !p.choices ? T(a.text) : a.text)}</span>${open ? `<button class="chg lnk">${T('Change')}</button>` : ''}</div>`
      : open ? `<div class="bs">${bs.map((c, k) => `<button class="${k ? '' : 'main'}${on === c ? ' picked' : ''}" data-say="${esc(c)}">${esc(p.choices ? c : T(c))}</button>`).join('')}<div class="field"><textarea class="own-t" rows="1" maxlength="4000" placeholder="${T(n.see ? 'If not, write' : bs.length ? 'Or write' : 'Your answer')}"></textarea></div><button class="main go${on ? ' picked' : ''}">${T('Send')}</button></div>` : ''}</div>`; }).join('')}</div>`;
  }
  const sure = (n) => n.see && !n.sent && n.points.every((p) => p.answer);
  const seeHtml = (n) => `<span class="st s2">${ccn.groupOf(sid) ? `<button class="to-s" data-open="${n.from || sid}" title="${T('Open this conversation')}">${esc(ccn.nameOf(n.from || sid))}</button> · ` : ''}${T(sure(n) ? 'you agreed ✓' : kinds.see.says)}</span>`;
  const closeTos = () => { tos.innerHTML = ''; root.querySelectorAll('.on').forEach((b) => { if (!b.classList.contains('mic')) b.classList.remove('on'); }); };
  // below the button, or above it where there is no room, and never past the edge of the window, also when its text arrives later
  function under(m, r) {
    const put = () => { const h = m.offsetHeight, down = r.bottom + 4, up = r.top - h - 4; m.style.top = Math.max(8, down + h <= innerHeight - 8 ? down : up >= 8 ? up : innerHeight - h - 8) + 'px'; };
    put(); new ResizeObserver(put).observe(m);
  }
  // a small menu under one of our buttons; pick(button) runs with the row that was chosen
  function menu(btn, html, pick) {
    const again = btn.classList.contains('on'); closeTos(); if (again) return;
    btn.classList.add('on');
    tos.innerHTML = `<div class="menu to" role="menu">${html}</div>`;
    const m = tos.firstChild, r = btn.getBoundingClientRect();
    m.style.left = Math.max(8, Math.min(innerWidth - 248, r.right - 240)) + 'px';
    under(m, r);
    m.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; if ('check' in b.dataset) { const on = b.getAttribute('aria-checked') !== 'true'; b.setAttribute('aria-checked', on); m.querySelectorAll('[data-fork]').forEach((f) => { f.disabled = on; f.title = on ? T('A fork starts right away') : ''; }); return; } const after = !!m.querySelector('[data-check][aria-checked=true]'); closeTos(); pick(b, after); };
    m.onkeydown = (e) => {
      const bs = [...m.querySelectorAll('button')], i = bs.indexOf(pop.activeElement);
      if (e.key === 'Escape') { closeTos(); btn.focus(); } else if (e.key === 'ArrowDown') bs[(i + 1) % bs.length].focus(); else if (e.key === 'ArrowUp') bs[(i - 1 + bs.length) % bs.length].focus(); else return;
      e.preventDefault();
    };
    m.querySelector('button').focus();
  }
  // the sessions a note can go to: always this one, and the rest of its group (master first). A long note is probably a job of its
  // own, so for one of those the fork comes first, with the reason.
  const LONG = 500;
  function sendMenu(btn, text, send, note) {
    const g = ccn.groupOf(sid), all = (g ? ccn.ordered(g) : [{ id: sid, name: T('This session'), online: true }]).filter((s) => !s.opening);
    const full = (s) => (s.tokens ? Math.round(s.tokens / 1000) + 'k' : '');
    const row = (s) => { const master = g && s.id === g.master, tag = [master && T('master'), g && s.id === sid && T('this one'), full(s)].filter(Boolean).join(' · ');
      return `<button role="menuitem" data-to="${s.id}" class="${s.online ? '' : 'off'}${s.fork ? ' fk' : g && !master ? ' thread' : ''}" title="${T(s.online ? 'online' : 'offline: it gets the note when it is back')}${s.tokens ? T('; its conversation is {0} tokens long', full(s)) : ''}"><i></i><span class="n">${esc(s.name)}</span><span class="r">${tag}</span></button>`; };
    const long = text().length > LONG, waiting = notes.some((n) => n.id !== note && ['sent', 'received', 'working', 'question', 'waiting'].includes(n.sent?.state));
    const fork = ccn.forks ? `<button role="menuitem" data-fork="1"><span class="ic">${FORK}</span><span class="n">${T('In a new fork…')}</span></button>` : '';
    menu(btn, `${fork && long ? `${fork}<div class="big">${T('This is a long one. A fork does it apart, and the session stays light.')}</div><hr>` : ''}<div class="h">${T('Send, and start working on it')}</div>${all.map(row).join('')}${g ? '' : `<button class="grp"><span class="n">${T('Group sessions…')}</span></button>`}${waiting
      ? `<hr><button role="menuitemcheckbox" data-check aria-checked="false" title="${T('If the one before it is not done, this one is not started')}"><span class="ck">${icon('M3.5 8.5l3 3 6-7', 11)}</span><span class="n">${T('Only after the one before is done')}</span></button>` : ''}${fork && !long ? '<hr>' + fork : ''}`,
    (b, after) => { if (b.dataset.to) send(b.dataset.to, after); else if (b.dataset.fork) forkBox(btn, { text: text(), note }); else ccn.pick?.(); });
  }
  // a small window under one of our buttons, with its own content
  function box(btn, html) {
    if (!btn.isConnected) btn = root.querySelector('.add .go') || btn; // redrawn meanwhile
    closeTos(); btn.classList.add('on');
    tos.innerHTML = `<div class="menu box" role="dialog">${html}</div>`;
    const m = tos.firstChild, r = btn.getBoundingClientRect(), w = m.offsetWidth;
    m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px';
    under(m, r);
    m.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); closeTos(); btn.focus(); } };
    const no = m.querySelector('.cancel'); if (no) no.onclick = () => closeTos();
    return m;
  }
  const ago = (iso) => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return m < 1 ? T('just now') : m < 60 ? T('{0} min ago', m) : m < 48 * 60 ? T('{0} h ago', Math.round(m / 60)) : T('{0} days ago', Math.round(m / 1440)); };
  // the session itself, or for a fork the one it came from
  const lasting = () => { const s = ccn.groupOf(sid)?.sessions.find((x) => x.id === sid); return s?.fork?.of || sid; };
  // nothing opens without this: which session it comes from, what it will know, and what it is for
  function forkBox(btn, { text = '', note } = {}) {
    const g = ccn.groupOf(sid), can = g ? ccn.ordered(g).filter((s) => !s.fork) : [{ id: sid, name: document.title.replace(/ [-–|\\] Claude.*$/, '').trim() || T('This session') }];
    const m = box(btn, `<h4>${T('Open a fork')}</h4><label><select aria-label="${T('Fork of')}">${can.map((s) => `<option value="${s.id}"${s.id === lasting() ? ' selected' : ''}>${T('of {0}', esc(s.name))}</option>`).join('')}</select>${DOWN}</label>
      <p class="what">…</p>${text ? `<p class="q">${esc(text.slice(0, 400))}</p>` : ''}<p class="bad" hidden></p><div class="btns"><button class="cancel">${T('Cancel')}</button><button class="do">${T(text ? 'Open and send' : 'Open fork')}</button></div>`);
    const pick = m.querySelector('select'), what = m.querySelector('.what'), bad = m.querySelector('.bad'), go = m.querySelector('.do');
    const say = async () => {
      const of = pick.value, r = await call(`/s/${of}/sheet`); if (pick.value !== of || !m.isConnected) return;
      const name = can.find((s) => s.id === of).name;
      what.innerHTML = T('A new conversation under {0}, on the same files.', `<b>${esc(name)}</b>`) + ' ' + (r.data?.at ? T('It starts from the sheet, written {0}, not from the whole conversation.', ago(r.data.at)) : T('There is no sheet yet, so it will only know the project’s own files.'));
    };
    pick.onchange = say; say(); go.focus();
    go.onclick = async () => {
      const my = bag; go.disabled = true; bad.hidden = true;
      const r = await call(`/s/${pick.value === lasting() ? sid : pick.value}/forks`, 'POST', { name: can.find((s) => s.id === pick.value).name, by: 'person', ...(note ? { note } : text ? { text } : {}) });
      if (r.error) { bad.textContent = T('Not opened: {0}', r.error); bad.hidden = false; go.disabled = false; return; }
      if (text && !note) { my.draft = ''; keep(my); draftSel = null; }
      closeTos(); lastHtml = ''; await ccn.refreshGroups(); refresh();
    };
  }
  // where the notes live
  function placeMenu(btn) {
    const row = (m, ic, name) => `<button role="menuitemradio" aria-checked="${mode === m}" data-mode="${m}">${ic}<span class="n">${name}</span><span class="r">${mode === m ? TICK : ''}</span></button>`;
    menu(btn, row('left', LEFT, T('Left panel')) + row('right', RIGHT, T('Right panel')) + row('float', FLOAT, T('Floating')), (b) => {
      mode = b.dataset.mode; open = true; peek = false; typing = busy = false; editing = null; chrome.storage.local.set({ mode, open }); mount(); lastHtml = ''; draw();
    });
  }
  document.addEventListener('pointerdown', (e) => { if (tos.firstChild && !e.composedPath().some((el) => el === tos || ['go', 'where'].some((c) => el.classList?.contains(c)))) closeTos(); }, true);
  // a failed change is said on the card instead of being lost quietly
  const tell = async (path, method, body) => { const r = await call(path, method, body); if (!r.error || r.status) await refresh(); if (r.error) { err = T('Not sent. Notes server: {0}', r.error); lastHtml = ''; draw(); } return !r.error; };

  // how many wait for the person, beside how many there are
  const you = () => { const n = shown().filter((x) => kindOf(x) === 'question' || late(x)).length; return n ? `<i class="you" title="${T('{0} waiting for you', n)}">${n}</i>` : ''; };
  // puts everything of the new card in place of the old, but for the note (or the box for a new one) that is being written in: taken out
  // of the page, even for a moment, it would lose the cursor, and a phone its keyboard. False when that note is no more.
  function around(held, html) {
    const next = document.createElement('div'); next.innerHTML = html;
    const same = held.matches('li') ? next.querySelector(`li[data-id="${held.dataset.id}"]`) : next.querySelector('.add'); if (!same) return false;
    for (let a = held, b = same; a.parentNode !== wrap; a = a.parentNode, b = b.parentNode) {
      const all = [...b.parentNode.childNodes], at = all.indexOf(b); for (const x of [...a.parentNode.childNodes]) if (x !== a) x.remove();
      a.before(...all.slice(0, at)); a.after(...all.slice(at + 1));
    }
    return true;
  }

  function draw() {
    if (!sid) { host.remove(); closeTos(); shape = ''; return; }
    const { is, changed } = mount(); theme();
    const settle = () => { typing = busy = false; editing = null; draftSel = null; lastHtml = ''; };
    // small or folded, the notes have no room for the line: a dot says there is something to read
    const off = ccn.broken(), warn = off.length ? `<i class="dot" title="${T('claude.ai changed its page: open the notes to see what may not work')}"></i>` : '';
    if (is === 'pill' || (is === 'float' && !open && !peek)) {
      if (busy && wrap.querySelector('.pill')) return; // it is being dragged
      settle();
      wrap.innerHTML = `<button class="pill" title="${T('Notes of this session: click to open, drag to move or to a side panel')}">${PIN}${shown().length}${you()}${warn}</button>`;
      const p = wrap.firstChild; place(p); p.onclick = () => { if (mode === 'float') { open = true; chrome.storage.local.set({ open }); } else peek = true; draw(); };
      drag(p);
      return;
    }
    // never redraw under the person's dragging, resizing or editing. The box they write in stays as it is, and the rest is drawn around it.
    const held = !changed && typing && wrap.contains(root.activeElement) && root.activeElement.closest('li,.add');
    if (!changed && (editing || busy || (typing && !held))) return;
    const dock = is === 'dock', shut = dock && !open;
    const noteHtml = (n) => `<li data-id="${n.id}" class="${full.has(n.id) ? 'full ' : ''}${n.sent ? 'to-' + kindOf(n) + (late(n) ? ' late' : '') : n.see ? 'see' + (sure(n) ? ' sure' : '') : ''}"><div class="txt" title="${T('Double-click to edit. Drag right to send, left to close, up or down to move')}">${n.see ? twoTone(n.text) : rich(n.text)}</div><button class="exp lnk" hidden>${T(full.has(n.id) ? 'Show less' : 'Show more')}</button>
      <div class="meta"><span title="${esc(ccn.groupOf(sid) ? T('Written in {0}', ccn.nameOf(n.from || sid)) : '')}">${n.by === 'claude' ? 'Claude' : T('you')}</span><span>${when(n.at)}</span><span class="nid" title="${T('Click to copy')}">#${n.id}</span>${ccn.groupOf(sid) && !n.sent && !n.see ? `<span class="free">${T(kinds.kept.says)}</span>` : ''}</div>${n.see && !n.sent ? seeHtml(n) : ''}${n.sent ? sentHtml(n) : ''}${n.points && !n.sent?.thread.some((t) => t.points) ? pointsHtml(n) : ''}${asking === n.id && n.sent?.state !== 'waiting'
      ? `<div class="ask">${T('Close?')} <button class="yes">${T('Yes')}</button><button class="no">${T('No')}</button></div>`
      : `<div class="acts"><button class="ib go" title="${T(n.sent ? 'Send again, or to another session' : 'Send to a session')}" aria-label="${T('Send this note to a session')}">${PLANE}</button><button class="ib x" title="${T(n.sent?.state === 'waiting' ? 'Cancel…' : 'Close this note')}" aria-label="${T(n.sent?.state === 'waiting' ? 'Cancel…' : 'Close this note')}">${CROSS}</button></div>`}</li>`;
    const count = shown().length, title = `${T('Notes')}${count ? ` <b>${count}</b>` : ''}${you()}`;
    const html = `<div class="card ${dock ? 'dock' : 'float'}${shut ? ' shut' : ''}"><div class="head" title="${T('Drag to a side panel, or anywhere')}">${dock ? `<button class="t fold" title="${T(shut ? 'Show the notes' : 'Fold the notes')}" aria-expanded="${!shut}">${title}${DOWN}${shut ? warn : ''}</button><span style="flex:1"></span>` : `<span class="t">${title}</span>`}<button class="ib where" title="${T('Where the notes are')}" aria-label="${T('Where the notes are')}">${{ left: LEFT, right: RIGHT, float: FLOAT }[mode]}</button>${dock ? '' : `<button class="ib min" title="${T('Minimize')}" aria-label="${T('Minimize')}">${MINUS}</button>`}</div>
      ${shut ? '' : `${off.length ? `<div class="off"><span>${T('claude.ai changed its page. These may not work: {0}.', esc(off.map((x) => T(x)).join(', ')))}</span><button class="ib hush" title="${T('Hide this')}" aria-label="${T('Hide this')}">${CROSS}</button></div>` : ''}${err ? `<div class="err">${esc(err)}</div>` : ''}
      ${count ? `<ul>${shown().map(noteHtml).join('')}</ul>` : (err ? '' : `<div class="empty">${T(loaded ? 'No notes yet.' : 'Loading…')}</div>`)}
      ${[...closing.values()].map((c) => `<div class="undo" data-id="${c.note.id}"><span>${T('Closed: {0}', esc(c.note.text.slice(0, 60)))}</span><button>${T('Undo')}</button></div>`).join('')}
      <div class="add"><div class="grip" title="${T('Drag to make room')}"></div><div class="field"><textarea rows="1" placeholder="${T('Add a note')}" title="${T('Enter saves, Shift+Enter makes a new line')}" maxlength="${MAX}"></textarea>
        <div class="row"><button class="ib mic${rec ? ' on' : ''}" title="${T(rec ? 'Listening… click to stop' : 'Dictate')}" aria-label="${T('Dictate')}">${MIC}</button><button class="lang" title="${T('Dictation language')}">${micLang.slice(0, 2).toUpperCase()}</button><span class="sp"></span>${bag.draft.length > MAX - 300 ? `<span class="hint">${bag.draft.length}/${MAX}</span>` : ''}<button class="store${bag.draft.trim() ? ' ready' : ''}" title="${T('Keep it for later: nobody works on it until you send it')}">${T('Save')}</button><button class="ib go${bag.draft.trim() ? ' ready' : ''}" title="${T('Send to a session')}" aria-label="${T('Send what is written to a session')}">${PLANE}</button></div></div></div>`}
      ${(dock ? (shut ? [] : ['t']) : ['l', 'r', 't', 'b', 'tl', 'tr', 'bl', 'br']).map((d) => `<div class="rz ${d}" data-d="${d}"></div>`).join('')}</div>`;
    // nothing changed since the last poll: leave the card alone (a redraw would throw away the list's scroll position)
    if (html === lastHtml && (held || !partly) && wrap.firstChild?.classList?.contains('card')) return;
    const keepScroll = wrap.querySelector('ul')?.scrollTop ?? 0, note = held && held.matches('li') ? held : null, noteAt = note?.offsetTop, back = () => { if (list) list.scrollTop = keepScroll + (note ? note.offsetTop - noteAt : 0); };
    // the cursor stays in the box, so the next note can be typed right after Enter (replacing the box makes it lose the focus)
    const box = wrap.querySelector('.add textarea'), sel = box && root.activeElement === box ? [box.selectionStart, box.selectionEnd] : draftSel;
    if (held) { if (!around(held, html)) return; } else wrap.innerHTML = html;
    lastHtml = html; partly = !!held;
    const card = wrap.firstChild, my = bag; place(card);
    const list = card.querySelector('ul'); back();
    const min = card.querySelector('.min'); if (min) min.onclick = () => { settle(); if (mode === 'float') { open = false; chrome.storage.local.set({ open }); } peek = false; draw(); };
    const fold = card.querySelector('.fold'); if (fold) fold.onclick = () => { settle(); open = !open; chrome.storage.local.set({ open }); draw(); };
    const hush = card.querySelector('.hush'); if (hush) hush.onclick = () => ccn.hush();
    const where = card.querySelector('.where'); where.onclick = () => placeMenu(where);
    drag(card.querySelector('.head'));
    card.querySelectorAll('.rz').forEach((h) => (dock ? dockSize(card, h) : resize(card, h, h.dataset.d)));
    if (shut) return;
    card.querySelectorAll('li').forEach((li) => {
      if (li === note) return;
      const id = li.dataset.id, n = notes.find((x) => x.id === id), txt = li.querySelector('.txt');
      const exp = li.querySelector('.exp');
      if (full.has(id) || txt.scrollHeight > txt.clientHeight + 2) exp.hidden = false;
      exp.onclick = () => { if (!full.delete(id)) full.add(id); draw(); };
      const askClose = () => { asking = id; lastHtml = ''; draw(); root.querySelector(`li[data-id="${id}"] .callo`)?.scrollIntoView({ block: 'nearest' }); };
      const x = li.querySelector('.x'); if (x) x.onclick = () => askClose();
      const no = li.querySelector('.no'); if (no) no.onclick = () => { asking = null; draw(); };
      const yes = li.querySelector('.yes'), shutNote = () => {
        asking = null;
        const s = sid;
        const timer = setTimeout(async () => { closing.delete(id); await tell(`/s/${s}/notes/${id}?by=person`, 'DELETE'); }, UNDO_MS);
        closing.set(id, { note: n, timer, sid: s }); draw();
      };
      if (yes) yes.onclick = shutNote;
      const go = li.querySelector('.go'); if (go) go.onclick = () => sendMenu(go, () => n.text, (to, after) => tell(`/s/${sid}/notes/${id}/send`, 'POST', { to, after, by: 'person' }), id);
      slide(li, n, n.sent?.state === 'waiting' ? askClose : shutNote, () => go?.click());
      const off1 = li.querySelector('.off1'); if (off1) off1.onclick = askClose;
      const plan = li.querySelector('.plan'); if (plan) plan.onclick = () => { if (!plans.delete(id)) plans.add(id); draw(); };
      const why = li.querySelector('.reason');
      if (why) {
        const fitWhy = () => { why.style.height = 'auto'; why.style.height = Math.min(why.scrollHeight + 2, 160) + 'px'; }, back = () => { typing = false; asking = null; my.reasons.delete(id); keep(my); lastHtml = ''; draw(); };
        const off = async () => { typing = false; const b = li.querySelector('.callit'); b.disabled = why.disabled = true; if (await tell(`/s/${sid}/notes/${id}/cancel`, 'POST', { text: why.value.trim(), by: 'person' })) { asking = null; my.reasons.delete(id); keep(my); } lastHtml = ''; draw(); };
        why.value = bag.reasons.get(id) || ''; fitWhy();
        why.onfocus = () => { typing = true; }; why.onblur = () => { typing = false; }; why.oninput = () => { my.reasons.set(id, why.value); keep(my); fitWhy(); }; why.onkeypress = why.onkeyup = (e) => e.stopPropagation();
        why.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); back(); } if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); off(); } };
        li.querySelector('.callit').onclick = off; li.querySelector('.keep').onclick = back;
      }
      // to the conversation that has the note, the way a click on it in the list goes there
      const to = li.querySelector('.to-s'); if (to) to.onclick = (e) => { e.stopPropagation(); const path = '/code/' + to.dataset.open, a = document.querySelector(`${ccn.page?.sidebar || 'body'} a[href="${path}"]`); if (a) a.click(); else location.href = path; };
      const old = li.querySelector('.old.lnk'); if (old) old.onclick = () => { if (!older.delete(id)) older.add(id); draw(); };
      const more = li.querySelector('.more'); if (more) more.onclick = () => { replying.add(id); draw(); root.querySelector(`li[data-id="${id}"] .reply`)?.focus(); };
      const re = li.querySelector('.reply');
      if (re) {
        const fitRe = () => { re.style.height = 'auto'; re.style.height = Math.min(re.scrollHeight + 2, 160) + 'px'; };
        re.value = bag.replies.get(id) || ''; fitRe();
        re.onfocus = () => { typing = true; }; re.onblur = () => { typing = false; };
        re.oninput = () => { my.replies.set(id, re.value); keep(my); fitRe(); };
        re.onkeypress = re.onkeyup = (e) => e.stopPropagation();
        re.onkeydown = async (e) => {
          e.stopPropagation();
          if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
          e.preventDefault(); const t = re.value.trim(); if (!t) return;
          typing = false; re.disabled = true; // off while it is sent, so a second Enter cannot send it twice
          if (await tell(`/s/${sid}/notes/${id}/answer`, 'POST', { text: t })) { my.replies.delete(id); keep(my); replying.delete(id); }
          lastHtml = ''; draw();
        };
      }
      li.querySelectorAll('.pt').forEach((el) => {
        const i = +el.dataset.i, key = id + ':' + i, say = async (text) => {
          if (sending.has(key)) return; typing = false; sending.set(key, text); draw(); // seen at once, also where the server is far
          const ok = await tell(`/s/${sid}/notes/${id}/point`, 'POST', { i, text }); sending.delete(key); if (ok) { my.saying.delete(key); keep(my); } lastHtml = ''; draw();
        };
        el.querySelectorAll('[data-say]').forEach((b) => { b.onclick = () => say(b.dataset.say); });
        const chg = el.querySelector('.chg'); if (chg) chg.onclick = () => say('');
        const t = el.querySelector('.own-t'); if (!t) return;
        // with words of their own typed, the ready-made answers give way to Send: a click on one of them would throw the words away
        const go = el.querySelector('.go'); go.onclick = () => { if (t.value.trim()) say(t.value.trim()); };
        const fit = () => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight + 2, 160) + 'px'; el.classList.toggle('typed', !!t.value.trim()); };
        t.value = bag.saying.get(key) || ''; fit(); t.onfocus = () => { typing = true; }; t.onblur = () => { typing = false; }; t.oninput = () => { my.saying.set(key, t.value); keep(my); fit(); };
        t.onkeypress = t.onkeyup = (e) => e.stopPropagation();
        t.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') t.blur(); if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return; e.preventDefault(); if (t.value.trim()) say(t.value.trim()); };
      });
      // the note this one waits for stands out while the mouse is on those words
      const ref = li.querySelector('.ref'), it = ref && [...card.querySelectorAll('li')].find((x) => x.dataset.id === n.sent.after);
      if (it) {
        ref.onmouseenter = () => { const ul = li.parentNode; ul.classList.add('dim'); li.classList.add('asks'); it.classList.add('lit'); if (it.offsetTop < ul.scrollTop || it.offsetTop + it.offsetHeight > ul.scrollTop + ul.clientHeight) it.scrollIntoView({ block: 'nearest', behavior: calm.matches ? 'auto' : 'smooth' }); };
        ref.onmouseleave = () => { li.parentNode?.classList.remove('dim'); li.classList.remove('asks'); it.classList.remove('lit'); };
      }
      const nid = li.querySelector('.nid');
      if (nid) nid.onclick = async (e) => {
        e.stopPropagation();
        if (!await copy('#' + id)) return document.getSelection().selectAllChildren(nid);   // refused: selected, so that Ctrl+C does it
        document.getSelection().removeAllRanges(); nid.classList.add('ok'); setTimeout(() => nid.classList.remove('ok'), 1200);
      };
      const edit = (text) => {
        if (editing) return;
        editing = id; exp.hidden = true; txt.textContent = text; txt.contentEditable = 'plaintext-only'; txt.focus();
        document.getSelection().selectAllChildren(txt); document.getSelection().collapseToEnd();
        const done = async (save) => {
          if (editing !== id) return; editing = null; finishEdit = null; lastHtml = '';
          const t = txt.textContent.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();   // line breaks stay
          if (!save || !t || t === n.text) return refresh();
          const was = n.text; n.text = t; draw();
          if (await tell(`/s/${sid}/notes/${id}`, 'PATCH', { text: t, by: 'person' }) || editing || my !== bag) return;
          n.text = was; unsaved = { id, text: t }; lastHtml = ''; draw(); // not saved: the note is open again, with what was written
        };
        txt.onkeypress = txt.onkeyup = (e) => e.stopPropagation();
        txt.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); done(true); } if (e.key === 'Escape') done(false); };
        txt.onblur = () => done(true);
        finishEdit = done;
      };
      txt.ondblclick = () => edit(n.text);
      if (unsaved?.id === id) { const { text } = unsaved; unsaved = null; edit(text); }
    });
    back(); glow(); // again: the boxes in the notes have their height only now, and it crept a little each time
    card.querySelectorAll('.undo').forEach((u) => {
      u.querySelector('button').onclick = () => { const c = closing.get(u.dataset.id); if (c) { clearTimeout(c.timer); closing.delete(u.dataset.id); } draw(); };
    });
    if (held && !note) return; // the box for a new note was left as it is
    const input = card.querySelector('.add textarea'), goNew = card.querySelector('.add .go'), store = card.querySelector('.store');
    const fit = () => { input.style.height = 'auto'; input.style.height = Math.max(draftH, Math.min(input.scrollHeight, innerHeight * 0.5)) + 'px'; for (const b of [goNew, store]) b.classList.toggle('ready', !!input.value.trim()); };
    input.value = bag.draft; fit();
    if (sel && !note) { input.focus(); input.setSelectionRange(sel[0], sel[1]); }
    input.onfocus = () => { typing = true; };
    input.onblur = () => { typing = false; draftSel = null; };
    input.oninput = () => { my.draft = input.value; keep(my); fit(); };
    input.addEventListener('fit', fit);   // something else filled the box
    goNew.onclick = () => {
      if (!input.value.trim()) { input.focus(); return; }
      sendMenu(goNew, () => input.value.trim(), async (to, after) => {
        const t = input.value.trim(); if (!t) return;
        if (rec) { rec.onresult = null; rec.stop(); }
        if (await tell(`/s/${sid}/notes`, 'POST', { text: t, by: 'person', to, after })) { my.draft = ''; keep(my); draftSel = null; lastHtml = ''; draw(); fill(); }
      });
    };
    card.querySelector('.add .mic').onclick = () => mic();
    card.querySelector('.add .lang').onclick = () => {
      micLang = micLang.startsWith('pt') ? 'en-US' : 'pt-PT'; chrome.storage.local.set({ micLang });
      if (rec) rec.stop();   // the next click listens in the new language
      lastHtml = ''; draw();
    };
    // every key stays in the box: claude.ai's own shortcuts would otherwise move the focus to its prompt
    input.onkeypress = input.onkeyup = (e) => { e.stopPropagation(); draftSel = [input.selectionStart, input.selectionEnd]; };
    input.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
      e.preventDefault(); save();
    };
    store.onmousedown = (e) => e.preventDefault(); // the cursor, and a phone's keyboard, stay as they are
    store.onclick = () => { if (input.value.trim()) save(); else input.focus(); };
    // written down for later: it goes to no session
    const save = async () => {
      if (rec) { rec.onresult = null; rec.stop(); }
      const t = input.value.trim(); if (!t) return;
      my.going.push(t); my.draft = ''; input.value = ''; fit(); keep(my); // the box is free for the next one; the text is let go of only when it is saved
      const r = await call(`/s/${my.sid}/notes`, 'POST', { text: t, by: 'person' }); my.going.splice(my.going.indexOf(t), 1);
      if (r.error) { my.draft = [t, my.draft].filter(Boolean).join('\n'); err = T('Not sent. Notes server: {0}', r.error); }
      keep(my); if (my !== bag) return;
      if (!r.error) return refresh();
      fill(); draw();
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

  // follows the mouse until its button is up. A veil over the page keeps the moves coming when it passes over a frame (an artifact, say).
  function track(cursor, move, done) {
    const veil = document.createElement('div'); veil.className = 'veil'; veil.style.cursor = cursor; drop.append(veil); busy = true;
    const end = (kept, m) => { busy = false; drop.innerHTML = ''; for (const [t, f] of on) removeEventListener(t, f, true); done(kept, m); };
    const on = [['mousemove', (m) => (m.buttons & 1 ? move(m) : end(true, m))], ['mouseup', (m) => { if (!m.button) end(true, m); }],
      ['keydown', (k) => { if (k.key === 'Escape') { k.preventDefault(); k.stopImmediatePropagation(); end(false); } }]];
    for (const [t, f] of on) addEventListener(t, f, true);
  }

  // Hold a note and slide it: to the right it is sent (the sessions to choose from open), to the left it is closed (with the undo).
  // Up or down it takes another place in the list. Let go before it lights up, or press Escape, and it springs back. A double click edits the text; one click does nothing, so the
  // two are never mistaken for each other.
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const play = (el, frames, duration, easing = 'ease-out') => { const a = el.animate(frames, { duration: calm.matches ? 1 : duration, easing, fill: 'forwards' }); return a.finished.then(() => a, () => a); };
  function slide(li, n, shutNote, send) {
    li.ondragstart = (e) => { if (!e.target.closest?.(".say,[contenteditable]")) e.preventDefault(); }; // text that is selected would be carried off by the browser instead
    li.onmousedown = (e) => {
      if (e.button || editing || e.target.closest('button,textarea,[contenteditable],.say,.nid')) return; // an answer is there to be read and copied
      const from = { x: e.clientX, y: e.clientY }; busy = true; // no redraw may take the note from under the hand
      document.getSelection()?.removeAllRanges();
      const off = () => { busy = false; removeEventListener('mousemove', wait, true); removeEventListener('mouseup', off, true); };
      const wait = (m) => { const x = Math.abs(m.clientX - from.x), y = Math.abs(m.clientY - from.y); if (!(m.buttons & 1)) return off(); if (y > 6 && y > x) { off(); move1(m); } else if (x > 5) { off(); lift(m); } };
      addEventListener('mousemove', wait, true); addEventListener('mouseup', off, true);
    };
    const move1 = (first) => {
      const ul = li.parentNode, all = [...ul.querySelectorAll('li')]; if (all.length < 2) return;
      closeTos();
      const me = all.indexOf(li), H = li.offsetHeight + 6, mid = all.map((el) => el.offsetTop + el.offsetHeight / 2), y0 = first.clientY, s0 = ul.scrollTop; let to = me, last = first;
      li.classList.add('slid'); ul.classList.add('sorting');
      const move = (m) => {
        m.preventDefault(); last = m; const top = all[0].offsetTop - li.offsetTop, end = all.at(-1).offsetTop + all.at(-1).offsetHeight - li.offsetTop - li.offsetHeight;
        const dy = Math.max(top - 8, Math.min(end + 8, m.clientY - y0 + ul.scrollTop - s0)), c = mid[me] + dy;
        li.style.transform = `translateY(${dy}px) scale(1.02)`; to = me;
        // half over another one is enough to take its place
        all.forEach((el, i) => { if (el === li) return; const up = i > me && c + li.offsetHeight / 2 > mid[i], down = i < me && c - li.offsetHeight / 2 < mid[i]; if (up) to = Math.max(to, i); if (down) to = Math.min(to, i); el.style.transform = up ? `translateY(${-H}px)` : down ? `translateY(${H}px)` : ''; });
      };
      move(first);
      const roll = setInterval(() => { const r = ul.getBoundingClientRect(), d = last.clientY < r.top + 24 ? -9 : last.clientY > r.bottom - 24 ? 9 : 0, was = ul.scrollTop; if (d) { ul.scrollTop += d; if (ul.scrollTop !== was) move(last); } }, 16);
      track('grabbing', move, async (kept) => {
        clearInterval(roll); busy = true; if (!kept) { to = me; all.forEach((el) => { if (el !== li) el.style.transform = ''; }); }
        const rest = to > me ? all[to].offsetTop + all[to].offsetHeight - li.offsetHeight - li.offsetTop : all[to].offsetTop - li.offsetTop;
        await play(li, [{ transform: li.style.transform }, { transform: `translateY(${rest}px)` }], 180, 'cubic-bezier(.2,1.3,.4,1)');
        busy = false; const ids = all.map((el) => el.dataset.id); ids.splice(to, 0, ...ids.splice(me, 1));
        lastHtml = ''; if (to === me) return draw();
        ids.forEach((id, i) => { const x = notes.find((y) => y.id === id); if (x) x.pos = i; }); draw(); tell(`/s/${sid}/notes`, 'PUT', { order: ids });
      });
    };
    const lift = (first) => {
      closeTos();
      const W = li.offsetWidth, H = li.offsetHeight, far = Math.min(96, W * .3), x0 = first.clientX, under = document.createElement('div'); let dx = 0;
      for (const [k, v] of [['left', li.offsetLeft], ['top', li.offsetTop], ['width', W], ['height', H]]) under.style[k] = v + 'px';
      li.parentNode.prepend(under); li.classList.add('slid');
      const move = (m) => {
        m.preventDefault(); const d = m.clientX - x0, a = Math.abs(d), side = d > 0 ? 'send' : 'shut';
        dx = Math.sign(d) * (a < far ? a : Math.min(far + (a - far) * .4, W * .6)); // past the point it gets heavier
        li.style.transform = `translateX(${dx}px) rotate(${(dx / W * 1.6).toFixed(2)}deg)`; under.style.setProperty('--p', Math.min(1, a / far).toFixed(3));
        if (!under.classList.contains(side)) under.innerHTML = `<span class="lb">${d > 0 ? PLANE + T('Send') : CROSS + T(n.sent?.state === 'waiting' ? 'Cancel…' : 'Close')}</span>`;
        under.className = `under ${side}${a >= far ? ' armed' : ''}`;
      };
      move(first);
      track('grabbing', move, async (kept) => {
        const go = kept && Math.abs(dx) >= far, at = li.style.transform || 'none'; busy = true; // no redraw until it has come to rest
        if (go && dx < 0 && n.sent?.state !== 'waiting') {
          await play(li, [{ transform: at }, { transform: `translateX(${-W - 24}px) rotate(-2deg)` }], 190, 'cubic-bezier(.4,0,1,1)');
          li.style.boxSizing = 'border-box'; li.style.overflow = 'hidden'; // and the ones below move up
          const flat = { height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: li.nextElementSibling ? '-6px' : '0px' };
          await Promise.all([play(li, [{ height: H + 'px' }, flat], 190), play(under, [{ height: H + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], 190)]);
          busy = false; under.remove(); shutNote(); return;
        }
        li.style.transform = ''; play(under, [{ opacity: 1 }, { opacity: 0 }], 260);
        const a = await play(li, [{ transform: at }, { transform: 'none' }], 300, 'cubic-bezier(.2,1.5,.4,1)'); // a small spring
        a.cancel(); busy = false; under.remove(); li.classList.remove('slid'); if (go) (dx < 0 ? shutNote : send)();
      });
    };
  }

  // the panels the notes can be dropped in now, and the box they would take there
  const slots = () => ['left', 'right'].flatMap((side) => {
    const at = seat(side); if (!at) return [];
    const r = at.parent.getBoundingClientRect(), bottom = at.before ? at.before.getBoundingClientRect().top : r.bottom, h = Math.min(dockH, innerHeight * 0.6, bottom - r.top);
    return [{ side, r, box: { left: r.left + 6, top: bottom - h, width: r.width - 12, height: h - 6 } }];
  });
  const inside = (m, r) => m.clientX >= r.left && m.clientX <= r.left + r.width && m.clientY >= r.top && m.clientY <= r.top + r.height;

  // Drag the heading: out of a panel the notes float, over a panel its place lights up, and dropped there they are part of it.
  // Minimized they are dragged the same way: a panel opens them in its place, and anywhere else they stay small.
  // Escape puts them back. A drag that starts over a panel takes it only at that place, so floating notes can be moved about above it.
  function drag(handle) {
    handle.onmousedown = (e) => {
      if (e.button || (e.target.closest('button') && !e.target.closest('.fold,.pill'))) return;
      const from = { x: e.clientX, y: e.clientY }, wait = (m) => { if (!(m.buttons & 1)) return stop(); if (Math.hypot(m.clientX - from.x, m.clientY - from.y) > 5) { stop(); lift(m, { clientX: from.x, clientY: from.y }); } };
      const stop = () => { removeEventListener('mousemove', wait, true); removeEventListener('mouseup', stop, true); };
      addEventListener('mousemove', wait, true); addEventListener('mouseup', stop, true);
    };
    const lift = (e, down) => {
      const it = () => wrap.querySelector('.card,.pill'), small = it().matches('.pill');
      const before = { mode, pos, open }, r = it().getBoundingClientRect(), W = document.documentElement.clientWidth;
      const redraw = () => { typing = busy = false; editing = null; draftSel = null; lastHtml = ''; draw(); };
      closeTos();
      if (host.classList.contains('dock')) {
        const w = pos.w || 300, grip = Math.min(Math.max(e.clientX - r.left, 24), w - 80);
        mode = 'float'; open = true; pos = { ...pos, right: W - (e.clientX - grip + w), top: e.clientY - 18 }; down = e; redraw();
      }
      if (small) pos = { ...pos, right: W - r.right, top: r.top };
      const start = { ...pos }, home = new Set(slots().filter((s) => inside(e, s.r)).map((s) => s.side)); let over = null;
      const aim = (m) => {
        const all = slots(); over = null;
        for (const s of all) { if (!inside(m, s.r)) home.delete(s.side); else if (!home.has(s.side) || inside(m, s.box)) over = s.side; }
        return all;
      };
      const show = (m) => {
        const all = aim(m);
        drop.querySelectorAll('.slot').forEach((el) => { if (!all.some((s) => s.side === el.dataset.side)) el.remove(); });
        for (const s of all) {
          let el = drop.querySelector(`.slot[data-side=${s.side}]`); if (!el) { el = document.createElement('div'); el.dataset.side = s.side; drop.append(el); }
          el.className = 'slot' + (over === s.side ? ' in' : ''); for (const k in s.box) el.style[k] = s.box[k] + 'px';
        }
      };
      const move = (m) => {
        pos = { ...start, right: Math.min(Math.max(0, start.right - (m.clientX - down.clientX)), W - (it()?.offsetWidth || 300)), top: Math.min(Math.max(0, start.top + (m.clientY - down.clientY)), innerHeight - 40) };
        show(m); const card = it(); if (card) { place(card); card.classList.toggle('over', !!over); }
      };
      track('grabbing', move, (kept, m) => {
        if (m) aim(m); // a panel may have closed under a mouse that did not move
        if (!kept) ({ mode, pos, open } = before);
        else if (over) { open = true; peek = false; mode = over; pos = before.pos; }
        else if (!small) { open = true; peek = false; mode = 'float'; }
        chrome.storage.local.set({ mode, pos, open }); redraw();
        if (!kept || over) wrap.querySelector('.card')?.classList.add('pop');
      });
      move(e);
    };
  }

  // in a panel only the height is theirs to give: drag the line above the notes
  function dockSize(card, handle) {
    handle.onmousedown = (e) => {
      e.preventDefault(); e.stopPropagation();
      const sy = e.clientY, h0 = card.getBoundingClientRect().height, was = dockH;
      const move = (m) => { dockH = Math.round(Math.min(Math.max(140, h0 - (m.clientY - sy)), innerHeight * 0.6)); place(card); };
      track('ns-resize', move, (kept) => { if (!kept) { dockH = was; place(card); } chrome.storage.local.set({ dockH }); });
    };
  }

  // ---- the activity panel (Environment, Changes, Outputs) has a fixed width, and only the side panel, the one with tabs, can be
  // dragged wider. This gives it the same line to drag. The page sizes the panel and the room beside the chat from one variable of
  // its own, so that is all that is set here; one width for every session. Double click: the page's width again.
  let railW = 0;
  const railLook = document.createElement('style'), edge = document.createElement('div');
  edge.className = 'ccn-edge'; edge.tabIndex = 0;
  for (const [k, v] of Object.entries({ role: 'separator', 'aria-orientation': 'vertical' })) edge.setAttribute(k, v);
  const widest = () => Math.max(320, Math.round(innerWidth * 0.55));
  const railSize = (w) => { railW = w && Math.round(Math.min(Math.max(240, w), widest())); rail(); };
  function rail() {
    const at = [...document.querySelectorAll(page.activity)].find((el) => el.offsetWidth > 120);
    if (!at) return;
    if (edge.parentElement !== at) at.append(edge);
    const css = `.ccn-edge{position:absolute;z-index:3;left:-3px;top:0;bottom:0;width:9px;cursor:col-resize;touch-action:none;outline:none}
      .ccn-edge::after{content:"";position:absolute;left:2px;top:0;bottom:0;width:1px;background:var(--cds-fill-accent,#2c84db);opacity:0;transition:opacity .12s}
      .ccn-edge:hover::after,.ccn-edge[data-dragging]::after,.ccn-edge:focus-visible::after{opacity:1}.ccn-edge:focus-visible::after{width:3px}`
      + (railW ? `${page.activityWidth}:has(${page.activityDocked}){${page.activityWidthVar}:min(${railW}px,max(320px,55vw)) !important}` : '');
    if (railLook.textContent !== css) railLook.textContent = css;
    if (!railLook.isConnected) document.head.append(railLook);
    const now = String(at.offsetWidth); if (edge.getAttribute('aria-valuenow') !== now) { edge.setAttribute('aria-valuenow', now); edge.setAttribute('aria-valuemin', 240); edge.setAttribute('aria-valuemax', widest()); }
  }
  const keepRail = () => chrome.storage.local.set({ railW });
  edge.onmousedown = (e) => {
    if (e.button) return;
    e.preventDefault(); e.stopPropagation();
    if (e.detail === 2) { railSize(0); keepRail(); return; }
    const sx = e.clientX, w0 = edge.parentElement.offsetWidth, was = railW; edge.dataset.dragging = '';
    track('col-resize', (m) => { if (m.clientX !== sx || railW !== was) railSize(w0 - (m.clientX - sx)); }, (kept) => { delete edge.dataset.dragging; if (!kept) { railW = was; rail(); } keepRail(); });
  };
  edge.onkeydown = (e) => {
    const d = { ArrowLeft: 16, ArrowRight: -16 }[e.key]; if (!d) return;
    e.preventDefault(); e.stopPropagation(); railSize(edge.parentElement.offsetWidth + d); keepRail();
  };
  // changed in another tab
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.railW && !('dragging' in edge.dataset)) { railW = c.railW.newValue || 0; rail(); } });

  // drag any edge or corner; the card is anchored by its right side and its top
  function resize(card, handle, d) {
    handle.onmousedown = (e) => {
      e.preventDefault(); e.stopPropagation();
      const r = card.getBoundingClientRect(), sx = e.clientX, sy = e.clientY, start = { ...pos, w: r.width, h: r.height }, was = pos;
      const move = (m) => {
        const dx = m.clientX - sx, dy = m.clientY - sy, p = { ...start };
        if (d.includes('l')) p.w = start.w - dx;
        if (d.includes('r')) { p.w = start.w + dx; p.right = start.right - dx; }
        if (d.includes('b')) p.h = start.h + dy;
        if (d.includes('t')) { p.h = start.h - dy; p.top = start.top + dy; }
        p.w = Math.min(Math.max(220, p.w), innerWidth - (d.includes('l') ? start.right : 10)); p.h = Math.min(Math.max(90, p.h), innerHeight - 10);
        if (d.includes('r')) p.right = start.right + start.w - p.w;
        if (d.includes('t')) p.top = start.top + start.h - p.h;
        p.right = Math.max(0, p.right); p.top = Math.max(0, p.top);
        pos = p; place(card);
      };
      track(getComputedStyle(handle).cursor, move, (kept) => { if (!kept) { pos = was; if (!pos.w) { card.style.width = card.style.height = ''; card.classList.remove('sized'); } place(card); } chrome.storage.local.set({ pos }); });
    };
  }

  // A session opened because it has something for the person: the note that says so comes into view and lights up for a moment.
  let aim = null, here = null;
  const newsOf = () => ccn.groupOf(sid)?.sessions.find((s) => s.id === sid)?.status?.done?.note || 'any';
  function point(done) {
    const l = shown(), n = l.find((n) => n.sent?.to === sid && (n.sent.state === 'question' || late(n))) || l.find((n) => n.see && !n.sent && !sure(n) && (n.from || sid) === sid) || l.find((n) => n.id === done);
    const li = n && root.querySelector(`li[data-id="${n.id}"]`); if (!li || editing || busy) return;
    const ul = li.parentNode, top = li.offsetTop - 6; if (top < ul.scrollTop || li.offsetTop + li.offsetHeight > ul.scrollTop + ul.clientHeight) ul.scrollTop = top;
    here = { id: n.id, at: Date.now() }; glow();
  }
  function glow() {
    const gone = here ? Date.now() - here.at : 0, li = here && root.querySelector(`li[data-id="${here.id}"]`); if (gone > 2400) { here = null; return; }
    if (li && !li.classList.contains('here')) { li.style.animationDelay = -gone + 'ms'; li.classList.add('here'); li.onanimationend = () => { li.classList.remove('here'); li.style.animationDelay = ''; }; }
  }
  // a click on the session that is open already does the same; any other one changes the address, see follow()
  document.addEventListener('click', (e) => { if (sid && e.target.closest?.('a[href]')?.getAttribute('href') === '/code/' + sid && location.pathname.endsWith('/' + sid)) point(newsOf()); });

  async function refresh() {
    if (!sid) return;
    const of = sid, r = await call(`/s/${sid}/notes`); if (of !== sid) return;
    if (r.error) err = r.error === 'no-server' ? T('Set the notes server: click the extension icon.') : T('Notes server: {0}', r.error);
    else {
      err = ''; notes = r.data; const my = bag, gone = PARTS.flatMap((k) => [...my[k].keys()].filter((id) => !notes.some((n) => n.id === id.split(':')[0])).map((id) => my[k].delete(id))); // typed under a note that is no more
      if (gone.length) keep(my);
    }
    loaded = true;
    draw();
    if (aim && !r.error) { const id = aim; aim = null; point(id); }
  }

  // claude.ai is a single-page app: follow the URL
  function follow() {
    const m = location.pathname.match(/\/code\/(session_[A-Za-z0-9]+)/);
    const next = m ? m[1] : null;
    if (next === sid) return;
    closeNow(); sid = next; bag = bagOf(sid); aim = sid && newsOf(); here = unsaved = null; notes = []; err = ''; editing = null; draftSel = null; typing = false; loaded = false; asking = null; replying.clear(); plans.clear(); full.clear(); older.clear(); closeTos(); peek = false;
    clearInterval(timer);
    if (sid) { refresh(); timer = setInterval(() => { if (!document.hidden) refresh(); }, POLL_MS); } else draw();
  }
  ccn.onGroups(() => { edge.setAttribute('aria-label', T('Resize activity panel')); draw(); });
  ccn.onBroken(() => draw());
  // ---- how to tell that the notes still find their places (see page.js)
  const sideList = () => { const s = document.querySelector(page.sidebar); return s && s.offsetWidth > 200 ? s : null; };
  ccn.expect('left', 'the notes in the session list', () => (sideList() ? !!seat('left') : null), { near: sideList });
  ccn.expect('right', 'the notes in the panel on the right', () => {
    if (seat('right')) return true;
    const t = document.querySelector(page.transcript)?.getBoundingClientRect(); // the chat stops well before the edge: a panel is open there
    return t?.width && t.right < document.documentElement.clientWidth - 200 ? false : null;
  }, { near: () => document.querySelector(page.transcript)?.closest('main,body') });
  ccn.expect('activity-width', 'dragging the activity panel wider', () => {
    const at = [...document.querySelectorAll(page.activity)].find((el) => el.offsetWidth > 120 && el.matches(page.activityDocked)); if (!at || busy) return null;
    return !!at.closest(page.activityWidth) && edge.isConnected && (!railW || Math.abs(at.offsetWidth - Math.min(railW, widest())) < 4);
  }, { near: () => document.querySelector(page.activity)?.parentElement });
  ccn.expect('colours', 'the colours of the notes', () => { const c = document.querySelector(page.tokens); return !!c && !!getComputedStyle(c).getPropertyValue('--cds-text-primary').trim(); });
  follow(); setInterval(follow, 1000);
  // the page builds, closes and rebuilds its panels: the notes go back to their place in it, and take its colours when its theme changes
  setInterval(() => { if (!sid || document.hidden) return; theme(); if (!busy) rail(); const before = shape, parent = host.parentElement; if (mount().changed || host.parentElement !== parent || before !== shape) { lastHtml = ''; draw(); } }, 300);
})();
