// Notes on a session's page: Claude adds one -> it shows -> the person edits it, adds one, closes one -> each is an event for Claude.
require('./harness.cjs')(async ({ ctx, ok, as, SID }) => {
  const api = as(SID);
  const note = await api('/notes', 'POST', { text: 'in 2 days: decide on the VIP alerts', by: 'claude' });
  const page = await ctx.newPage();
  await page.goto('https://claude.ai/code/' + SID);
  const card = page.locator('#claude-code-notes .card');
  await card.waitFor({ timeout: 10000 });
  ok(await card.getByText('in 2 days: decide on the VIP alerts').isVisible(), 'a note Claude added shows on the session page');

  await card.locator('.txt').first().click();
  await page.keyboard.press('End'); await page.keyboard.type(' (or later)'); await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  ok((await api('/notes'))[0]?.text === 'in 2 days: decide on the VIP alerts (or later)', 'the person edits it in place');

  await card.locator('.add textarea').fill('ask about the banner'); await card.locator('.add textarea').press('Enter');
  await page.waitForTimeout(800);
  ok((await api('/notes')).some((n) => n.text === 'ask about the banner' && n.by === 'person'), 'the person adds a note');

  // ---- where the notes live
  const at = () => page.evaluate(() => { const p = document.querySelector('#claude-code-notes').parentElement; return p.closest('.dframe-sidebar') ? 'list' : p.closest('.pane') ? 'side' : p.closest('.rail') ? 'panel' : 'page'; });
  const put = async (name) => { await card.locator('.where').click(); await page.locator('#claude-code-notes-menu').getByText(name).click(); await page.waitForTimeout(400); };
  const box = (q) => page.locator(q).boundingBox();
  ok(await at() === 'panel', 'the notes start in the panel on the right');
  // the activity panel can be dragged wider, like the side panel
  const wide = async () => Math.round((await box('.rail')).width), chat = async () => Math.round((await box('main')).width), line = async () => { const b = await box('.ccn-edge'); return [b.x + 3, 300]; };
  const w0 = await wide(), c0 = await chat();
  const pull = async (dx) => { const [x, y] = await line(); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y, { steps: 5 }); };
  await pull(-120); await page.mouse.up();
  ok(await wide() === w0 + 120 && await chat() === c0 - 120, 'the line beside the activity panel drags it wider, and the chat gives the room');
  await pull(-60); await page.keyboard.press('Escape'); await page.mouse.up();
  ok(await wide() === w0 + 120, 'Escape puts the width back');
  await pull(900); await page.mouse.up(); ok(await wide() === 240, 'it stops at a width that can still be read');
  await page.locator('.ccn-edge').focus(); await page.keyboard.press('ArrowLeft'); ok(await wide() === 256, 'the arrow keys move it');
  await page.goto('https://claude.ai/code/session_e2eOther'); await page.waitForTimeout(700); const other = await wide(); await page.goto('https://claude.ai/code/' + SID); await card.waitFor(); await page.waitForTimeout(400);
  ok(other === 256 && await wide() === 256, 'the same width in every session');
  await page.mouse.dblclick(...(await line())); await page.waitForTimeout(100);
  ok(await wide() === w0, 'a double click gives the page its own width back');
  await page.evaluate(() => { document.querySelector('.pane').hidden = false; document.querySelector('.rail').hidden = true; }); await page.waitForTimeout(500);
  ok(await at() === 'side' && (await box('.pane .body')).y + (await box('.pane .body')).height <= (await box('#claude-code-notes')).y + 1 && Math.abs((await box('#claude-code-notes')).y + (await box('#claude-code-notes')).height - (await box('.pane')).height) < 2, 'the side panel open instead, they are at the bottom of that one, over nothing');
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/side.png' });
  await page.evaluate(() => { document.querySelector('.pane').hidden = true; document.querySelector('.rail').hidden = false; }); await page.waitForTimeout(500);
  await put('Left panel');
  ok(await at() === 'list' && (await box('#claude-code-notes')).y + (await box('#claude-code-notes')).height <= (await box('.df-bottom-tray')).y + 1, 'they go to the session list, above its foot');
  ok((await box('.dframe-nav-scroll')).height + (await box('.dframe-nav-scroll')).y <= (await box('#claude-code-notes')).y + 1, 'and cover none of it');
  const long = await api('/notes', 'POST', { text: Array.from({ length: 14 }, (_, i) => 'line ' + (i + 1)).join('\n'), by: 'claude' }), li = card.locator(`li[data-id="${long.id}"]`);
  await li.getByText('Show more').waitFor();
  const h0 = (await li.boundingBox()).height; await li.getByText('Show more').click();
  ok((await li.boundingBox()).height > h0 * 1.6 && await li.getByText('Show less').isVisible(), 'a long note is cut short, and opens whole');
  await card.locator('.add textarea').fill('half a thought');
  await card.locator('.fold').click();
  ok((await box('#claude-code-notes')).height < 50, 'folds to its heading'); await card.locator('.fold').click();
  ok(await card.locator('.add textarea').inputValue() === 'half a thought', 'and keeps what was being typed');
  await put('Right panel');
  ok(await at() === 'panel', 'and back to the right');
  // minimized, they are dragged too
  const slotIn = page.locator('#claude-code-notes-menu .slot.in'), small = page.locator('#claude-code-notes .pill');
  const take = async (x, y) => { const b = await small.boundingBox(); await page.mouse.move(b.x + 10, b.y + 10); await page.mouse.down(); await page.mouse.move(x, y, { steps: 8 }); };
  await put('Floating'); await card.locator('.min').click(); await small.waitFor();
  await take(500, 400); await page.waitForTimeout(100); await page.mouse.up(); await page.waitForTimeout(300);
  const p0 = await small.boundingBox();
  ok(await small.isVisible() && !(await card.count()) && Math.abs(p0.x + 10 - 500) < 3 && Math.abs(p0.y + 10 - 400) < 3, 'minimized they can be dragged, and stay small where they are dropped');
  await take(140, 300); ok(await slotIn.count() === 1 && await small.count() === 1, 'over the session list their place there lights up');
  await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(200);
  ok(Math.abs((await small.boundingBox()).x - p0.x) < 2 && await at() === 'page', 'Escape puts the small one back');
  await take(140, 300); await page.mouse.up(); await page.waitForTimeout(300);
  ok(await at() === 'list' && await card.locator('.add textarea').isVisible(), 'dropped on a side they open there');
  await put('Floating'); await card.locator('.min').click(); await take(500, 400); await page.mouse.move(...[(await box('.rail')).x + 150, 300], { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
  ok(await at() === 'panel' && await card.locator('.add textarea').isVisible(), 'and on the other side too');
  await put('Floating'); await card.locator('.min').click(); await small.click();
  ok(await card.isVisible() && await at() === 'page', 'a click still opens them where they are');
  await put('Right panel'); await card.locator('.fold').click();
  { const b = await card.locator('.head').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + 14); await page.mouse.down(); await page.mouse.move(140, 300, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300); }
  ok(await at() === 'list' && await card.locator('.add textarea').isVisible(), 'folded in one panel and dragged to the other, they open there');
  await put('Right panel');
  await page.evaluate(() => { document.querySelector('.rail').hidden = true; });
  const pill = page.locator('#claude-code-notes .pill'); await pill.waitFor();
  ok(await at() === 'page', 'that panel closed, a small pill stays');
  await take(600, 500); await page.mouse.up(); await page.evaluate(() => { document.querySelector('.rail').hidden = false; }); await page.waitForTimeout(500);
  ok(await at() === 'panel', 'moved out of the way, it still goes back to its panel when that opens');
  await page.evaluate(() => { document.querySelector('.rail').hidden = true; }); await pill.waitFor(); await pill.click();
  ok(await card.isVisible() && await card.locator('.add textarea').inputValue() === 'half a thought', 'and opens the notes over the page');
  await page.evaluate(() => { document.querySelector('.rail').hidden = false; }); await page.waitForTimeout(500);
  ok(await at() === 'panel', 'the panel back, so are the notes');
  await page.evaluate(() => { const r = document.querySelector('.rail'); r.innerHTML = '<aside aria-label="Activity panel"><div>Environment, rebuilt</div></aside>'; }); await page.waitForTimeout(500);
  ok(await at() === 'panel' && await card.isVisible(), 'they survive the page rebuilding the panel');
  await put('Floating');
  ok(await at() === 'page', 'and they float');

  // ---- dragged by the heading
  const slot = page.locator('#claude-code-notes-menu .slot.in'), mid = async (q) => { const b = await box(q); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const grab = async () => { const b = await card.locator('.head').boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + 18); await page.mouse.down(); };
  await grab(); await page.mouse.move(...(await mid('.dframe-nav-scroll')), { steps: 8 });
  ok(await slot.count() === 1 && await at() === 'page', 'dragged over the session list, their place there lights up');
  await page.mouse.up(); await page.waitForTimeout(300);
  ok(await at() === 'list' && !(await page.locator('#claude-code-notes-menu .slot').count()), 'dropped, they are in it');
  await grab(); await page.mouse.move(560, 300, { steps: 8 });
  ok(await at() === 'page' && !(await slot.count()), 'dragged out, they float under the mouse');
  await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(300);
  ok(await at() === 'list', 'Escape puts them back');
  await grab(); await page.mouse.move(...(await mid('.rail')), { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
  ok(await at() === 'panel' && await card.locator('.add textarea').inputValue() === 'half a thought', 'from one side to the other, still with what was being typed');
  await card.locator('.fold').click();
  ok((await box('#claude-code-notes')).height < 50, 'a plain click on the title still folds them'); await card.locator('.fold').click();
  await grab(); await page.mouse.move(560, 200, { steps: 8 }); await page.mouse.up(); await page.waitForTimeout(300);
  const f = await card.boundingBox();
  ok(await at() === 'page' && f.x < 560 && f.x + f.width > 560 && Math.abs(f.y + 18 - 200) < 8, 'dropped on the page, they stay floating there');
  // what a tester broke
  const t1 = card.locator(`li[data-id="${note.id}"] .txt`); await t1.click(); await page.keyboard.type(' ok');
  await grab(); await page.mouse.move(560, 420, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(500);
  ok(Math.abs((await card.boundingBox()).y + 18 - 420) < 8 && (await api('/notes')).some((n) => n.text.endsWith(' ok')), 'dragged while a note is being edited: it moves, and the edit is saved');
  await page.setViewportSize({ width: 700, height: 380 }); await page.waitForTimeout(200);
  const s = await card.locator('.head').boundingBox();
  ok(s.x >= 0 && s.x + s.width <= 700 && s.y >= 0 && s.y + s.height <= 385, 'a smaller window keeps their heading in it');
  await page.setViewportSize({ width: 1100, height: 700 });
  await put('Right panel'); await page.evaluate(() => { document.querySelector('.rail').hidden = true; }); await pill.click();
  await grab(); await page.mouse.move(520, 260, { steps: 6 });
  await page.mouse.down({ button: 'right' }); await page.mouse.up({ button: 'right' }); await page.mouse.move(540, 280, { steps: 3 }); await page.mouse.up();
  await page.evaluate(() => { document.querySelector('.rail').hidden = false; }); await page.waitForTimeout(500);
  ok(await at() === 'page' && Math.abs((await card.boundingBox()).y + 18 - 280) < 8, 'opened from the pill and dragged away they stay there, and another button does not drop them');
  await grab(); await page.mouse.move(...(await mid('.rail')), { steps: 6 }); await page.evaluate(() => { document.querySelector('.rail').hidden = true; }); await page.mouse.up(); await page.waitForTimeout(400);
  ok(await card.isVisible() && await at() === 'page', 'a panel that closed under the mouse does not swallow them');
  await page.evaluate(() => { document.querySelector('.rail').hidden = false; });
  const e0 = await card.boundingBox();
  await page.mouse.move(e0.x + 2, e0.y + e0.height / 2); await page.mouse.down(); await page.mouse.move(1, e0.y + e0.height / 2, { steps: 5 }); await page.keyboard.press('Escape'); await page.mouse.up(); await page.waitForTimeout(200);
  ok(Math.abs((await card.boundingBox()).width - e0.width) < 2, 'Escape gives back the size too');
  await grab(); await page.mouse.move(560, 60, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
  await card.locator('.add textarea').fill(''); await api('/notes/' + long.id + '?by=claude', 'DELETE'); await page.evaluate(() => document.activeElement?.blur());
  await li.waitFor({ state: 'detached' });

  // resize from the left edge and the bottom-right corner
  const b0 = await card.boundingBox();
  await page.mouse.move(b0.x + 2, b0.y + b0.height / 2); await page.mouse.down(); await page.mouse.move(b0.x - 98, b0.y + b0.height / 2, { steps: 5 }); await page.mouse.up();
  const b1 = await card.boundingBox();
  await page.mouse.move(b1.x + b1.width - 5, b1.y + b1.height - 5); await page.mouse.down(); await page.mouse.move(b1.x + b1.width + 10, b1.y + b1.height + 115, { steps: 5 }); await page.mouse.up();
  const b2 = await card.boundingBox();
  ok(Math.round(b1.width - b0.width) === 100 && Math.round(b1.x + b1.width) === Math.round(b0.x + b0.width), 'resizes from the left edge (right side stays)');
  ok(Math.round(b2.width - b1.width) === 15 && Math.round(b2.height - b1.height) === 120 && Math.round(b2.x) === Math.round(b1.x), 'resizes from a corner (left side stays)');
  await page.waitForTimeout(4500); // a refresh redraws the card: the size stays
  const b3 = await card.boundingBox();
  ok(Math.round(b3.width) === Math.round(b2.width) && Math.round(b3.height) === Math.round(b2.height), 'keeps its size across a refresh');

  const row = card.locator(`li[data-id="${note.id}"]`);
  const onServer = async () => (await api('/notes')).some((n) => n.id === note.id);
  await row.locator('.x').click();
  ok(await row.getByText('Close?').isVisible(), 'closing asks first');
  await row.locator('.no').click();
  ok(await row.locator('.x').isVisible() && await onServer(), 'No keeps the note');
  await row.locator('.x').click(); await row.locator('.yes').click();
  ok(!(await row.count()) && await card.locator('.undo').isVisible() && await onServer(), 'Yes hides it with an Undo, the server still has it');
  await card.locator('.undo button').click();
  ok(await row.isVisible() && await onServer(), 'Undo brings it back');
  await row.locator('.x').click(); await row.locator('.yes').click();
  await page.waitForTimeout(7000);
  ok(!(await onServer()) && !(await card.locator('.undo').count()), 'the person closes a note (after the undo time)');

  const ev = (await api('/events?after=0')).events.map((e) => e.kind).join(',');
  ok(ev === 'edited,added,edited,closed', 'Claude is told: ' + ev);
  await card.locator('.add textarea').fill('one more'); await page.keyboard.press('Enter'); await page.keyboard.type('and about the logo'); await page.keyboard.press('Enter'); await page.keyboard.type('and the colours'); await page.waitForTimeout(800);
  ok((await api('/notes')).some((n) => n.text === 'and about the logo') && await card.locator('.add textarea').inputValue() === 'and the colours', 'and the next ones right after, without clicking the box again');
  await card.locator('.add textarea').fill(''); await page.keyboard.press('Tab');
  { const n = (await api('/notes')).find((n) => n.text === 'and about the logo'); await api(`/notes/${n.id}`, 'DELETE'); await page.waitForTimeout(600); }
  await page.goto('https://claude.ai/new');
  await page.waitForTimeout(1500);
  ok(!(await page.locator('#claude-code-notes').count()), 'no card outside a session page');
});
