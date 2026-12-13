// Правовые документы и согласие на обработку персональных данных: галочка при регистрации,
// экран согласия для старых аккаунтов, отзыв из профиля, страницы документов.
const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
(async () => {
  const br = await chromium.launch(); const errs = [];
  const ctx = await br.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  await fake.install(p, 'aaaa', 'aida');
  await p.goto(process.env.APP_URL); await wait(p, 400);
  ok(await p.locator('.legal-foot a').count() === 4, 'auth page links all four documents');
  // документы открываются и без входа
  for (const [id, h] of [['consent', 'Согласие'], ['privacy', 'Политика'], ['cookies', 'Cookies'], ['copyright', 'Авторские']]) {
    await p.evaluate((id) => go('#/legal/' + id), id); await wait(p, 250);
    ok((await p.locator('h1').innerText()).startsWith(h), `document ${id} renders`);
  }
  ok(await p.locator('mark.todo').count() > 0, 'missing operator details are highlighted');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal overflow at 390px');
  await p.evaluate(() => go('#/')); await wait(p, 250);
  // регистрация без галочки не проходит
  await p.click('[data-act="auth-tab"][data-id="signup"]'); await wait(p, 200);
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.fill('#au-pw2', 'password1');
  await p.click('.auth-card button[type=submit]'); await wait(p, 300);
  ok(/согласие/i.test(await p.locator('.auth-err').innerText().catch(() => '')), 'signup blocked without consent');
  ok(!(fake.db.consents?.get('aaaa') || []).length, 'nothing recorded without consent');
  await p.fill('#au-pw', 'password1'); await p.fill('#au-pw2', 'password1'); await p.check('#au-agree');
  await p.click('.auth-card button[type=submit]'); await wait(p, 1200);
  const rec = fake.db.consents?.get('aaaa') || [];
  ok(rec.length === 1 && rec[0].action === 'accept' && rec[0].version === '2026-12-13' && rec[0].doc === 'personal_data', 'consent recorded at signup');
  ok(await p.locator('.auth').count() === 0, 'app opens after signup');
  // отзыв согласия из профиля
  p.once('dialog', (d) => d.accept());
  await p.evaluate(() => { ui.profile = { busy: false }; render(); }); await wait(p, 300);
  await p.click('.profile summary:has-text("Персональные данные")'); await p.click('[data-act="consent-revoke"]'); await wait(p, 800);
  const rec2 = fake.db.consents.get('aaaa');
  ok(rec2.at(-1).action === 'revoke', 'revoke recorded');
  ok(await p.locator('#au-nick').count() === 1, 'signed out after revoke');
  // повторный вход без действующего согласия — экран согласия
  await p.click('[data-act="auth-tab"][data-id="login"]').catch(() => {}); await wait(p, 200);
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await wait(p, 1200);
  ok(await p.locator('[data-act="consent-yes"]').count() === 1, 'consent gate shown when consent was revoked');
  ok(await p.locator('.top').count() === 0, 'app hidden behind the gate');
  await p.click('a[href="#/legal/consent"]'); await wait(p, 300);
  ok((await p.locator('h1').innerText()).startsWith('Согласие'), 'full consent text readable from the gate');
  await p.goBack(); await p.evaluate(() => go('#/')); await wait(p, 300);
  await p.click('[data-act="consent-yes"]'); await wait(p, 800);
  ok(fake.db.consents.get('aaaa').at(-1).action === 'accept', 'consent re-given');
  ok(await p.locator('[data-act="consent-yes"]').count() === 0 && await p.locator('.top').count() === 1, 'app opens after consent');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await br.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
