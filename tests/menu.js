// Меню по иконке приложения: открывается вертикальным списком, переключает вид, закрывается Esc и тапом мимо.
const { chromium, devices } = require('playwright');
const path = require('path');
const URL = 'file://' + (process.env.APP_HTML || path.join(__dirname, '..', 'index.html'));
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ok = (cond, msg) => console.log(cond ? 'ok  ' : 'FAIL', msg);
  for (const [n, o] of [['iphone', devices['iPhone 13']], ['desktop', { viewport: { width: 1300, height: 900 } }]]) {
    const c = await b.newContext(o); await c.addInitScript(() => localStorage.setItem('regime-guest', '1'));
    const p = await c.newPage(); p.on('pageerror', (e) => errs.push(n + ' ' + e.message));
    await p.goto(URL + '#/b/b-stage?v=kanban'); await p.waitForTimeout(300);
    ok(await p.locator('.menu:not(.out)').count() === 0, n + ' menu closed at start');
    await p.click('.brand'); await p.waitForTimeout(200);
    ok(await p.locator('.menu .mi').count() === 10, n + ' menu has 10 items');
    const xs = await p.$$eval('.menu .mi', (els) => els.map((e) => Math.round(e.getBoundingClientRect().left)));
    ok(new Set(xs).size === 1, n + ' items stacked vertically');
    await p.click('.menu [data-act=view][data-id=gantt]'); await p.waitForTimeout(200);
    ok(await p.locator('.gantt, .g-bar').count() > 0, n + ' gantt chosen');
    ok(await p.locator('.menu:not(.out)').count() === 0, n + ' menu closes after choice');
    await p.click('.brand'); await p.keyboard.press('Escape'); await p.waitForTimeout(150);
    ok(await p.locator('.menu:not(.out)').count() === 0, n + ' Esc closes');
    await p.click('.brand'); await p.waitForTimeout(150);
    const vw = p.viewportSize(); await p.mouse.click(vw.width - 8, vw.height - 40); await p.waitForTimeout(150);
    ok(await p.locator('.menu:not(.out)').count() === 0, n + ' outside tap closes');
    if (n === 'iphone') {
      await p.click('.view-now'); await p.waitForTimeout(150);
      ok(await p.locator('.menu:not(.out)').count() === 1, n + ' view button opens menu');
      await p.click('.menu [data-act=menu-home]'); await p.waitForTimeout(200);
      ok(await p.locator('a.tile').count() > 0, n + ' «Все доски» goes home');
    }
  }
  console.log('ERRORS', JSON.stringify(errs)); await b.close();
})();
