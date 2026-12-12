const { chromium, devices } = require('playwright');
const fake = require('./fake-supabase.js')();
const ok = (c, m) => console.log((c ? 'ok  ' : 'FAIL') + ' ' + m);
(async () => {
  const br = await chromium.launch();
  const cx = await br.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 }); const p = await cx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await fake.install(p, 'aaaa', 'aida');
  await p.goto(process.env.APP_URL); await p.waitForTimeout(500);
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await p.waitForTimeout(1200);
  const cdp = await cx.newCDPSession(p);
  const touch = async (type, y, x = 200) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const swipe = async (dist, mid) => { await touch('touchStart', 150); for (let i = 1; i <= 10; i++) { await touch('touchMove', 150 + dist * i / 10); await p.waitForTimeout(16); } if (mid) await mid(); await touch('touchEnd', 0); };
  const mark = () => p.evaluate(() => { window.__m = 1; });
  const marked = () => p.evaluate(() => window.__m === 1).catch(() => false);
  await p.evaluate(() => scrollTo(0, 0));
  await mark(); await swipe(80); await p.waitForTimeout(600);
  ok(await marked(), 'short pull (80px) does not reload');
  let st = null;
  await swipe(260, async () => { st = await p.evaluate(() => ({ ready: document.getElementById('ptr').classList.contains('ready'), op: getComputedStyle(document.getElementById('ptr')).opacity })); });
  ok(st.ready && +st.op > 0.9, 'long pull shows indicator ready ' + JSON.stringify(st));
  await p.waitForLoadState('load'); await p.waitForTimeout(1500);
  ok(!(await marked()), 'long pull reloads the app');
  ok(await p.evaluate(() => !!session), 'still signed in after reload');
  // unsaved change survives
  await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); } go('#/'); render(); });
  await p.fill('#nb-title', 'Доска-до-обновления'); await p.click('.newboard button[type=submit]'); await p.waitForTimeout(100);
  await p.evaluate(() => { go('#/'); render(); scrollTo(0, 0); });
  await mark(); await swipe(260); await p.waitForLoadState('load'); await p.waitForTimeout(1800);
  ok(await p.evaluate(() => S.boards.some((b) => b.title === 'Доска-до-обновления')), 'change made just before pull is kept after reload');
  // blocked while a card/side panel is open
  await p.evaluate(() => { const b = S.boards.find((x) => x.title === 'Доска-до-обновления'); go('#/b/' + b.id); render(); });
  await p.waitForTimeout(500);
  await p.tap('[data-act=open-side][data-id=ask]'); await p.waitForTimeout(600);
  await mark(); await swipe(260); await p.waitForTimeout(800);
  ok(await marked(), 'no reload while AI panel open');
  await p.evaluate(() => { document.querySelector('[data-act=close-side], .side [aria-label^="Закрыть"]')?.click(); });
  await p.waitForTimeout(400);
  // scrolled down: no reload
  await p.evaluate(() => { document.body.style.minHeight = '3000px'; scrollTo(0, 400); });
  await mark(); await swipe(260); await p.waitForTimeout(800);
  ok(await marked(), 'no reload when page is scrolled down');
  console.log('errors', errs.length, errs.slice(0, 3));
  await br.close();
})();
