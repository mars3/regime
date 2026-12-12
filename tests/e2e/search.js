const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
const ok = (c, m) => console.log((c ? 'ok  ' : 'FAIL') + ' ' + m);
(async () => {
  const br = await chromium.launch(); const p = await (await br.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await fake.install(p, 'aaaa', 'aida');
  await p.goto(process.env.APP_URL); await p.waitForTimeout(500);
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await p.waitForTimeout(1200);
  await p.evaluate(() => { if (S.space !== 'team') A.setSpace('team'); go('#/'); render(); });
  await p.fill('#nb-title', 'Нагрузка'); await p.click('.newboard button[type=submit]'); await p.waitForTimeout(500);
  const id = await p.evaluate(() => { const b = S.boards.find((x) => x.title === 'Нагрузка');
    for (let i = 0; i < 400; i++) { const c = A.makeCard(b, b.columns[i % b.columns.length].id); Object.assign(c, { title: (i % 50 === 7 ? 'Фасад ' : 'Задача ') + i, body: 'Описание '.repeat(30), checks: [{ id: 'k' + i, text: 'п', done: false }] }); b.cards.push(c); }
    save(); go('#/b/' + b.id); render(); return b.id; });
  await p.waitForTimeout(400);
  await p.evaluate(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push(Math.round(e.duration)); }).observe({ type: 'longtask' }); });
  await p.click('#f-q'); await p.keyboard.type('фасад', { delay: 60 }); await p.waitForTimeout(500);
  console.log('long tasks typing "фасад":', JSON.stringify(await p.evaluate(() => window.__lt)));
  const r = await p.evaluate(() => ({ vis: [...document.querySelectorAll('#view .card[data-id]')].filter((e) => !e.hidden).length, counts: [...document.querySelectorAll('#view .col .count')].map((e) => e.textContent), empty: document.querySelectorAll('.col-empty.q').length, focus: document.activeElement.id }));
  ok(r.vis === 8, 'visible cards = 8 (' + r.vis + '), counts ' + r.counts.join('/') + ', focus ' + r.focus);
  ok(r.counts.reduce((a, b) => a + +b, 0) === 8, 'column counts sum to 8');
  await p.evaluate(() => { window.__lt = []; });
  for (let i = 0; i < 5; i++) await p.keyboard.press('Backspace', { delay: 40 });
  await p.waitForTimeout(400);
  const r2 = await p.evaluate(() => ({ vis: [...document.querySelectorAll('#view .card[data-id]')].filter((e) => !e.hidden).length, empty: document.querySelectorAll('.col-empty.q').length }));
  ok(r2.vis === 400 && r2.empty === 0, 'cleared query shows all 400, no empty notes (' + JSON.stringify(r2) + ')');
  console.log('long tasks clearing:', JSON.stringify(await p.evaluate(() => window.__lt)));
  await p.keyboard.type('нет-такого', { delay: 30 }); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.querySelectorAll('.col-empty.q').length > 0), 'no matches shows "ничего не найдено"');
  // open a card while filtered then close -> full render with query still works
  await p.fill('#f-q', 'фасад'); await p.waitForTimeout(400);
  await p.click('#view .card[data-id]:not([hidden]) >> nth=0'); await p.waitForTimeout(500); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => [...document.querySelectorAll('#view .card[data-id]')].filter((e) => !e.hidden).length) === 8, 'after opening a card filter still applied');
  await p.fill('#f-q', 'задача 1'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => [...document.querySelectorAll('#view .card[data-id]')].filter((e) => !e.hidden).every((e) => /задача 1/i.test(e.textContent))), 'second query after full render correct');
  // list view uses full refresh
  await p.evaluate((id) => { setView('list', ''); }, id); await p.waitForTimeout(400);
  await p.fill('#f-q', 'фасад'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.querySelector('#view').textContent.includes('Фасад 7') && !document.querySelector('#view').textContent.includes('Задача 3 ')), 'list view filters');
  // home search
  await p.evaluate(() => { go('#/'); render(); }); await p.waitForTimeout(300);
  await p.fill('[data-in=home-q]', 'Нагрузка'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.getElementById('home-body').textContent.includes('Нагрузка')), 'home search works');
  console.log('errors', errs.length, errs.slice(0, 3)); await br.close();
})();
