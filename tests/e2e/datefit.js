const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
(async () => {
  const br = await chromium.launch();
  for (const w of [320, 390]) {
    const p = await (await br.newContext({ viewport: { width: w, height: 844 }, hasTouch: true })).newPage();
    await fake.install(p, 'aaaa', 'aida');
    await p.goto(process.env.APP_URL); await p.waitForTimeout(400);
    await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await p.waitForTimeout(1200);
    await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); render(); } go('#/'); }); await p.waitForTimeout(400);
    await p.fill('#nb-title', 'Топо'); await p.click('.newboard button[type=submit]'); await p.waitForTimeout(800);
    await p.evaluate(() => newCard()); await p.waitForTimeout(500);
    await p.fill('#cf-start', '2026-12-13'); await p.fill('#cf-due', '2026-12-20'); await p.waitForTimeout(300);
    const r = await p.evaluate(() => { const g = document.querySelector('.sheet:not(.out) .grid2'), gb = g.getBoundingClientRect();
      return [...g.querySelectorAll('.field')].map((f) => { const b = f.getBoundingClientRect(); return { id: f.id, l: Math.round(b.left), r: Math.round(b.right), inside: b.left >= gb.left - 1 && b.right <= gb.right + 1 }; }); });
    const bad = r.filter((x) => !x.inside); console.log(w, bad.length ? 'FAIL ' + JSON.stringify(bad) : 'ok all fields inside grid');
    // overlap between start and due
    const s = r.find((x) => x.id === 'cf-start'), d = r.find((x) => x.id === 'cf-due'); console.log(w, s.r <= d.l ? 'ok no overlap' : 'FAIL overlap');
    if (w === 390) await p.screenshot({ path: 'datefit.png' });
  }
  await br.close();
})();
