// claude.ai changes its page: each part that stops working is noticed, said in the notes and kept by the server; what is only
// closed, folded or loading is not taken for broken.
require('./harness.cjs')(async ({ ctx, ok, raw, SID }) => {
  const A = 'session_e2eA', B = 'session_e2eB';
  await raw('/groups/new', 'PUT', { master: SID, sessions: [{ id: SID, name: 'Shop' }, { id: A, name: 'Backend' }] });
  await (ctx.serviceWorkers()[0]).evaluate(() => chrome.storage.local.set({ lookEvery: 20 })); // 30 looks: 0.6 s, not a minute
  const page = await ctx.newPage(), off = page.locator('#claude-code-notes .off'), card = page.locator('#claude-code-notes .card');
  // opens the page, breaks it (again after each redraw of the list) and looks
  const open = async (broken) => {
    await page.goto('https://claude.ai/code/' + SID); await card.waitFor();
    await page.evaluate(([x, code]) => { sessions = x; const draw = render, spoil = new Function(code); render = () => { draw(); spoil(); }; render(); }, [[{ id: SID, name: 'Shop' }, { id: A, name: 'Backend' }, { id: B, name: 'Other' }], broken || '']);
    await page.waitForTimeout(1700);
    return (await off.count()) ? (await off.innerText()).trim() : '';
  };
  const parts = async () => (await raw('/page')).json();
  ok(await open() === '', 'a page that works: nothing is said');
  const good = await parts();
  ok(['groups', 'group-button', 'symbols', 'left', 'right', 'activity-width', 'colours'].every((k) => good[k]?.ok && !good[k].bad), 'and the server knows when each part was last seen working');

  ok(await open(`document.querySelector('.rail').hidden = true`) === '', 'a closed panel is not a broken one');
  ok(await open(`list.querySelectorAll('[data-row-key^="code:"]').forEach((r) => r.remove()); list.querySelector('h2 button').setAttribute('data-group-toggle', ''); list.querySelector('h2 button').setAttribute('aria-expanded', 'false')`) === '', 'nor is a folded section');
  ok(/session groups/.test(await open(`document.querySelectorAll('.dframe-sidebar a').forEach((a) => a.setAttribute('href', '/s/1'))`)), 'the addresses of the sessions changed: noticed');
  ok(/session groups/.test(await open(`document.getElementById('list').style.display = 'block'`)), 'the list is laid out another way: noticed');
  ok(/symbols/.test(await open(`document.querySelectorAll('.dframe-sidebar .sr-only').forEach((e) => e.remove())`)), 'the words behind the symbols are gone: noticed');
  await open(`document.querySelector('.rail').removeAttribute('data-epitaxy-rail-column')`);
  const pill = page.locator('#claude-code-notes .pill'), dot = await pill.locator('.dot').isVisible(); if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/dot.png' }); await pill.click();
  ok(dot && /panel on the right/.test(await off.innerText()), 'an open panel it does not know: a dot on the small notes, and the line once open');
  ok(/activity panel wider/.test(await open(`document.querySelector('.cds-root').className = 'cds-root'`)), 'the width of the panel is set another way: noticed');
  ok(/colours/.test(await open(`document.querySelector('.cds-root').className = 'x'`)), 'the colours are gone: noticed');
  const left = await open(`document.querySelector('.df-bottom-tray')?.removeAttribute('class')`);
  ok(/These may not work: the notes in the session list\.$/.test(left), 'only what is broken is named');
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/broken.png' });
  const bad = (await parts()).left;
  ok(bad.ok && bad.bad.since && /dframe-sidebar/.test(bad.bad.shape) && !/Shop|Backend|session_e2e/.test(bad.bad.shape), 'the server has the shape of the page there, and no text of it');
  await off.locator('.hush').click();
  ok(await off.count() === 0 && await open(`document.querySelector('.df-bottom-tray')?.removeAttribute('class')`) === '', 'closed, the line stays closed');
  await open(); ok(!(await parts()).left.bad, 'working again, it is no longer listed as broken');

  // the menu of a thread is open only for a moment
  await open(); const menu = async () => { const b = await page.locator(`[data-row-key="code:${A}"]`).boundingBox(); await page.mouse.move(b.x + b.width - 14, b.y + 16); await page.locator(`[data-row-key="code:${A}"] [aria-label^=More]`).click(); await page.waitForTimeout(300); };
  await menu(); ok(!(await off.count()), 'its menu open: nothing is said'); await page.locator('.pop').click();
  await page.evaluate(() => new MutationObserver(() => document.querySelectorAll('.pop [data-testid]').forEach((e) => e.removeAttribute('data-testid'))).observe(document.body, { childList: true }));
  await menu(); await off.waitFor({ timeout: 6000 });
  ok(/short menu of a thread/.test(await off.innerText()), 'its options have other names: noticed');
});
