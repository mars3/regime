const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
(async () => {
  const br = await chromium.launch(); const errs = [];
  const cx = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true }); const p = await cx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await fake.install(p, 'aaaa', 'aida');
  await p.goto(process.env.APP_URL); await wait(p, 400);
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await wait(p, 1200);
  await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); render(); } go('#/'); }); await wait(p);
  await p.fill('#nb-title', 'Проверка'); await p.click('.newboard button[type=submit]'); await wait(p, 800);
  const sync = () => p.evaluate(async () => { while (team.busy) await new Promise((r) => setTimeout(r, 50)); await teamSync(); while (team.busy || team.again) await new Promise((r) => setTimeout(r, 100)); });
  await sync();
  const n0 = await p.evaluate(() => ctx.b.cards.length);
  const calls0 = fake.db.calls.length;
  // 1. open new card, close with X untouched
  await p.evaluate(() => newCard()); await wait(p, 400);
  ok(await p.locator('.sheet:not(.out) #cf-title').count() === 1, 'sheet opens for new card');
  ok(await p.locator('.sheet:not(.out) #cf-save').count() === 1, 'save button shown');
  ok(await p.evaluate(() => ctx.b.cards.length) === n0, 'draft not on board while open');
  await p.click('.sheet:not(.out) [aria-label="Закрыть карточку"]'); await wait(p, 600);
  await sync();
  ok(await p.evaluate(() => ctx.b.cards.length) === n0 && await p.evaluate(() => !draft), 'untouched card discarded on close');
  ok(!fake.db.calls.slice(calls0).some((c) => c[0] === 'patch' || c[0] === 'post'), 'nothing synced for untouched card');
  // 2. Escape and scrim
  await p.evaluate(() => newCard()); await wait(p, 400); await p.keyboard.press('Escape'); await wait(p, 500);
  ok(await p.evaluate(() => ctx.b.cards.length) === n0, 'escape discards');
  await p.evaluate(() => newCard()); await wait(p, 400); const bid = await p.evaluate(() => ctx.b.id); await p.evaluate(() => go('#/')); await wait(p, 500);
  ok(await p.evaluate((bid) => boardById(bid).cards.length, bid) === n0 && await p.evaluate(() => !draft), 'leaving board discards');
  await p.evaluate((bid) => go('#/b/' + bid), bid); await wait(p, 500);
  // 3. type title -> saved
  await p.evaluate(() => newCard()); await wait(p, 400);
  await p.keyboard.type('Купить бумагу'); await wait(p, 300);
  ok(await p.evaluate(() => ctx.b.cards.some((c) => c.title === 'Купить бумагу')), 'typing title saves card');
  await p.click('.sheet:not(.out) [aria-label="Закрыть карточку"]'); await wait(p, 500); await sync();
  ok(await p.evaluate(() => ctx.b.cards.length) === n0 + 1, 'edited card stays after close');
  // 4. change only due date
  await p.evaluate(() => newCard()); await wait(p, 400);
  await p.fill('.sheet:not(.out) #cf-due', '2026-12-20'); await wait(p, 300);
  await p.keyboard.press('Escape'); await wait(p, 500);
  ok(await p.evaluate(() => ctx.b.cards.some((c) => c.due === '2026-12-20' && c.title === 'Новая карточка')), 'date-only edit saves');
  // 5. save button on untouched draft
  await p.evaluate(() => newCard()); await wait(p, 400);
  await p.click('.sheet:not(.out) #cf-save'); await wait(p, 600);
  ok(await p.evaluate(() => ctx.b.cards.length) === n0 + 3, 'save button keeps untouched card');
  ok(await p.locator('.sheet:not(.out)').count() === 0, 'save closes sheet');
  ok(/сохранена/.test(await p.locator('.toast').last().innerText().catch(() => '')), 'toast shown');
  // 6. save button on existing card
  const id = await p.evaluate(() => ctx.b.cards[0].id);
  await p.evaluate((id) => openCard(id), id); await wait(p, 400);
  await p.click('.sheet:not(.out) #cf-save'); await wait(p, 600);
  ok(await p.evaluate(() => ctx.b.cards.length) === n0 + 3, 'save on existing card adds nothing');
  // 7. remove-card on draft
  await p.evaluate(() => newCard()); await wait(p, 400);
  await p.click('.sheet:not(.out) [data-act=remove-card]'); await wait(p, 500);
  ok(await p.evaluate(() => ctx.b.cards.length) === n0 + 3 && await p.locator('.confirm, dialog[open]').count() === 0, 'remove on draft just closes');
  // 8. check list on draft
  await p.evaluate(() => newCard()); await wait(p, 400);
  await p.fill('.sheet:not(.out) #cf-check', 'пункт'); await p.press('.sheet:not(.out) #cf-check', 'Enter'); await wait(p, 400);
  ok(await p.evaluate(() => ctx.b.cards.some((c) => c.checks.length === 1)), 'checklist edit saves draft');
  await sync();
  ok(fake.db.calls.some((c) => c[0] === 'patch' || c[0] === 'post'), 'edited cards sync');
  await p.screenshot({ path: 'draft.png' });
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await br.close(); console.log(fails ? `${fails} FAIL` : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
