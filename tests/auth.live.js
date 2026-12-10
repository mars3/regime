const { chromium, devices } = require('playwright');
const fs = require('fs');
const URL = require('url').pathToFileURL((process.env.APP_HTML || require('path').join(__dirname, '..', 'index.html'))).href;
const D = require('path').join(__dirname, 'shots') + '/'; require('fs').mkdirSync(D, { recursive: true }); const nick = 'qa_' + Date.now().toString(36); const pw = 'pass-' + Math.random().toString(36).slice(2, 10);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const mk = async (opts = { viewport: { width: 1300, height: 900 } }) => { const c = await b.newContext(opts); const p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); return p; };
  const p = await mk();
  // старые данные «Контура» подхватываются
  await p.goto(URL); await p.evaluate(() => { localStorage.setItem('kontur-v1', JSON.stringify({ state: { ...S, boards: S.boards.map(x => x.id === 'b-mind' ? { ...x, title: 'Старые заметки' } : x) }, version: 0 })); });
  await p.reload(); await p.waitForTimeout(300);
  console.log('auth screen', await p.locator('.auth-card').count(), 'title', await p.title());
  await p.screenshot({ path: D + 'auth-login.png' });
  await p.fill('#au-nick', 'mars'); await p.fill('#au-pw', 'wrongpassword'); await p.click('.auth-card [type=submit]');
  await p.waitForSelector('.auth-err', { timeout: 15000 }); console.log('wrong pw:', await p.textContent('.auth-err'));
  await p.click('[data-act=auth-tab][data-id=signup]');
  await p.fill('#au-nick', 'X'); await p.fill('#au-pw', '12345678'); await p.fill('#au-pw2', '12345678'); await p.click('.auth-card [type=submit]');
  console.log('bad nick:', await p.textContent('.auth-err'));
  await p.fill('#au-nick', 'test_bot1'); await p.fill('#au-pw', '12345678'); await p.fill('#au-pw2', '1234567x'); await p.click('.auth-card [type=submit]');
  console.log('mismatch:', await p.textContent('.auth-err'));
  await p.fill('#au-pw', '12345678'); await p.fill('#au-pw2', '12345678'); await p.click('.auth-card [type=submit]');
  await p.waitForTimeout(2500); console.log('taken:', await p.textContent('.auth-err'));
  await p.screenshot({ path: D + 'auth-signup.png' });
  await p.fill('#au-nick', nick.toUpperCase()); await p.fill('#au-pw', pw); await p.fill('#au-pw2', pw); await p.click('.auth-card [type=submit]');
  await p.waitForSelector('#acct.acct', { timeout: 20000 }); await p.waitForTimeout(2500);
  console.log('signed in', await p.getAttribute('#acct', 'title'), 'old data kept', await p.locator('text=Старые заметки').count() + await p.evaluate(() => S.boards.some(x => x.title === 'Старые заметки')));
  console.log('meId', await p.evaluate(() => [S.meId, person(S.meId)?.name]));
  await p.fill('.newboard input[name=title]', 'Доска из аккаунта').catch(e => console.log('nb', e.message.split('\n')[0]));
  await p.locator('.newboard [type=submit]').click().catch(e => console.log('nb2', e.message.split('\n')[0]));
  await p.waitForTimeout(400); await p.goto(URL); await p.waitForTimeout(2500);
  console.log('sync', await p.getAttribute('#acct', 'title'));
  await p.screenshot({ path: D + 'auth-home.png' });
  // другое устройство
  const q = await mk({ ...devices['iPhone 13'] }); await q.goto(URL); await q.waitForTimeout(300);
  await q.screenshot({ path: D + 'auth-mobile.png' });
  await q.fill('#au-nick', '@' + nick); await q.fill('#au-pw', pw); await q.click('.auth-card [type=submit]');
  await q.waitForSelector('#acct.acct', { timeout: 20000 }); await q.waitForTimeout(1500);
  console.log('device2 boards', await q.evaluate(() => S.boards.filter(x => /аккаунта|Старые/.test(x.title)).map(x => x.title)));
  await q.screenshot({ path: D + 'auth-mobile-home.png' });
  // правка на устройстве 2 видна на устройстве 1 после возвращения во вкладку
  await q.evaluate(() => { commit(() => { S.boards.find(x => x.title === 'Доска из аккаунта').title = 'Переименована на телефоне'; }); });
  await q.waitForTimeout(2500);
  await p.evaluate(() => pull()); await p.waitForTimeout(1500);
  console.log('device1 sees', await p.evaluate(() => S.boards.some(x => x.title === 'Переименована на телефоне')));
  // выход
  await q.click('#acct'); await q.click('.confirm [data-c="1"]'); await q.waitForTimeout(800);
  console.log('after logout auth', await q.locator('.auth-card').count(), 'session', await q.evaluate(() => localStorage.getItem('regime-session')));
  await q.click('[data-act=guest]'); console.log('guest boards no account data', await q.evaluate(() => !S.boards.some(x => /Переименована/.test(x.title))), 'login btn', await q.locator('#acct.acct-in').count());
  // песочница (srcdoc без same-origin)
  const s = await mk(); await s.setContent('<iframe id=f sandbox="allow-scripts" style="width:1200px;height:850px"></iframe>');
  await s.$eval('#f', (f, h) => { f.srcdoc = h; }, fs.readFileSync((process.env.APP_HTML || require('path').join(__dirname, '..', 'index.html')), 'utf8')); await s.waitForTimeout(600);
  const f = s.frames()[1]; await f.fill('#au-nick', nick); await f.fill('#au-pw', pw); await f.click('.auth-card [type=submit]');
  await f.waitForSelector('#acct.acct', { timeout: 20000 }).then(() => console.log('sandbox login ok')).catch(e => console.log('sandbox login FAIL', e.message.split('\n')[0]));
  console.log('ERRORS', errs); fs.writeFileSync(require('path').join(__dirname, 'shots', 'qa_nick.txt'), nick); await b.close();
})();
