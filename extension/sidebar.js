// Groups of sessions in claude.ai/code's own session list: the master with its threads under it, like a tree.
//
// The list belongs to the page's React app, so nothing in it is ever moved, rewritten or removed. Rows get data-ccn-*
// attributes, a stylesheet draws the tree from them, and the CSS `order` of the rows (the list is a flex column) brings a
// group together. When the master is in another section (pinned, or moved to one), its threads are drawn under it there,
// with CSS anchor positioning: for the page they are still where they were. Small buttons are added: one beside the list's own heading button, one on each master (fold/unfold).
// A part of a group is one step further in, under a heading with its name. The heading is a button in the row of the part's first
// session, which gets room for it on top; folded, that row is only the heading.
// If claude.ai changes its page and the rows are not recognised, nothing is tagged and the list looks as it always did.
(() => {
  const { page } = ccn, { T } = ccnWords, LINK = page.sessionLink;
  const sidOf = (a) => a.getAttribute('href').match(/\/code\/(session_[A-Za-z0-9]+)/)?.[1];
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (d) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 16 16'); s.setAttribute('width', 16); s.setAttribute('height', 16); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', 1.3); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); return s; };
  const TREE = 'M2.5 3.5h5M4.5 3.5v9M4.5 8h3M4.5 12.5h3M10 8h3.5M10 12.5h3.5';
  const box = (check) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'><path fill-rule='evenodd' fill='#000' d='${check
    ? 'M4 1h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3Zm7.9 4.3a.8.8 0 0 0-1.2-1L7 9 5.2 7.3a.8.8 0 0 0-1.1 1.1l2.4 2.4a.8.8 0 0 0 1.1 0Z'
    : 'M4 1h8a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H4a3 3 0 0 1-3-3V4a3 3 0 0 1 3-3Zm0 1.3A1.7 1.7 0 0 0 2.3 4v8A1.7 1.7 0 0 0 4 13.7h8a1.7 1.7 0 0 0 1.7-1.7V4A1.7 1.7 0 0 0 12 2.3Z'}'/></svg>`)}") center/contain no-repeat`;

  // the row whose menu is open is a thread (one pinned by itself keeps its menu whole, to be able to unpin it)
  const THREAD_MENU = `[data-ccn-role=thread]:not(${page.pinned} *) ${page.rowMenuOpen}`;
  const ALONE = `${page.menuPin},${page.menuMove}`;
  // every colour comes from the row's own text colour, so light, dark and any later theme just work
  const TALL = 16; // the room of the line under a name
  const HEAD = 28; // the room of the heading of a part
  const LOOK = `
    [data-ccn-role=master] a > :first-child{margin-inline-start:18px !important}
    [data-ccn-role=thread] a > :first-child{margin-inline-start:24px !important}
    /* a fork hangs from the name of its session. claude.ai may set such a row in by itself: --ccn-in (its words) and --ccn-by (the whole link) take that back */
    [data-ccn-role=thread][data-ccn-fork] a > :first-child{margin-inline-start:calc(44px - var(--ccn-in,0px)) !important}
    /* in a part: one step further in, and its forks one more */
    [data-ccn-role=thread][data-ccn-part] a > :first-child{margin-inline-start:44px !important}
    [data-ccn-role=thread][data-ccn-part][data-ccn-fork] a > :first-child{margin-inline-start:calc(66px - var(--ccn-in,0px)) !important}
    [data-ccn-hidden],[data-ccn-shut] > :not(.ccn-part){display:none !important}
    [data-ccn-box]{position:relative}
    [data-ccn-through]{position:static !important}
    /* a thread follows its master, so pinning or moving it alone would do nothing: its menu leaves those two out */
    :root:has(${THREAD_MENU}) [role=menu] :is(${ALONE}),
    :root:has(${THREAD_MENU}) [role=menu] [role=group]:has(> ${page.menuMove}:only-child),
    :root:has(${THREAD_MENU}) [role=menu] [role=separator]:has(+ [role=group] > ${page.menuMove}:only-child){display:none !important}
    [data-ccn-role=thread]::before{content:"";position:absolute;z-index:1;pointer-events:none;left:15px;top:calc(var(--ccn-top,0px) - 2px);height:18px;width:9px;box-sizing:border-box;
      border:solid currentColor;border-width:0 0 1px 1px;border-bottom-left-radius:6px;opacity:.28}
    [data-ccn-role=thread]:is([data-ccn-fork],[data-ccn-part])::before{left:37px}[data-ccn-role=thread][data-ccn-part][data-ccn-fork]::before{left:59px}[data-ccn-shut]::before{display:none}
    /* the lines that go on past a row: the master's, its part's, and the one it hangs from itself, which starts at its name */
    [data-ccn-role=thread]:is([data-ccn-fork],[data-ccn-part])::after{content:"";position:absolute;z-index:1;pointer-events:none;left:15px;top:-2px;bottom:1px;width:45px;opacity:.28;--l:linear-gradient(currentColor,currentColor);
      background:var(--l) 0 100%/var(--ccn-trunk,1px) calc(100% - var(--ccn-bend,0px)) no-repeat,var(--l) 22px 0/var(--ccn-rest,0px) 100% no-repeat,var(--l) var(--ccn-own,22px) 100%/var(--ccn-next,0px) calc(100% - 12px - var(--ccn-top,0px)) no-repeat}
    :is([data-ccn-fork],[data-ccn-part])[data-ccn-last]{--ccn-trunk:0px}:is([data-ccn-fork],[data-ccn-part])[data-ccn-more]{--ccn-next:1px}[data-ccn-part][data-ccn-rest]{--ccn-rest:1px}[data-ccn-part][data-ccn-fork]{--ccn-own:44px}[data-ccn-head]{--ccn-bend:11px}
    [data-ccn-role=thread]:not([data-ccn-last],[data-ccn-fork],[data-ccn-part])::after{content:"";position:absolute;z-index:1;pointer-events:none;left:15px;top:14px;bottom:1px;width:1px;background:currentColor;opacity:.28}
    /* what the session is doing, under its name: drawn from an attribute, inside the row's own link, so it opens the session too */
    a[data-ccn-line]{position:relative}
    a[data-ccn-line]::after{content:attr(data-ccn-line);position:absolute;left:28px;right:10px;bottom:5px;font-size:11px;line-height:14px;font-weight:400;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;opacity:.55;pointer-events:none}
    [data-ccn-role=thread] a[data-ccn-line]::after{left:34px}[data-ccn-role=thread][data-ccn-fork] a[data-ccn-line]::after{left:calc(54px - var(--ccn-by,0px))}
    [data-ccn-role=thread][data-ccn-part] a[data-ccn-line]::after{left:54px}[data-ccn-role=thread][data-ccn-part][data-ccn-fork] a[data-ccn-line]::after{left:calc(76px - var(--ccn-by,0px))}
    a[data-ccn-mood=done]::after,.ccn-part i[data-mood=done]{opacity:.95}
    a[data-ccn-mood=done] > :first-child{font-weight:600}
    a[data-ccn-mood=see]::after,.ccn-part i[data-mood=see]{opacity:1;color:color-mix(in srgb,#9b7bf0 70%,currentColor)}
    a[data-ccn-mood=needs]::after,.ccn-part i[data-mood=needs]{opacity:1;color:color-mix(in srgb,#d99a2b 78%,currentColor)}
    .ccn-group[data-first]{opacity:.75 !important;visibility:visible !important}
    .ccn-fold{all:unset;box-sizing:border-box;position:absolute;z-index:2;left:5px;top:6px;width:20px;height:20px;display:grid;place-items:center;border-radius:5px;cursor:pointer;opacity:.6;color:inherit}
    .ccn-fold:hover{opacity:1;background:color-mix(in srgb,currentColor 12%,transparent)}
    .ccn-fold:focus-visible{opacity:1;outline:2px solid currentColor;outline-offset:-2px}
    :is(.ccn-fold,.ccn-part) svg{width:12px;height:12px;transition:transform .14s ease}
    :is(.ccn-fold,.ccn-part)[aria-expanded=false] svg{transform:rotate(-90deg)}
    @media (prefers-reduced-motion:reduce){:is(.ccn-fold,.ccn-part) svg{transition:none}}
    .ccn-part{all:unset;box-sizing:border-box;position:absolute;z-index:2;left:27px;right:8px;top:0;height:${HEAD}px;padding:0 6px 0 27px;border-radius:6px;cursor:pointer;color:inherit;font-size:12px;line-height:${HEAD}px;text-align:start}
    .ccn-part[data-told]{height:auto}
    .ccn-part::before{content:"";position:absolute;pointer-events:none;left:-12px;top:-2px;height:17px;width:9px;box-sizing:border-box;border:solid currentColor;border-width:0 0 1px 1px;border-bottom-left-radius:6px;opacity:.28}
    .ccn-part svg{position:absolute;left:4px;top:8px;opacity:.6}.ccn-part:hover svg{opacity:1}
    .ccn-part :is(b,i){display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:inherit}
    .ccn-part b{font-weight:500;opacity:.7}.ccn-part:hover b{opacity:1}
    .ccn-part i{margin-top:-5px;font-size:11px;line-height:14px}.ccn-part i:empty{display:none}
    .ccn-part:focus-visible{outline:2px solid currentColor;outline-offset:-2px}

    [data-ccn-pick]{user-select:none}
    [data-ccn-pick] a{cursor:pointer !important}
    [data-ccn-pick] a > :first-child{margin-inline-start:26px !important}
    [data-ccn-pick] a ~ *,[data-ccn-pick] .ccn-fold{visibility:hidden !important}
    [data-ccn-pick]::before{content:"";position:absolute;z-index:1;pointer-events:none;left:11px;top:8px;width:16px;height:16px;background:currentColor;opacity:.45;mask:${box(false)}}
    [data-ccn-pick=on]::before,[data-ccn-pick=master]::before{opacity:1;mask:${box(true)}}
    [data-ccn-pick=on] a,[data-ccn-pick=master] a{padding-inline-end:92px !important}
    [data-ccn-pick=taken]{opacity:.4}[data-ccn-pick=taken] a{cursor:default !important}[data-ccn-pick=taken]::before{visibility:hidden}
    [data-ccn-pick=on]::after,[data-ccn-pick=master]::after{position:absolute;z-index:1;pointer-events:none;right:6px;top:6px;height:20px;padding:0 7px;border-radius:6px;font-size:11px;line-height:20px}
    [data-ccn-pick=master]::after{content:"Master";background:color-mix(in srgb,currentColor 16%,transparent)}
    [data-ccn-pick=on]::after{content:"Make master";opacity:0}
    [data-ccn-pick=on]:hover::after,[data-ccn-pick=on]:focus-within::after{opacity:.65}`;
  const look = document.createElement('style'), order = document.createElement('style');
  look.textContent = LOOK;

  let picking = null;   // { group: the one being edited or null, sids: [in the order picked], master }
  let folded = new Set(), known = new Map(), err = '';
  chrome.storage.local.get('folded', (v) => { folded = new Set(v.folded || []); apply(); });

  // ---- reading the page
  // a session's row: the list item around its link (the class first, else the widest box that holds only this session)
  const rowOf = (a) => {
    const known = a.closest(page.row); if (known) return known;
    let el = a; while (el.parentElement && !el.parentElement.matches(`aside,nav,[role=complementary],${page.sidebar},body`) && el.parentElement.querySelectorAll(LINK).length === 1) el = el.parentElement;
    return el;
  };
  // the box that lays the rows out: a wrapper with display:contents is not one
  const listOf = (row) => { let el = row.parentElement; while (el?.parentElement && getComputedStyle(el).display === 'contents') el = el.parentElement; return el; };
  const sidebar = () => document.querySelector(page.sidebar) || [...document.querySelectorAll('aside,[role=complementary]')].find((e) => e.querySelector(LINK));
  const titleOf = (a) => { const w = document.createTreeWalker(a, NodeFilter.SHOW_TEXT); while (w.nextNode()) { const t = w.currentNode.data.trim(); if (t) return t; } return ''; };
  const rows = () => {
    const side = sidebar(), out = new Map(); if (!side) return out;
    for (const a of side.querySelectorAll(LINK)) {
      const sid = sidOf(a), row = sid && rowOf(a);
      if (row && !out.has(sid)) out.set(sid, { sid, a, row, list: listOf(row) });
    }
    return out;
  };

  const set = (el, k, v) => { if (v == null) { if (el.hasAttribute(k)) el.removeAttribute(k); } else if (el.getAttribute(k) !== String(v)) el.setAttribute(k, v); };
  const TAGS = ['data-ccn-role', 'data-ccn-fork', 'data-ccn-more', 'data-ccn-last', 'data-ccn-hidden', 'data-ccn-pick', 'data-ccn-order', 'data-ccn-anchor', 'data-ccn-at', 'data-ccn-box', 'data-ccn-through', 'data-ccn-line', 'data-ccn-mood', 'data-ccn-tall', 'data-ccn-part', 'data-ccn-head', 'data-ccn-shut', 'data-ccn-rest'];

  // ---- the line under the name of each session of a group
  // Everything from the row down to its link is made taller by the same amount: the page gives some of them a height of their own.
  // Their own heights are measured while they have no line; nothing is drawn where the page does not make the room (fits).
  const own = new WeakMap();
  const chain = (r) => { const out = [r.a]; for (let el = r.a.parentElement; el; el = el.parentElement) { out.push(el); if (el === r.row) break; } return out; };
  let plain = null; // the page's own padding under a name
  let cramped = 0; // how often in a row the page did not make the room
  let lineCss = '';
  let unseen = false, again = false; // a row that comes into sight with this drawing could not be measured before it
  // what the sessions that are folded away have for the person
  const gist = (away) => {
    const of = (mood) => away.filter((x) => ccn.line(x)?.mood === mood), [s] = of('needs'), done = of('done'), [w] = of('see');
    return s ? { mood: 'needs', text: s.name + ': ' + ccn.line(s).text } : w ? { mood: 'see', text: w.name + ': ' + ccn.line(w).text }
      : done.length ? { mood: 'done', text: T('Done') + ' · ' + done.map((x) => x.name).join(', ') } : null;
  };
  function lines(g, shown, all, open, tag) {
    if (picking) return;
    const heights = new Set();
    for (const r of shown) {
      let l = ccn.line(g.sessions.find((s) => s.id === r.sid) || {});
      // a folded group still says what its threads have for the person
      if (!open && r.sid === g.master && l?.mood !== 'needs') {
        const theirs = gist(ccn.ordered(g).filter((x) => !shown.some((y) => y.sid === x.id)));
        if (!l || theirs?.mood === 'needs') l = theirs || l;
      }
      if (!l || cramped > 3) continue;
      const els = chain(r);
      for (const el of els) if (!el.hasAttribute('data-ccn-tall') && !el.hasAttribute('data-ccn-head') && el.offsetHeight) own.set(el, el.offsetHeight);
      if (!own.has(r.row) && r.row.hasAttribute('data-ccn-head')) own.set(r.row, low(all.get(g.master)));
      if (!els.every((el) => own.has(el))) { unseen = true; continue; } // not on the screen
      plain ??= parseFloat(getComputedStyle(r.a).paddingBottom) || 0;
      for (const el of els) { const h = own.get(el) + TALL; tag(el, 'data-ccn-tall', h); heights.add(h); }
      tag(r.a, 'data-ccn-line', l.text); tag(r.a, 'data-ccn-mood', l.mood);
      if (r.a.title !== l.text) r.a.title = l.text;
    }
    for (const h of heights) lineCss += `[data-ccn-tall="${h}"]{box-sizing:border-box !important;height:${h}px !important;max-height:none !important}`;
    if (heights.size) lineCss += `a[data-ccn-line]{padding-bottom:${plain + TALL}px !important}`;
  }

  const low = (top) => top.row.offsetHeight - (top.row.hasAttribute('data-ccn-tall') ? TALL : 0); // a row without a line; a master never has a heading

  // how much further in than a plain row the page itself draws this one: "words:link", in pixels
  const ins = new WeakMap();
  function setIn(top, r) {
    const left = (el) => el.getBoundingClientRect().left, by = (x) => left(x.a) - left(x.row);
    const words = (x) => { const c = x.a.firstElementChild; return c ? left(c) - left(x.row) - (parseFloat(getComputedStyle(c).marginInlineStart) || 0) : 0; };
    if (r.a.offsetWidth && top.a.offsetWidth) { const near = (n) => (Math.abs(n) < 60 ? Math.round(n) : 0); ins.set(r.row, `${near(words(r) - words(top))}:${near(by(r) - by(top))}`); }
    const v = ins.get(r.row) || '0:0', [a, b] = v.split(':');
    if (v !== '0:0') lineCss += `[data-ccn-fork="${v}"]{--ccn-in:${a}px;--ccn-by:${b}px}`;
    return v;
  }

  // ---- drawing: from the groups and the rows on the page to attributes. Running it again changes nothing.
  function apply() {
    if (!look.isConnected) document.head.append(look, order);
    const all = rows(), here = ccn.current(), want = new Map();
    const tag = (el, k, v) => { if (!want.has(el)) want.set(el, {}); want.get(el)[k] = v; };
    let n = 0, far = '', heads = ''; lineCss = ''; unseen = false;
    for (const g of ccn.groups) {
      const top = all.get(g.master);
      let under = top ? ccn.ordered(g).slice(1).map((s) => all.get(s.id)).filter(Boolean) : [];
      // the page lists some of them in another section: all of them are drawn under the master from there
      let away = under.some((r) => r.list !== top.list);
      if (away && !(FAR && top.row.offsetHeight)) { away = false; under = under.filter((r) => r.list === top.list); }
      if (!under.length || !/flex|grid/.test(getComputedStyle(top.list).display)) continue;
      // a group goes to the top of its section, except in Pinned, whose order is the person's own
      const first = !away || !top.list.matches(page.pinned);
      if (first) for (const el of top.list.children) { if (el.querySelector(LINK)) break; tag(el, 'data-ccn-order', 'head'); }
      const open = !folded.has(g.id) || !!picking;
      tag(top.row, 'data-ccn-role', 'master'); if (first) tag(top.row, 'data-ccn-order', n++);
      // the parts of the group, while it is open: each hangs from the first of its sessions the page has
      const inPart = (r) => (r && open && !picking && ccn.partOf(g, r.sid)) || null, headOf = (r) => { const p = inPart(r); return p && under.find((x) => inPart(x) === p) === r ? p : null; };
      const kept = (r) => { const p = inPart(r); return r.sid === here || (p ? !folded.has('part-' + p.id) : open); }; // the open session is never folded away
      const shut = (r) => !!headOf(r) && !kept(r); // its row is only the heading
      const shown = under.filter((r) => kept(r) || shut(r));
      const forkOf = (r) => { const f = g.sessions.find((s) => s.id === r?.sid)?.fork; return f && f.of !== g.master && all.has(f.of) ? f.of : null; }; // one of the master is a thread like the others
      const trunk = shown.findLastIndex((r) => (inPart(r) ? headOf(r) : !forkOf(r))); // the master's line ends there; what comes after hangs from that thread
      for (const r of under) {
        tag(r.row, 'data-ccn-role', 'thread'); if (!away) tag(r.row, 'data-ccn-order', n++);
        const i = shown.indexOf(r);
        const p = inPart(r), head = headOf(r);
        if (forkOf(r)) { tag(r.row, 'data-ccn-fork', setIn(top, r)); if (forkOf(shown[i + 1]) === forkOf(r)) tag(r.row, 'data-ccn-more', ''); }
        if (p) { tag(r.row, 'data-ccn-part', ''); if (!shut(r) && shown.some((x, j) => j > i && inPart(x) === p && !forkOf(x))) tag(r.row, forkOf(r) ? 'data-ccn-rest' : 'data-ccn-more', ''); }
        if (head) {
          const l = folded.has('part-' + p.id) ? gist(ccn.ordered(g).filter((s) => ccn.partOf(g, s.id) === p && s.id !== here)) : null, room = HEAD + (l ? TALL : 0);
          const high = shut(r) ? 0 : low(top) + (told(g, r) ? TALL : 0);
          tag(r.row, 'data-ccn-head', `${room}:${high}`); if (shut(r)) tag(r.row, 'data-ccn-shut', '');
          heads += `[data-ccn-role=thread][data-ccn-head="${room}:${high}"]{--ccn-top:${room}px;box-sizing:content-box !important;padding-top:${room}px !important;height:${high}px !important;max-height:none !important}`;
          part(r, g, p, l);
        }
        if (!shown.includes(r)) tag(r.row, 'data-ccn-hidden', '');
        else if (i >= trunk) tag(r.row, 'data-ccn-last', '');
      }
      lines(g, [top, ...shown.filter((r) => !shut(r))], all, open, tag);
      if (away) far += follows(g, top, shown, tag, (r) => { const p = headOf(r), h = p && want.get(r.row)['data-ccn-head'].split(':').map(Number); return h ? h[0] + h[1] : low(top) + (told(g, r) ? TALL : 0); });
      if (!picking) fold(top, g, open);
    }
    if (picking) for (const r of all.values()) {
      const g = ccn.groupOf(r.sid);
      tag(r.row, 'data-ccn-role', null); tag(r.row, 'data-ccn-last', null); tag(r.row, 'data-ccn-fork', null);
      tag(r.row, 'data-ccn-pick', g && g.id !== picking.group?.id ? 'taken' : picking.master === r.sid ? 'master' : picking.sids.includes(r.sid) ? 'on' : 'off');
    }
    for (const el of document.querySelectorAll(TAGS.map((t) => `[${t}]`).join())) if (!want.has(el)) want.set(el, {});
    for (const [el, w] of want) for (const t of TAGS) set(el, t, w[t]);
    for (const b of document.querySelectorAll('.ccn-fold')) if (b.parentElement?.getAttribute('data-ccn-role') !== 'master') b.remove();
    for (const b of document.querySelectorAll('.ccn-part')) if (!b.parentElement?.hasAttribute('data-ccn-head')) b.remove();
    const css = '[data-ccn-order=head]{order:-10000}' + Array.from({ length: n }, (_, i) => `[data-ccn-order="${i}"]{order:${i - 9000}}`).join('') + lineCss + heads + far;
    if (order.textContent !== css) order.textContent = css;
    if (unseen && !again) { again = true; try { apply(); } finally { again = false; } return; }
    // did it fit? The next row may not start before the line ends
    const lined = [...all.values()].filter((r) => r.a.hasAttribute('data-ccn-line') && r.a.offsetHeight);
    if (lined.length) cramped = lined.every((r) => r.row.offsetHeight >= own.get(r.row) + TALL - 1 && r.a.getBoundingClientRect().bottom <= r.row.getBoundingClientRect().bottom + 2) ? 0 : cramped + 1;
    if (lined.length && cramped) setTimeout(apply, 400); // the page may still be drawing: look again before giving up
    heading(all);
    names(all);
    bar();
  }

  // room is made below the master, and the threads are placed in it from wherever the page has them
  const FAR = CSS.supports('position-anchor', '--a');
  const told = (g, r) => !picking && cramped <= 3 && !!ccn.line(g.sessions.find((s) => s.id === r.sid) || {}); // it has a line under its name
  function follows(g, top, shown, tag, high) {
    let box = top.row.parentElement;
    while (box.parentElement && (getComputedStyle(box).display === 'contents' || !shown.every((r) => box.contains(r.row)))) box = box.parentElement;
    if (box.hasAttribute('data-ccn-box') || getComputedStyle(box).position === 'static') tag(box, 'data-ccn-box', '');
    const id = CSS.escape(g.id), gap = parseFloat(getComputedStyle(top.list).rowGap) || 0;
    // a row with a line is taller; the heights are worked out, because the lines of this drawing are not on the page yet
    const from = []; let room = 0; for (const r of shown) { from.push(room); room += high(r) + gap; }
    tag(top.row, 'data-ccn-anchor', g.id);
    let css = `[data-ccn-anchor="${id}"]{anchor-name:--ccn-${id};margin-bottom:${room}px !important}`;
    shown.forEach((r, i) => {
      for (let el = r.row.parentElement; el !== box; el = el.parentElement) tag(el, 'data-ccn-through', '');
      tag(r.row, 'data-ccn-at', `${g.id}:${i}`);
      css += `[data-ccn-at="${id}:${i}"]{position:absolute !important;position-anchor:--ccn-${id};top:calc(anchor(bottom) + ${from[i]}px);left:anchor(left);width:anchor-size(width)}`;
    });
    return css;
  }

  function folds(row, cls, id, open, n, name) {
    let b = row.querySelector(':scope > .' + cls);
    if (!b) {
      b = document.createElement('button'); b.type = 'button'; b.className = cls; b.append(svg('M4 6l4 4 4-4'));
      for (const t of ['pointerdown', 'mousedown', 'keydown']) b.addEventListener(t, (e) => e.stopPropagation());
      b.addEventListener('click', (e) => {
        e.stopPropagation(); e.preventDefault();
        const id = b.dataset.folds; if (folded.has(id)) folded.delete(id); else folded.add(id);
        apply(); chrome.storage.local.set({ folded: [...folded] });
      });
      row.append(b);
    }
    set(b, 'data-folds', id); set(b, 'aria-expanded', open);
    set(b, 'aria-label', n > 1 ? T(open ? 'Hide the {0} threads of {1}' : 'Show the {0} threads of {1}', n, name) : T(open ? 'Hide the 1 thread of {1}' : 'Show the 1 thread of {1}', 1, name));
    return b;
  }
  const fold = (top, g, open) => folds(top.row, 'ccn-fold', g.id, open, g.sessions.length - 1, titleOf(top.a));
  // the heading of a part, with what its folded sessions have for the person
  function part(r, g, p, l) {
    const b = folds(r.row, 'ccn-part', 'part-' + p.id, !folded.has('part-' + p.id), ccn.ordered(g).filter((s) => ccn.partOf(g, s.id) === p).length, p.name);
    if (!b.querySelector('b')) b.append(document.createElement('b'), document.createElement('i'));
    for (const [el, t] of [[b.querySelector('b'), p.name], [b.querySelector('i'), l?.text || '']]) if (el.textContent !== t) el.textContent = t;
    set(b, 'data-told', l ? '' : null); set(b.querySelector('i'), 'data-mood', l?.mood);
  }

  // our button beside the list heading's own one ("Group and sort"): a copy of that button with our icon in it, so it looks,
  // hovers and is sized like the page's own, now and after a redesign
  function heading(all) {
    // a heading that only folds its section (Pinned) has no such button
    const own = [...new Set([...all.values()].map((r) => r.list))].flatMap((list) => [...list.children]).filter((el) => !el.querySelector(LINK))
      .map((el) => [...el.querySelectorAll(`button:not(.ccn-group,${page.foldsSection})`)].at(-1)).find(Boolean);
    const old = document.querySelector('.ccn-group');
    if (!own) { old?.remove(); return; }
    let at = own; while (at.parentElement.children.length === 1) at = at.parentElement; // the button's own wrappers
    // the page shows its heading buttons on hover; ours stays in sight until there is a first group
    if (old && (old.nextElementSibling === at || old.nextElementSibling === own)) { set(old, 'data-first', ccn.groups.length ? null : ''); set(old, 'title', T('Group sessions')); set(old, 'aria-label', old.title); return; }
    old?.remove();
    const b = own.cloneNode(true);
    for (const el of [b, ...b.querySelectorAll('*')]) for (const a of [...el.attributes]) if (/^(id|title|aria-(?!hidden).*|data-(base-ui|state|open|popup|list-menu|row-action).*)$/.test(a.name)) el.removeAttribute(a.name);
    let icon = b; while (icon.lastElementChild) icon = icon.lastElementChild;
    icon.textContent = ''; icon.append(svg(TREE)); icon.style.display = 'inline-flex';
    b.classList.add('ccn-group'); b.type = 'button'; b.title = T('Group sessions'); b.setAttribute('aria-label', b.title);
    b.addEventListener('pointerdown', (e) => e.stopPropagation());
    b.addEventListener('click', (e) => { e.stopPropagation(); if (picking) stop(); else if (ccn.groups.length) menu(b); else start(null); });
    set(b, 'data-first', ccn.groups.length ? null : '');
    at.before(b);
  }

  // a session renamed on claude.ai is renamed in its group too
  function names(all) {
    for (const s of ccn.groups.flatMap((g) => g.sessions)) {
      const r = all.get(s.id), t = r && titleOf(r.a);
      if (t && t !== s.name && known.get(s.id) !== t) { known.set(s.id, t); ccn.call('/sessions/' + s.id, 'PATCH', { name: t }); }
    }
  }

  // ---- choosing the sessions of a group, in the list itself
  function start(group) { close(); err = ''; picking = group ? { group, sids: ccn.ordered(group).map((s) => s.id), master: group.master } : { group: null, sids: [], master: null }; apply(); }
  function stop() { picking = null; err = ''; apply(); }
  ccn.pick = () => { const g = ccn.groupOf(ccn.current()); start(g || null); };
  const pickable = (e) => {
    if (!picking) return null;
    const row = e.composedPath().find((el) => el instanceof Element && el.hasAttribute('data-ccn-pick'));
    return row || null;
  };
  // while choosing, a click on a row chooses it: the page's own handlers (open the session, drag it) do not run
  for (const t of ['pointerdown', 'mousedown', 'auxclick', 'dragstart', 'contextmenu']) addEventListener(t, (e) => { if (pickable(e)) { e.stopImmediatePropagation(); if (t !== 'pointerdown') e.preventDefault(); } }, true);
  addEventListener('click', (e) => {
    const row = pickable(e); if (!row) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const a = row.querySelector(LINK), sid = a && sidOf(a), state = row.getAttribute('data-ccn-pick');
    if (!sid || state === 'taken') return;
    if (state === 'on' && e.detail && e.clientX > row.getBoundingClientRect().right - 92) picking.master = sid;
    else if (picking.sids.includes(sid)) { picking.sids = picking.sids.filter((x) => x !== sid); if (picking.master === sid) picking.master = picking.sids[0] || null; }
    else { picking.sids.push(sid); picking.master ||= sid; }
    err = ''; apply();
  }, true);
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || (!picking && !pop.firstChild)) return;
    e.stopImmediatePropagation(); e.preventDefault(); if (pop.firstChild) close(); else stop();
  }, true);

  async function done() {
    const all = rows(), p = picking, name = (sid) => (all.get(sid) && titleOf(all.get(sid).a)) || p.group?.sessions.find((s) => s.id === sid)?.name || sid;
    const r = await ccn.call('/groups/' + (p.group?.id || 'new'), 'PUT', { master: p.master, sessions: p.sids.map((id) => ({ id, name: name(id) })) });
    if (r.error) { err = r.error === 'no-server' ? T('Set the notes server first: click the extension icon.') : T('Not saved. Notes server: {0}', r.error); apply(); return; }
    await ccn.refreshGroups(); stop();
  }

  // ---- our own small surfaces (the bar while choosing, the menu), in a shadow root, in the sidebar's colours
  const host = document.createElement('div'); host.id = 'claude-code-groups';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host{all:initial}
    .bar,.menu{position:fixed;z-index:2147483000;box-sizing:border-box;font:13px/1.4 var(--f,system-ui);color:var(--fg);background:color-mix(in srgb,var(--fg) 6%,var(--bg));
      border:1px solid color-mix(in srgb,var(--fg) 14%,transparent);border-radius:12px;box-shadow:0 8px 28px rgba(0,0,0,.22)}
    .bar{padding:10px 12px}.bar p{margin:0 0 9px}.bar .dim{opacity:.65}.bar .err{color:#e5484d}
    .bar b{font-weight:600;word-break:break-word}
    .btns{display:flex;gap:6px;justify-content:flex-end}
    button{all:unset;box-sizing:border-box;cursor:pointer;border-radius:8px}
    button:focus-visible{outline:2px solid var(--fg);outline-offset:1px}
    .btns button{padding:4px 11px}.btns button:hover{background:color-mix(in srgb,var(--fg) 10%,transparent)}
    .btns .go{background:var(--fg);color:var(--bg)}.btns .go:hover{background:color-mix(in srgb,var(--fg) 88%,var(--bg))}
    .btns .go[disabled]{opacity:.35;cursor:default}
    .menu{padding:5px;min-width:200px;max-width:280px}
    .menu button{display:block;width:100%;padding:6px 9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .menu button:hover,.menu button:focus-visible{background:color-mix(in srgb,var(--fg) 10%,transparent);outline:none}
    .menu .h{padding:6px 9px 2px;font-size:11.5px;opacity:.6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .menu hr{border:0;border-top:1px solid color-mix(in srgb,var(--fg) 12%,transparent);margin:5px 4px}
    .tip{position:fixed;z-index:2147483000;box-sizing:border-box;max-width:260px;padding:6px 10px;pointer-events:none;font:12.5px/1.45 var(--f,system-ui);color:var(--fg);background:color-mix(in srgb,var(--fg) 8%,var(--bg));
      border:1px solid color-mix(in srgb,var(--fg) 14%,transparent);border-radius:8px;box-shadow:0 4px 16px rgba(0,0,0,.2)}
    .tip b{font-weight:600}.tip div{overflow:hidden;text-overflow:ellipsis}.tip .dim{opacity:.7}
  </style><div class="b"></div><div class="m"></div><div class="t"></div>`;
  const strip = root.querySelector('.b'), pop = root.querySelector('.m'), hint = root.querySelector('.t');
  let stripHtml = '';
  // the page behind the sidebar can be transparent: take the first real background going up
  function paint(side) {
    if (!host.isConnected) document.documentElement.append(host);
    let el = side, bg = ''; while (el && (!bg || /^(transparent|rgba\(.*, 0\))$/.test(bg))) { bg = getComputedStyle(el).backgroundColor; el = el.parentElement; }
    const s = getComputedStyle(side); host.style.setProperty('--fg', s.color); host.style.setProperty('--bg', bg || '#fff'); host.style.setProperty('--f', s.fontFamily);
  }
  function bar() {
    const side = picking && sidebar();
    if (!side) { if (stripHtml) { strip.innerHTML = stripHtml = ''; } return; }
    paint(side);
    const all = rows(), n = picking.sids.length, m = all.get(picking.master);
    const name = m ? titleOf(m.a) : picking.group?.sessions.find((s) => s.id === picking.master)?.name;
    const html = `<div class="bar" role="dialog" aria-label="${T('Group sessions')}">
      ${err ? `<p class="err">${ccn.esc(err)}</p>` : n === 0 ? `<p>${T('Pick the sessions that go together.')} <span class="dim">${T('The first one is the master.')}</span></p>`
        : `<p><b>${ccn.esc(name || '')}</b> <span class="dim">${n === 1 ? T('is the master. Now pick its threads.') : T(n > 2 ? 'with {0} threads' : 'with {0} thread', n - 1)}</span></p>`}
      <div class="btns"><button class="no">${T('Cancel')}</button><button class="go" ${n < 2 ? 'disabled' : ''}>${T(picking.group ? 'Save' : 'Group')}</button></div></div>`;
    if (html !== stripHtml) {
      strip.innerHTML = stripHtml = html;
      strip.querySelector('.no').onclick = stop;
      strip.querySelector('.go').onclick = () => { if (picking?.sids.length >= 2) done(); };
    }
    const r = side.getBoundingClientRect(), b = strip.firstChild;
    b.style.left = r.left + 8 + 'px'; b.style.width = Math.max(200, r.width - 16) + 'px'; b.style.bottom = innerHeight - r.bottom + 52 + 'px';
  }
  const close = () => { pop.innerHTML = ''; };
  function menu(at) {
    if (pop.firstChild) return close();
    const side = sidebar(); if (!side) return; paint(side);
    pop.innerHTML = `<div class="menu" role="menu">${ccn.groups.map((g) => `<div class="h">${ccn.esc(ccn.nameOf(g.master))}</div>
      <button role="menuitem" data-edit="${ccn.esc(g.id)}">${T('Edit group')}</button>${g.sessions.some((s) => s.fork) ? '' : `<button role="menuitem" data-drop="${ccn.esc(g.id)}">${T('Ungroup')}</button>`}`).join('<hr>')}<hr><button role="menuitem" data-new="1">${T('New group')}</button></div>`;
    const r = at.getBoundingClientRect(), m = pop.firstChild; m.style.left = Math.max(8, Math.min(r.left, innerWidth - m.offsetWidth - 8)) + 'px'; m.style.top = r.bottom + 4 + 'px';
    m.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b) return;
      close();
      if (b.dataset.drop) { await ccn.call('/groups/' + b.dataset.drop, 'DELETE'); await ccn.refreshGroups(); }
      else start(b.dataset.edit ? ccn.groups.find((g) => g.id === b.dataset.edit) : null);
    };
    m.querySelector('button').focus();
  }
  addEventListener('pointerdown', (e) => { if (pop.firstChild && !e.composedPath().includes(host) && !e.target.closest?.('.ccn-group')) close(); }, true); // its own button closes it by itself
  addEventListener('resize', () => { close(); if (picking) bar(); });

  // ---- what the symbol at the end of a row means. On hover the page puts its "…" button over the symbol, so ours says it.
  // The words are the page's own (it has them in the row for screen readers); the ones we know get a line of explanation.
  const MEANS = { 'Running': 'Claude is working in it now.', 'Something went wrong': 'It stopped on an error. Open it to see which.', 'Connected': 'Nothing running. Its computer is on, ready for a message.', 'Offline': 'The computer it runs on is not connected.' };
  function status(row) {
    const say = (el) => (el?.textContent || '').trim();
    const main = say(row.querySelector(page.status)) || row.querySelector(`${page.symbol} [aria-label]`)?.getAttribute('aria-label') || '';
    const where = say([...row.querySelectorAll(page.words)].find((el) => !el.matches(page.status))).split(' · ').filter(Boolean);
    const pc = MEANS[where.at(-1)] ? where.pop() : '';
    return { word: main || pc, where: [...where, main && pc === 'Offline' ? pc : ''].filter(Boolean).join(' · ') };
  }
  let over = null, wait = 0;
  const unhint = () => { clearTimeout(wait); over = null; if (hint.firstChild) hint.innerHTML = ''; };
  function tell(row, on) {
    const side = sidebar(); if (!side || !row.isConnected) return;
    const st = status(row), all = rows(), b = on === 'fold' && row.querySelector(':scope > :is(.ccn-fold,.ccn-part)'), g = b && ccn.groups.find((x) => x.id === b.dataset.folds || x.parts?.some((p) => 'part-' + p.id === b.dataset.folds));
    const html = g ? `<div>${ccn.esc(b.getAttribute('aria-label'))}</div>` + (folded.has(b.dataset.folds) ? ccn.ordered(g).slice(1).filter((s) => b.dataset.folds === g.id || 'part-' + ccn.partOf(g, s.id)?.id === b.dataset.folds).map((s) => { const r = all.get(s.id), w = r && status(r.row).word; return `<div>${ccn.esc(r ? titleOf(r.a) : s.name)}${w ? ` <span class="dim">${ccn.esc(w)}</span>` : ''}</div>`; }).join('') : '')
      : on === 'fold' || !st.word ? '' : `<b>${ccn.esc(st.word)}</b>${MEANS[st.word] ? `<div>${T(MEANS[st.word])}</div>` : ''}${st.where ? `<div class="dim">${ccn.esc(st.where)}</div>` : ''}`;
    if (!html) return;
    paint(side); hint.innerHTML = `<div class="tip" role="tooltip">${html}</div>`;
    const r = row.getBoundingClientRect(), t = hint.firstChild, w = t.offsetWidth, h = t.offsetHeight, right = side.getBoundingClientRect().right + 6;
    const fits = right + w + 8 <= innerWidth; // beside the list, or under the row on a narrow screen
    t.style.left = (fits ? right : Math.max(8, r.right - w)) + 'px';
    t.style.top = Math.max(8, Math.min(innerHeight - h - 8, fits ? r.top + r.height / 2 - h / 2 : r.bottom + 4)) + 'px';
  }
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const row = !picking && !e.buttons && watched?.contains(e.target) && e.target.closest(page.row);
    const on = !row || !row.querySelector(LINK) ? '' : e.target.closest('.ccn-fold,.ccn-part') ? 'fold' : e.clientX > row.getBoundingClientRect().right - 36 ? 'end' : '';
    if (!on || row.querySelector(page.menuOpen)) { if (over) unhint(); return; }
    if (over?.row === row && over.on === on) return;
    const soon = !!hint.firstChild; unhint(); over = { row, on };
    wait = setTimeout(() => tell(row, on), soon ? 0 : 250);
  }, { capture: true, passive: true });
  for (const t of ['pointerdown', 'keydown', 'wheel', 'blur']) addEventListener(t, unhint, { capture: true, passive: true });
  document.documentElement.addEventListener('pointerleave', unhint);

  // ---- following the page: React redraws the list when it likes; tags go back before the browser paints
  let watched = null, path = '';
  // If the page and this file ever undo each other's work in a loop, this file lets go: the list stays the page's.
  let runs = 0, since = 0, off = false;
  const safe = () => {
    if (off) return;
    if (Date.now() - since > 1000) { since = Date.now(); runs = 0; }
    if (++runs > 300) { off = true; seen.disconnect(); picking = null; look.remove(); order.remove(); console.warn('claude-code-notes: session groups are off on this page, its list keeps changing'); return; }
    try { apply(); } catch (e) { console.debug('claude-code-notes: sidebar', e); }
  };
  const seen = new MutationObserver(safe);
  function follow() {
    const side = sidebar();
    if (side !== watched) { seen.disconnect(); watched = side; if (side) seen.observe(side, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] }); safe(); }
    if (location.pathname !== path) { path = location.pathname; safe(); }
  }

  // ---- how to tell that all this still works (see page.js)
  const wide = () => { const s = sidebar(); return s && s.offsetWidth > 200 ? s : null; };
  ccn.expect('groups', 'session groups', () => {
    const side = wide(); if (!side) return null;
    const all = rows();
    // not one session in the list, and no section folded: the list is not read right (the open session, at least, is in it)
    if (!all.size) return side.querySelector(`${page.foldsSection}[aria-expanded=false]`) || !side.querySelector('a[href]') ? null : false;
    if (picking) return null;
    let sure = null;
    for (const g of ccn.groups) {
      const top = all.get(g.master), first = ccn.ordered(g).slice(1).map((s) => all.get(s.id)).find((r) => r && !r.row.hasAttribute('data-ccn-hidden') && r.row.offsetHeight);
      if (!top?.row.offsetHeight || !first || (first.list !== top.list && !FAR)) continue;
      if (top.row.getAttribute('data-ccn-role') !== 'master' || Math.abs(first.row.getBoundingClientRect().top - top.row.getBoundingClientRect().bottom) > 10) return false;
      sure = true;
    }
    return sure;
  }, { near: sidebar });
  ccn.expect('lines', 'what each session is doing, under its name', () => (!wide() || !ccn.groups.some((g) => g.sessions.some((s) => ccn.line(s))) ? null : cramped === 0), { need: 5, near: () => document.querySelector(`${page.sidebar} [data-ccn-role=master]`) });
  ccn.expect('group-button', 'the button to group sessions', () => (!wide() || ![...rows().values()].some((r) => r.row.offsetHeight && !r.list.matches(page.pinned)) ? null : !!document.querySelector('.ccn-group')?.offsetWidth), { near: sidebar });
  ccn.expect('symbols', 'what the symbols of the sessions mean', () => {
    const with_ = wide() ? [...rows().values()].filter((r) => r.row.offsetHeight && r.row.querySelector(`${page.symbol} :is(svg,[role=img],[data-cds=Icon])`)) : [];
    return with_.length ? with_.some((r) => status(r.row).word) : null;
  }, { near: () => rows().values().next().value?.row });
  // open only for a moment: twice is enough
  ccn.expect('menu', 'the short menu of a thread', () => (document.querySelector(`:root ${THREAD_MENU}`) && document.querySelector('[role=menu] [role=menuitem]') ? !!document.querySelector(ALONE) : null), { need: 2, near: () => document.querySelector('[role=menu]') });

  ccn.onGroups(safe);
  follow(); setInterval(follow, 400);
})();
