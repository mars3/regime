const { chromium, devices } = require('playwright');
const URL = require('url').pathToFileURL((process.env.APP_HTML || require('path').join(__dirname, '..', 'index.html'))).href;
const D = require('path').join(__dirname, 'shots') + '/'; require('fs').mkdirSync(D, { recursive: true });
(async () => {
  const browser = await chromium.launch();
  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } });
  await ctx.addInitScript(() => localStorage.setItem('regime-guest', '1'));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push('pageerror ' + e.message));
  page.on('console', m => m.type() === 'error' && errs.push('console ' + m.text()));
  page.on('dialog', d => d.accept()); page.on('framenavigated', ()=>{});
  await page.goto(URL);
  await page.screenshot({ path: D + 'home.png' });
  await page.fill('#home-q', 'вентфасад');
  console.log('hits', await page.locator('.results li').count());
  await page.fill('#home-q', '');
  await page.click('a.tile >> nth=0');
  await page.waitForSelector('.kanban');
  await page.screenshot({ path: D + 'kanban.png' });
  // drag first card of col 1 to col 3
  const card = page.locator('.col >> nth=0').locator('.card').first();
  const id = await card.getAttribute('data-id');
  const tgt = page.locator('.col >> nth=2').locator('.col-body');
  const a = await card.boundingBox(), b = await tgt.boundingBox();
  await page.mouse.move(a.x + 20, a.y + 20); await page.mouse.down();
  await page.mouse.move(a.x + 60, a.y + 40, { steps: 5 });
  await page.mouse.move(b.x + 40, b.y + b.height - 10, { steps: 10 });
  await page.mouse.up();
  const col = await page.evaluate(id => JSON.parse(localStorage.getItem('regime-v1') || 'null'), id);
  await page.waitForTimeout(300);
  const st = await page.evaluate((id) => { const s = JSON.parse(localStorage.getItem('regime-v1')).state; const c = s.boards[0].cards.find(c => c.id === id); return c.columnId; }, id);
  console.log('dragged', id, '->', st, 'url', page.url());
  // open card
  await page.locator('.card').first().click();
  await page.waitForSelector('.sheet'); await page.waitForTimeout(500);
  await page.screenshot({ path: D + 'sheet.png' });
  await page.fill('#cf-check', 'Тестовый пункт'); await page.press('#cf-check', 'Enter');
  console.log('checks focus', await page.evaluate(() => document.activeElement.id));
  await page.fill('#cf-note', 'Проверка'); await page.click('form[data-form=add-note] button');
  await page.press('#cf-title','End'); await page.type('#cf-title', ' X');
  await page.selectOption('#cf-prio', 'critical');
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  console.log('sheet closed', await page.locator('.sheet').count() === 0);
  for (const v of ['list', 'calendar', 'gantt', 'canvas', 'stars']) {
    await page.click(`[data-act=view][data-id=${v}]`);
    await page.waitForTimeout(150);
    await page.screenshot({ path: D + v + '.png' });
  }
  await page.click('[data-act=view][data-id=stars]');
  await page.locator('.node').first().click();
  // AI ask
  await page.click('[data-act=open-side][data-id=ask]'); await page.waitForTimeout(200);
  await page.click('[data-act=ask] >> nth=0');
  await page.waitForTimeout(200);
  console.log('ai err', await page.locator('.err').textContent(), 'found', await page.locator('.src li').count());
  await page.click('[data-act=f-guest]');
  console.log('guest add btn', await page.locator('.actions [data-act=new-card]').count());
  await page.click('[data-act=f-guest]');
  await page.click('[data-act=view][data-id=kanban]');
  await page.click('.actions [data-act=new-card]');
  console.log('new card title focus', await page.evaluate(() => document.activeElement.id));
  await page.keyboard.press('Escape');
  // column rename
  await page.locator('.col-title').first().click();
  await page.fill('#col-rename', 'Бриф 2'); await page.press('#col-rename', 'Enter');
  console.log('col title', await page.locator('.col-title').first().textContent());
  // canvas drag
  await page.click('[data-act=view][data-id=canvas]');
  const cc = page.locator('.plane .card').first(); const cb = await cc.boundingBox();
  await page.mouse.move(cb.x + 30, cb.y + 20); await page.mouse.down(); await page.mouse.move(cb.x + 130, cb.y + 120, { steps: 8 }); await page.mouse.up();
  const cb2 = await page.locator('.plane .card').first().boundingBox();
  console.log('canvas moved', Math.round(cb2.x - cb.x), Math.round(cb2.y - cb.y));
  await page.goto(URL + '#/b/nope');
  await page.screenshot({ path: D + 'missing.png' });

  // mobile
  const m = await browser.newContext({ ...devices['iPhone 13'] });
  await m.addInitScript(() => localStorage.setItem('regime-guest', '1')); const mp = await m.newPage();
  mp.on('pageerror', e => errs.push('m pageerror ' + e.message));
  await mp.goto(URL);
  await mp.screenshot({ path: D + 'm-home.png' });
  await mp.goto(URL + '#/b/b-stage?v=kanban');
  await mp.waitForTimeout(300);
  await mp.screenshot({ path: D + 'm-kanban.png' });
  await mp.goto(URL + '#/b/b-stage?v=kanban&c=k-ar');
  await mp.waitForTimeout(400);
  await mp.screenshot({ path: D + 'm-sheet.png' });
  await mp.goto(URL + '#/b/b-stage?v=calendar');
  await mp.waitForTimeout(300);
  await mp.screenshot({ path: D + 'm-cal.png' });
  // dark
  const dk = await browser.newContext({ viewport: { width: 1360, height: 900 }, colorScheme: 'dark' });
  await dk.addInitScript(() => localStorage.setItem('regime-guest', '1')); const dp = await dk.newPage(); await dp.goto(URL + '#/b/b-stage?v=kanban&c=k-kr'); await dp.waitForTimeout(400);
  await dp.screenshot({ path: D + 'dark.png' });
  console.log('ERRORS', errs);
  await browser.close();
})();
