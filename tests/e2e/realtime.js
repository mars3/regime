const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
(async () => {
  const br = await chromium.launch(); const errs = [];
  async function user(uid, nick) {
    const ctx = await br.newContext({ viewport: { width: 1300, height: 900 } }); const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(nick + ': ' + e.message));
    await fake.install(p, uid, nick);
    await p.goto(process.env.APP_URL); await wait(p, 400);
    await p.fill('#au-nick', nick); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await wait(p, 1200);
    await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); render(); } });
    return p;
  }
  const sync = (p) => p.evaluate(async () => { while (team.busy) await new Promise((r) => setTimeout(r, 50)); await teamSync(); while (team.busy || team.again) await new Promise((r) => setTimeout(r, 100)); render(); });
  const gets = (uid, data) => fake.db.calls.filter((c) => c[0] === 'get-boards' && c[3] === uid && (data === undefined || c[1] === data)).length;
  const patches = (uid) => fake.db.calls.filter((c) => c[0] === 'patch-board' && c[1] === uid).length;
  const A = await user('aaaa', 'aida'), B = await user('bbbb', 'bek');
  await wait(A, 800);
  ok(await A.evaluate(() => rt.joined) && await B.evaluate(() => rt.joined), 'both joined realtime');
  ok(fake.db.calls.some((c) => c[0] === 'rt-join' && c[2] === 'tok-aaaa' && c[3] === true), 'join sends user token, private channel');

  await A.evaluate(() => go('#/')); await wait(A);
  await A.fill('#nb-title', 'Общая'); await A.click('.newboard button[type=submit]'); await wait(A, 300);
  await sync(A);
  const bid = await A.evaluate(() => ctx.b.id);
  await wait(B, 1200);
  ok(await B.evaluate((id) => !!boardById(id), bid), 'B got new board via ping (no manual sync)');

  // idle: no polling while joined
  const g0 = gets('bbbb'); await wait(B, 8000);
  ok(gets('bbbb') === g0, 'B idle 8s while joined: no board requests (' + (gets('bbbb') - g0) + ')');

  // A edits title → B sees it fast; B downloads only that board's data
  const gh = gets('bbbb', false), gd = gets('bbbb', true);
  await A.evaluate(() => { ctx.b.title = 'Общая-2'; save(); });
  await wait(B, 2200);
  ok(await B.evaluate((id) => boardById(id).title, bid) === 'Общая-2', 'B sees edit within ~2s');
  ok(gets('bbbb', false) - gh >= 1 && gets('bbbb', true) - gd === 1, `B: heads ${gets('bbbb', false) - gh}, full ${gets('bbbb', true) - gd}`);
  const last = fake.db.calls.filter((c) => c[0] === 'get-boards' && c[3] === 'bbbb' && c[1]).pop();
  ok(last[2] === 1, 'full fetch only for the changed board (' + last[2] + ' rows)');

  // send pause: typing waits longer, close-card sends immediately
  await A.evaluate((id) => go(href(id)), bid); await wait(A);
  await A.locator('[data-act=new-card]').first().click(); await wait(A, 300);
  await A.keyboard.type('Фасад'); await A.keyboard.press('Tab'); await A.keyboard.press('Shift+Tab');
  await A.evaluate(() => document.getElementById('cf-title').focus());
  const p0 = patches('aaaa');
  await A.keyboard.type(' северный'); await wait(A, 1000);
  ok(patches('aaaa') === p0, 'while typing: nothing sent after 1s');
  await wait(A, 1200);
  ok(patches('aaaa') > p0, 'while typing: sent after pause');
  const p1 = patches('aaaa');
  await A.keyboard.type(' 2'); await A.keyboard.press('Escape'); await wait(A, 300);
  ok(patches('aaaa') > p1, 'closing card sends at once');
  await sync(A); await wait(B, 1500);
  ok(await B.evaluate((id) => boardById(id).cards.some((c) => /Фасад северный 2/.test(c.title)), bid), 'B has the card text');

  // socket lost → fallback polling, then reconnect
  fake.db.rtOff = true; for (const ws of [...fake.db.sockets]) await ws.close();
  await wait(B, 500);
  ok(!(await B.evaluate(() => rt.joined)), 'B notices socket loss');
  const g1 = gets('bbbb'); await wait(B, 7000);
  ok(gets('bbbb') > g1, 'fallback polling resumes');
  fake.db.rtOff = false; await wait(B, 9000);
  ok(await B.evaluate(() => rt.joined), 'B reconnects');

  // sign out stops socket
  await B.evaluate(() => signOut()); await wait(B, 500);
  ok(await B.evaluate(() => !rt.ws && !rt.joined), 'sign-out closes realtime');
  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await br.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
