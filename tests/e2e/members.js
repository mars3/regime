const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
const S = require('path').join(__dirname, '..', 'shots') + '/'; require('fs').mkdirSync(S, { recursive: true });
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
  const A = await user('aaaa', 'aida'), B = await user('bbbb', 'bek');
  await A.reload(); await wait(A, 1200); await A.evaluate(() => { A.setSpace('team'); render(); });

  // A creates private and open boards via the form
  await A.evaluate(() => go('#/')); await wait(A);
  ok(await A.locator('.nb-priv input').count() === 1, 'private checkbox in new-board form (team space)');
  await A.fill('#nb-title', 'Секрет'); await A.check('.nb-priv input'); await A.click('.newboard button[type=submit]'); await wait(A, 300);
  await sync(A);
  ok(fake.db.calls.some((c) => c[0] === 'post' && c[3] === true), 'private flag sent on create');
  const secret = await A.evaluate(() => ctx?.b?.id);
  ok(await A.locator('h1 .lock').count() === 1, 'lock icon on private board title');
  await A.evaluate(() => go('#/')); await wait(A);
  await A.fill('#nb-title', 'Общая'); await A.click('.newboard button[type=submit]'); await wait(A, 300);
  await sync(A);
  const open = await A.evaluate(() => ctx?.b?.id);
  ok(await A.locator('[data-act=members]').count() === 1, 'members button on team board');
  ok(await A.locator('[data-act=new-card]').count() > 0, 'owner can add cards');

  // B: sees open board read-only, private locked
  await sync(B); await B.evaluate(() => go('#/')); await wait(B);
  ok(await B.locator(`.tile.locked[data-id="${secret}"]`).count() === 1, 'B sees locked private tile');
  ok(await B.evaluate((id) => !boardById(id), secret), 'B has no private board content');
  ok(/вы не участник/.test(await B.locator(`a.tile[href*="${open}"]`).innerText()), 'open tile says not a member');
  await B.click(`.tile.locked[data-id="${secret}"]`); await wait(B, 300);
  ok(/по приглашению/.test(await B.locator('.toast').last().innerText()), 'locked click → toast');
  await B.evaluate((id) => go(href(id)), open); await wait(B);
  ok(await B.locator('.join-banner').count() === 1, 'join banner for non-member');
  ok(await B.locator('[data-act=new-card]').count() === 0, 'non-member cannot add cards');
  // non-member local edit is reverted, never sent
  const before = fake.db.calls.filter((c) => c[0] === 'patch-board' && c[1] === 'bbbb').length;
  await B.evaluate(() => { ctx.b.title = 'взлом'; persist(); });
  await sync(B);
  ok(await B.evaluate(() => ctx.b.title) === 'Общая', 'non-member edit reverted locally');
  ok(fake.db.calls.filter((c) => c[0] === 'patch-board' && c[1] === 'bbbb').length === before, 'non-member edit not sent');
  await B.click('.join-banner [data-act=board-join]'); await wait(B, 800);
  ok(await B.locator('.join-banner').count() === 0 && await B.locator('[data-act=new-card]').count() > 0, 'B joined → can edit');
  ok((await B.locator('[data-act=members] .num').innerText()) === '2', 'member count 2');
  // assignee list = members only
  await A.evaluate(() => { S.people.push({ id: 'u-zzzz', name: 'Посторонний', initials: 'П', title: '' }); });
  await B.evaluate(() => { S.people.push({ id: 'u-zzzz', name: 'Посторонний', initials: 'П', title: '' }); render(); });
  const who = await B.locator('#f-who option').allInnerTexts();
  ok(who[0] === 'Все участники' && who.length === 3 && !who.includes('Посторонний'), 'filter lists members only: ' + who.join('|'));

  // A invites B to the private board
  await sync(A); await A.evaluate((id) => go(href(id)), secret); await wait(A);
  await A.click('[data-act=members]'); await wait(A, 400);
  ok(await A.locator('.members').count() === 1, 'members dialog opens');
  ok(await A.locator('.mb-priv input').isChecked(), 'owner sees private toggle checked');
  const opts = await A.locator('.mb-pick li').allInnerTexts();
  ok(opts.some((t) => /bek/.test(t)), 'pick list has B: ' + opts.join('|').replace(/\n/g,' '));
  await A.check('#mb-p-bbbb'); await wait(A, 200);
  ok(/· 1/.test(await A.locator('[data-act=members-invite]').innerText()), 'invite button shows count');
  ok(await A.locator('[data-act=members-add]').count() === 1, 'owner sees «Добавить сразу»');
  await A.click('[data-act=members-invite]'); await wait(A, 900);
  ok(fake.db.msgs?.some((m) => m.to_id === 'bbbb' && m.body.includes('#/b/' + secret)), 'DM with board link sent');
  ok(/приглашение отправлено/.test(await A.locator('.mb-pick li').filter({ hasText: 'bek' }).innerText()), 'pending invite shown in dialog');
  ok(await A.locator('[data-act=invite-revoke]').count() === 1, 'revoke button for pending invite');
  ok(fake.db.invites.get(secret + ':bbbb') === 'aaaa', 'invite stored');
  await A.screenshot({ path: S + 'members-dialog.png' });
  await A.keyboard.press('Escape'); await wait(A, 300);
  ok(await A.locator('.members:not(.out)').count() === 0, 'Esc closes dialog');

  // B opens the link from the message before accepting
  await sync(B); await B.evaluate((id) => go(href(id)), secret); await wait(B);
  ok(await B.locator('main [data-act=board-accept]').count() === 1 && /Приглашение от aida/.test(await B.locator('main').innerText()), 'link to private board offers to accept');
  await B.screenshot({ path: S + 'members-link-b.png' });
  // B sees invitation and accepts
  await sync(B); await B.evaluate(() => go('#/')); await wait(B);
  ok(await B.locator('.inv-row').count() === 1, 'B sees invitation on home');
  await B.screenshot({ path: S + 'members-home-b.png' });
  await B.click('.inv-row [data-act=board-accept]'); await wait(B, 1000);
  ok(await B.evaluate(() => ctx?.b?.title) === 'Секрет', 'accept → opens private board');
  ok(await B.locator('[data-act=new-card]').count() > 0, 'B can edit private board');

  // A removes B → board disappears for B
  await A.evaluate((id) => go(href(id)), secret); await wait(A); await sync(A);
  await A.click('[data-act=members]'); await wait(A, 300);
  await A.click('[data-act=member-remove]'); await wait(A, 300); await A.click('.confirm .btn.primary'); await wait(A, 800);
  ok(!fake.db.members.get(secret).has('bbbb'), 'B removed on server');
  await sync(B); await wait(B, 300);
  ok(await B.evaluate((id) => !boardById(id), secret), 'B lost private board after removal');

  // A adds B directly, no acceptance needed
  if (!await A.locator('.members:not(.out)').count()) { await A.click('[data-act=members]'); await wait(A, 300); }
  await A.check('#mb-p-bbbb'); await A.click('[data-act=members-add]'); await wait(A, 900);
  ok(fake.db.members.get(secret).has('bbbb') && !fake.db.invites.has(secret + ':bbbb'), 'direct add → member on server');
  ok(fake.db.msgs.some((m) => m.to_id === 'bbbb' && /добавлены/.test(m.body)), 'DM about direct add');
  await sync(B); ok(await B.evaluate((id) => !!boardById(id), secret), 'B got private board without accepting');
  // invite + revoke
  await A.click('[data-act=member-remove]'); await wait(A, 300); await A.click('.confirm .btn.primary'); await wait(A, 800);
  await A.uncheck('#mb-dm'); await A.check('#mb-p-bbbb'); const nm = fake.db.msgs.length;
  await A.click('[data-act=members-invite]'); await wait(A, 800);
  ok(fake.db.msgs.length === nm, 'no DM when «сообщить» unchecked');
  await A.click('[data-act=invite-revoke]'); await wait(A, 800);
  ok(!fake.db.invites.has(secret + ':bbbb') && await A.locator('[data-act=invite-revoke]').count() === 0, 'invite revoked');
  await A.keyboard.press('Escape'); await wait(A, 300);

  // owner cannot leave; B leaves open board
  await B.evaluate((id) => go(href(id)), open); await wait(B); await B.click('[data-act=members]'); await wait(B, 300);
  ok(await B.locator('.mb-priv').count() === 0, 'non-owner has no private toggle');
  await B.click('[data-act=board-leave]'); await wait(B, 300); await B.click('.confirm .btn.primary'); await wait(B, 900);
  ok(!fake.db.members.get(open).has('bbbb') && await B.locator('.join-banner').count() === 1, 'B left open board → read-only');

  // mobile look
  await B.setViewportSize({ width: 390, height: 844 }); await B.evaluate(() => go('#/')); await wait(B);
  await wait(B, 1500); console.log('locked opacity', await B.locator('.tile.locked').evaluate((e) => getComputedStyle(e).opacity)); await B.screenshot({ path: S + 'members-mobile.png', fullPage: true });
  const ow = await B.evaluate(() => document.documentElement.scrollWidth); ok(ow <= 390, 'no horizontal overflow on mobile ' + ow);

  ok(errs.length === 0, 'no page errors ' + errs.join(' | '));
  await br.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK');
})();
