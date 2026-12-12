const { chromium, devices } = require('playwright');
const fake = require('./fake-supabase.js')();
(async () => {
  const br = await chromium.launch();
  const cx = await br.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }); const p = await cx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await fake.install(p, 'aaaa', 'aida');
  await p.goto(process.env.APP_URL); await p.waitForTimeout(500);
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await p.waitForTimeout(1200);
  await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); render(); } go('#/'); });
  await p.fill('#nb-title', 'ПДП'); await p.click('.newboard button[type=submit]'); await p.waitForTimeout(800);
  await p.tap('[data-act=open-side][data-id=ask]'); await p.waitForTimeout(700);
  const f = await p.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
  console.log(f === 'ai-q' ? 'FAIL input focused on touch' : 'ok input not auto-focused (' + f + ')');
  const r1 = await p.evaluate(() => { const b = document.getElementById('side').getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), innerHeight]; });
  console.log('sheet no keyboard top/bottom/vh', r1);
  await p.screenshot({ path: 'kb-0.png' });
  // simulate keyboard: visible viewport 400px tall, scrolled 120px
  await p.evaluate(() => { const r = document.documentElement; r.style.setProperty('--vv-top', '120px'); r.style.setProperty('--vv-h', '400px'); r.classList.add('kb-open'); });
  await p.waitForTimeout(200);
  const r2 = await p.evaluate(() => { const s = document.getElementById('side').getBoundingClientRect(), i = document.getElementById('ai-q').getBoundingClientRect(); return { side: [Math.round(s.top), Math.round(s.bottom)], input: [Math.round(i.top), Math.round(i.bottom)] }; });
  console.log('keyboard sim (visible 120..520):', JSON.stringify(r2), r2.side[0] >= 120 && r2.side[1] <= 520 && r2.input[1] <= 520 ? 'ok' : 'FAIL');
  console.log('errors', errs.length);
  await br.close();
})();
