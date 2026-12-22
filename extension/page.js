// Everything the extension leans on in claude.ai's page, in one place: when the site changes, this is the file to mend.
// Names the page gives its own parts (data-*, roles) come before class names, which change more often.
ccn.page = {
  // the session list
  sidebar: '.dframe-sidebar',
  sidebarFoot: '.dframe-sidebar .df-bottom-tray',               // the notes dock above it
  sessionLink: 'a[href*="/code/session_"]',
  row: '[data-row-key],.df-drag-shiftable',                     // a session's row, or a section's heading
  pinned: '[data-pinned-list]',
  foldsSection: '[data-group-toggle]',                          // the button of a heading that folds its section
  // what a row says of its session
  status: '[data-session-status]',
  words: 'a .sr-only',                                          // the same, and its computer, for screen readers
  symbol: '[data-row-decoration]',
  // a row's menu
  menuOpen: '[aria-haspopup=menu][aria-expanded=true]',
  rowMenuOpen: ':is([data-menu-open=true],[aria-haspopup=menu][aria-expanded=true])',
  menuPin: '[data-testid=session-menu-pin]',
  menuMove: '[data-testid=session-menu-move]',
  // the panels on the right
  sidePanel: '[data-perf-region=side_pane]',
  activity: '[data-epitaxy-rail-column]',
  activityBody: '[data-epitaxy-rail-column] aside',
  activityDocked: '[data-session-rail-flat=docked]',
  activityWidth: '[class*="--session-rail-w:"]',                // where the page sets the variable below
  activityWidthVar: '--session-rail-w',
  transcript: '[data-testid=epitaxy-virtual-transcript]',       // only looked at, to tell that a panel is open beside it
  // the page's colours and fonts
  tokens: '.cds-root',
};

// ---- is it all still there? Each part of the extension says how to tell that it works on the page as it is now: true, false, or
// null when it cannot be told (a closed panel is not a broken one). Only what stays false for about a minute of looking at the page
// counts: then the notes say so in a line, and the server keeps what was found, to mend it from (GET /page).
(() => {
  const checks = [], listeners = new Set();
  let hushed = {}, every = 2000, looks = 0;
  const version = chrome.runtime.getManifest().version;
  const isBad = (c) => c.fails >= c.need;
  ccn.expect = (key, what, test, { need = 30, near = () => null } = {}) => checks.push({ key, what, test, need, near, fails: 0, ok: false });
  // what the person has not closed already; closed is closed until the extension is updated
  ccn.broken = () => checks.filter((c) => isBad(c) && hushed[c.key] !== version).map((c) => c.what);
  ccn.hush = () => { for (const c of checks) if (isBad(c)) hushed[c.key] = version; chrome.storage.local.set({ hushed }); listeners.forEach((fn) => fn()); };
  ccn.onBroken = (fn) => listeners.add(fn);

  // the shape of a part of the page: tags, classes and names of attributes, never a text, an address or a value
  const shape = (el, deep = 7) => {
    const out = []; let left = 160;
    const walk = (e, d) => { if (d > deep || left-- < 0) return; out.push(' '.repeat(d) + e.localName + [...e.classList].slice(0, 5).map((c) => '.' + c.slice(0, 40)).join('') + [...e.attributes].filter((a) => /^(data-|role$)/.test(a.name)).map((a) => `[${a.name}]`).join('')); [...e.children].slice(0, 8).forEach((c) => walk(c, d + 1)); };
    if (el) walk(el, 0); return out.join('\n').slice(0, 6000);
  };
  const report = () => ccn.call('/page', 'POST', { version, ok: checks.filter((c) => c.ok && !isBad(c)).map((c) => c.key), bad: checks.filter(isBad).map((c) => ({ key: c.key, what: c.what, shape: shape(c.near()) })) });

  function look() {
    if (document.hidden || !ccn.current()) return;
    let changed = false;
    for (const c of checks) {
      let r; try { r = c.test(); } catch { r = false; }
      const was = isBad(c);
      if (r === true) { c.fails = 0; c.ok = true; } else if (r === false) c.fails++;
      if (isBad(c) !== was) changed = true;
    }
    if (changed) listeners.forEach((fn) => fn());
    if (changed || ++looks === 30) report(); // and once per page, so that the server knows when each part was last seen working
  }
  chrome.storage.local.get(['hushed', 'lookEvery'], (v) => { hushed = v.hushed || {}; every = v.lookEvery || every; setInterval(look, every); }); // lookEvery: the tests are in a hurry
})();
