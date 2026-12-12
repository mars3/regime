const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); };
(async () => {
  const br = await chromium.launch(); const ctx = await br.newContext(); const p = await ctx.newPage();
  await fake.install(p, 'aaaa', 'aida');
  await p.goto(process.env.APP_URL); await p.waitForTimeout(400);
  // before sign-in: nothing sent
  await p.evaluate(() => setTimeout(() => { throw new Error('до входа'); }));
  await p.waitForTimeout(300);
  ok(!(fake.db.errors || []).length, 'signed out: nothing logged');
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await p.waitForTimeout(1200);
  await p.evaluate(() => { location.hash = '#/b/b-stage?x=секрет'; });
  await p.evaluate(() => setTimeout(() => { throw new Error('boom'); }));
  await p.evaluate(() => setTimeout(() => { throw new Error('boom'); }));
  await p.evaluate(() => { Promise.reject(new Error('отказ')); });
  await p.waitForTimeout(500);
  const e = fake.db.errors || [];
  ok(e.length === 2, 'two distinct errors logged (dup skipped): ' + e.map((x) => x.message).join(' | '));
  ok(e[0] && /boom/.test(e[0].message) && /boom/.test(e[0].stack || '') , 'message and stack sent');
  ok(e[0] && e[0].path === '#/b/b-stage', 'path without query: ' + (e[0] && e[0].path));
  ok(e[0] && e[0].auth === 'Bearer tok-aaaa' && e[0].prefer === 'return=minimal', 'user token, return=minimal');
  ok(e[0] && !('user_id' in e[0]) && Object.keys(e[0]).filter((k) => !['uid','auth','prefer'].includes(k)).sort().join() === 'message,path,stack,ua', 'only allowed fields');
  for (let i = 0; i < 8; i++) await p.evaluate((i) => setTimeout(() => { throw new Error('e' + i); }), i);
  await p.waitForTimeout(500);
  ok(fake.db.errors.length === 5, 'capped at 5 per page load: ' + fake.db.errors.length);
  ok(await p.locator('.toast').count() > 0, 'toast still shown');
  await br.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
