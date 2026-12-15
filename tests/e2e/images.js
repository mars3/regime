// Изображения в карточках: сжатие, загрузка в Storage, показ, просмотр, удаление, офлайн, права, только чтение.
const { chromium } = require('playwright');
const fake = require('./fake-supabase.js')();
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'ok  ' : 'FAIL') + ' ' + m); };
const wait = (p, ms = 500) => p.waitForTimeout(ms);
(async () => {
  const br = await chromium.launch(); const errs = [];
  const cx = await br.newContext({ viewport: { width: 1280, height: 900 } }); const p = await cx.newPage();
  p.on('pageerror', (e) => errs.push(e.message));
  p.on('dialog', (d) => d.accept());
  await fake.install(p, 'aaaa', 'aida');
  await p.goto(process.env.APP_URL); await wait(p, 400);
  await p.fill('#au-nick', 'aida'); await p.fill('#au-pw', 'password1'); await p.press('#au-pw', 'Enter'); await wait(p, 1200);
  await p.evaluate(() => { if (S.space !== 'team') { A.setSpace('team'); render(); } go('#/'); }); await wait(p);
  await p.fill('#nb-title', 'Фото'); await p.click('.newboard button[type=submit]'); await wait(p, 800);
  const sync = () => p.evaluate(async () => { while (team.busy) await new Promise((r) => setTimeout(r, 50)); await teamSync(); while (team.busy || team.again) await new Promise((r) => setTimeout(r, 100)); });
  await sync();
  const bid = await p.evaluate(() => ctx.b.id);

  // Большое «фото»: 4000×3000 PNG с градиентом и шумом
  const png = Buffer.from(await p.evaluate(async () => {
    const cv = document.createElement('canvas'); cv.width = 4000; cv.height = 3000; const g = cv.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 4000, 3000); gr.addColorStop(0, '#2a6'); gr.addColorStop(1, '#f84'); g.fillStyle = gr; g.fillRect(0, 0, 4000, 3000);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `hsl(${i % 360} 70% ${30 + (i * 7) % 50}%)`; g.beginPath(); g.arc((i * 997) % 4000, (i * 571) % 3000, 10 + (i % 60), 0, 7); g.fill(); }
    const b = await new Promise((r) => cv.toBlob(r, 'image/png')); return [...new Uint8Array(await b.arrayBuffer())];
  }));
  console.log('source png', (png.length / 1e6).toFixed(1), 'MB');
  const attach = (name, buf, type = 'image/png') => p.setInputFiles('#cf-img', { name, mimeType: type, buffer: buf });
  const card = () => p.evaluate(() => { const c = curCard(); return c && { id: c.id, draft: isDraft(c), onBoard: ctx.b.cards.includes(c), images: c.images || [] }; });

  // 1. Новая карточка (черновик) + большое фото
  await p.evaluate(() => newCard()); await wait(p, 400);
  ok((await card()).draft, 'new card is a draft');
  ok(await p.locator('.sheet [data-act=img-add]').count() === 1, 'add-photo button in new card');
  await attach('big.png', png); await wait(p, 2500);
  let c = await card(), im = c.images[0];
  ok(c.images.length === 1 && !c.draft && c.onBoard, 'attaching keeps the draft as a real card');
  ok(im && im.type === 'image/webp' && im.w === 1600 && im.h === 1200, `compressed to webp 1600×1200: ${im && `${im.type} ${im.w}×${im.h}`}`);
  ok(im && im.size <= 450e3, `size ≤ 450 KB: ${im && Math.round(im.size / 1e3)} KB (from ${(png.length / 1e6).toFixed(1)} MB)`);
  ok(im && im.path === `b/${bid}/${im.id}.webp`, 'uploaded to board folder: ' + (im && im.path));
  const f = fake.db.files?.get(im?.path);
  ok(f && f.buf.length === im.size && f.type === 'image/webp', 'server got the compressed bytes');
  ok(await p.evaluate(() => { const i = document.querySelector('.imgs img'); return !!i && i.complete && i.naturalWidth === 1600; }), 'thumbnail shows');
  ok(await p.locator('.imgs .up').count() === 0, 'no "not sent" mark after upload');
  await sync();
  ok(!!fake.db.team.get(bid)?.data?.cards?.some((k) => k.images?.[0]?.path === im.path), 'image ref synced with the board');

  // 2. Просмотр
  await p.click('.imgs .th'); await wait(p, 300);
  ok(await p.locator('.lightbox img[src^="blob:"]').count() === 1, 'lightbox opens with the image');
  await p.keyboard.press('Escape'); await wait(p, 200);
  ok(await p.locator('.lightbox').count() === 0 && await p.locator('.sheet:not(.out)').count() === 1, 'Escape closes only the lightbox');
  ok(await p.evaluate(() => document.activeElement?.dataset.act === 'img-open'), 'focus returns to the thumbnail');

  // 2б. Превью при наведении мышью
  await p.mouse.move(5, 5); await wait(p, 100);
  await p.hover('.imgs .th'); await wait(p, 120);
  ok(!(await p.isVisible('.peek')), 'no preview before the delay');
  await wait(p, 350);
  const pk = await p.evaluate(() => { const e = document.querySelector('.peek'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(), i = e.querySelector('img');
    return { src: i.src.startsWith('blob:'), w: i.width, h: i.height, cap: e.textContent, inView: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight }; });
  ok(pk && pk.src && pk.w > 88 && Math.abs(pk.w / pk.h - 4 / 3) < 0.02, 'hover shows a larger preview in proportion: ' + JSON.stringify(pk));
  ok(pk && pk.inView && /1600×1200/.test(pk.cap), 'preview fits the window and shows the size');
  ok(await p.evaluate(() => !document.querySelector('.imgs .th').title), 'no native tooltip on top of it');
  await p.mouse.move(5, 5); await wait(p, 100);
  ok(!(await p.isVisible('.peek')), 'preview hides when the mouse leaves');
  await p.hover('.imgs .th'); await wait(p, 450); await p.click('.imgs .th'); await wait(p, 300);
  ok(!(await p.isVisible('.peek')) && await p.locator('.lightbox').count() === 1, 'click hides the preview and opens the lightbox');
  await p.keyboard.press('Escape'); await wait(p, 200);

  // 3. Без WebP — JPEG; прозрачность на белом
  const tpng = Buffer.from(await p.evaluate(async () => { const cv = document.createElement('canvas'); cv.width = 300; cv.height = 200; const b = await new Promise((r) => cv.toBlob(r, 'image/png')); return [...new Uint8Array(await b.arrayBuffer())]; }));
  await p.evaluate(() => { webpOk = false; });
  await attach('clear.png', tpng); await wait(p, 1200);
  c = await card(); im = c.images[1];
  ok(im && im.type === 'image/jpeg' && im.w === 300 && im.path?.endsWith('.jpg'), 'JPEG fallback: ' + (im && `${im.type} ${im.path}`));
  const px = await p.evaluate(async (id) => { const bm = await createImageBitmap(await imgGet(id)); const cv = new OffscreenCanvas(1, 1); const g = cv.getContext('2d'); g.drawImage(bm, 0, 0); return [...g.getImageData(0, 0, 1, 1).data]; }, im.id);
  ok(px[0] > 240 && px[1] > 240 && px[2] > 240, 'transparent → white, not black: ' + px.join(','));
  await p.evaluate(() => { webpOk = true; });
  ok(await p.locator('.imgs li').count() === 2, 'two thumbnails');

  // 4. Не изображение
  await attach('note.txt', Buffer.from('hello'), 'text/plain'); await wait(p, 300);
  ok((await card()).images.length === 2 && /только изображения/.test(await p.locator('.toast').last().textContent()), 'non-image rejected');

  // 5. Загрузка с сервера, когда локального кэша нет (другое устройство)
  await p.evaluate(() => { imgReset(); render(); }); fake.db.storeLog.length = 0; await wait(p, 1200);
  ok(fake.db.storeLog.filter(([m, k]) => m === 'GET').length === 2, 'thumbnails fetched from storage: ' + fake.db.storeLog.map((x) => x[0] + ' ' + x[1]).join(' | '));
  ok(fake.db.storeLog.every(([, , , a]) => a === 'Bearer tok-aaaa'), 'with the user token');
  ok(await p.evaluate(() => [...document.querySelectorAll('.imgs img')].every((i) => i.naturalWidth > 0)), 'downloaded thumbnails show');

  // 6. Удаление
  const delPath = (await card()).images[1].path;
  await p.click('.imgs li:nth-child(2) [data-act=img-del]'); await wait(p, 200);
  await p.click('.confirm [data-c="1"]').catch(() => {}); await wait(p, 500);
  c = await card();
  ok(c.images.length === 1, 'image removed from card');
  ok(!fake.db.files.has(delPath) && fake.db.storeLog.some(([m, k]) => m === 'DELETE' && k === delPath), 'file deleted from storage');

  // 7. Без сети: остаётся локально, уходит при появлении сети
  await cx.setOffline(true);
  await attach('off.png', tpng); await wait(p, 1000);
  c = await card(); im = c.images[1];
  ok(im && im.path === null, 'offline: kept locally, path null');
  ok(await p.locator('.imgs .up').count() === 1, 'offline: "not sent" mark shown');
  await cx.setOffline(false); await wait(p, 1500);
  c = await card(); im = c.images[1];
  ok(im && im.path === `b/${bid}/${im.id}.webp` && fake.db.files.has(im.path), 'back online: uploaded');

  // 8. Сервер отказал (нет прав / лимит)
  fake.db.storeDeny = new Set([bid]);
  await attach('deny.png', tpng); await wait(p, 1200);
  c = await card();
  ok(c.images.length === 3 && c.images[2].path === null, 'denied: image stays local, path null');
  ok(/лимит/.test(await p.locator('.toast').last().textContent()), 'denied: explained in a toast');
  fake.db.storeDeny = null;
  const elog = () => (fake.db.errors || []).filter((e) => /^Фото:/.test(e.message)).map((e) => e.message);
  ok(elog().length === 1 && /^Фото: загрузка не удалась \(400, общая доска\): new row violates/.test(elog()[0]), 'denied upload logged: ' + elog().join(' | '));
  ok(!/deny\.png|\bi-[a-z0-9]{6}|b-[a-z0-9]{6}/.test(elog().join()), 'no file names or ids in the log');

  // 8б. Файл, который браузер не может открыть
  await attach('bad.png', Buffer.from('это не картинка'), 'image/png'); await wait(p, 800);
  ok((await card()).images.length === 3, 'broken file not attached');
  ok(elog().some((m) => /^Фото: не удалось сжать: image\/png, 0\.0 МБ/.test(m)), 'broken file logged: ' + elog().slice(-1));
  ok(!elog().some((m) => /bad\.png/.test(m)), 'file name not logged');

  // 8в. Файла нет на сервере
  const p0 = (await card()).images[0].path, keep = fake.db.files.get(p0); fake.db.files.delete(p0);
  await p.evaluate(() => { imgReset(); render(); }); await wait(p, 1000);
  ok(elog().some((m) => /^Фото: скачивание не удалось \(400\)/.test(m)), 'missing file logged: ' + elog().slice(-1));
  ok(await p.locator('.imgs li.gone').count() >= 1, 'missing file shown as "нет файла"');
  fake.db.files.set(p0, keep);
  ok(new Set(elog()).size === elog().length, 'each failure logged once');

  // 9. Лимит 10 на карточку
  await p.evaluate(() => { const c = curCard(); while (c.images.length < 10) c.images.push({ ...c.images[0], id: uid('i') }); render(); });
  ok(await p.locator('.sheet [data-act=img-add][disabled]').count() === 1, 'add button disabled at 10');

  // 10. Значок на карточке доски
  await p.click('.sheet:not(.out) [aria-label="Закрыть карточку"]'); await wait(p, 600);
  ok(/10/.test(await p.locator(`.card[data-id="${c.id}"] .img-note`).textContent()), 'image count badge on board card');

  // 11. Только чтение (режим гостя): без кнопок
  await p.evaluate(() => { ui.f.guest = true; }); await p.evaluate((id) => openCard(id), c.id); await wait(p, 600);
  ok(await p.locator('.sheet .imgs li').count() === 10 && await p.locator('.sheet [data-act=img-add], .sheet [data-act=img-del], #cf-img').count() === 0, 'read-only: thumbnails without add/delete');
  await p.evaluate(() => { ui.f.guest = false; CLICK['close-card'](); }); await wait(p, 500);

  // 12. Удаление карточки убирает её файлы
  const paths = (await p.evaluate((id) => ctx.b.cards.find((k) => k.id === id).images.map((x) => x.path), c.id)).filter(Boolean);
  await p.evaluate((id) => openCard(id), c.id); await wait(p, 400);
  await p.click('.sheet [data-act=remove-card]'); await wait(p, 200);
  await p.click('.confirm [data-c="1"]').catch(() => {}); await wait(p, 600);
  ok(paths.length && paths.every((x) => !fake.db.files.has(x)), 'removing the card deletes its files');

  // 13. Личная доска — папка пользователя
  await p.evaluate(() => { A.setSpace('personal'); go('#/'); }); await wait(p);
  await p.fill('#nb-title', 'Личное'); await p.click('.newboard button[type=submit]'); await wait(p, 800);
  await p.evaluate(() => newCard()); await wait(p, 400);
  await attach('mine.png', tpng); await wait(p, 1200);
  im = (await card()).images[0];
  ok(im && im.path === `u/aaaa/${im.id}.webp`, 'personal board → u/<user>/: ' + (im && im.path));

  // 14. Выход очищает локальный кэш
  await p.evaluate(() => signOut()); await wait(p, 800);
  ok(await p.evaluate(async () => (await idb('readonly', (st) => st.count())) === 0 && imgUrls.size === 0), 'sign-out clears the image cache');

  ok(!errs.length, 'no page errors: ' + errs.join(' | '));
  await br.close(); console.log(fails ? `${fails} FAILED` : 'ALL OK'); process.exit(fails ? 1 : 0);
})();
