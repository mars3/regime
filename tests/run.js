// Запуск проверок: node tests/run.js        — офлайн-тесты (без сети): интерфейс, e2e с подменным Supabase (tests/e2e), функция ИИ (tests/fn)
//                  node tests/run.js --live — плюс вход/регистрация на настоящем Supabase (создаёт тестовые аккаунты qa_*)
const { spawnSync } = require('child_process');
const path = require('path');
const live = process.argv.includes('--live');
const suites = ['board.js', 'sandbox.js', 'modes.js', 'menu.js', 'motion.js', ...(live ? ['auth.live.js', 'sandbox-auth.live.js'] : [])];
// Тесты идут на сборке с примером бюро (tests/fixtures/demo.json), сам index.html начинается пустым
const demo = path.join(__dirname, 'demo.html');
const bld = spawnSync('python3', [path.join(__dirname, '..', 'build.py'), '--seed', path.join(__dirname, 'fixtures', 'demo.json'), '--out', demo], { encoding: 'utf8' });
if (bld.status !== 0) { console.log(bld.stdout, bld.stderr); process.exit(1); }
process.env.APP_HTML = demo;
// e2e-тесты с подменным Supabase (tests/e2e/fake-supabase.js) открывают приложение по http — как на сайте
const fs = require('fs');
// Сервер — отдельный процесс: spawnSync ниже блокирует этот процесс, и встроенный сервер не отвечал бы
const server = require('child_process').spawn(process.execPath, [path.join(__dirname, 'serve.js')], { stdio: ['ignore', 'pipe', 'inherit'] });
const shots = path.join(__dirname, 'shots'); fs.mkdirSync(shots, { recursive: true });
const only = process.argv.slice(2).find((a) => !a.startsWith('--')); // node tests/run.js realtime — один тест
const e2e = fs.readdirSync(path.join(__dirname, 'e2e')).filter((f) => f.endsWith('.js') && f !== 'fake-supabase.js').map((f) => 'e2e/' + f);
const fn = fs.readdirSync(path.join(__dirname, 'fn')).filter((f) => f.endsWith('.mjs')).map((f) => 'fn/' + f);

server.stdout.once('data', (port) => {
  process.env.APP_URL = `http://127.0.0.1:${String(port).trim()}/index.html`;
  let failed = 0;
  for (const s of [...suites, ...e2e, ...fn].filter((s) => !only || s.includes(only))) {
    // функции ИИ написаны на TypeScript для Deno: Node читает их с отбрасыванием типов
    const args = s.endsWith('.mjs') ? ['--experimental-strip-types', '--no-warnings', path.join(__dirname, s)] : [path.join(__dirname, s)];
    const r = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 240000, cwd: shots }); // скриншоты тестов — в tests/shots
    // строки о недоступных тайлах карты (сеть) не считаем ошибками приложения
    const out = ((r.stdout || '') + (r.stderr || '')).split('\n').filter((l) => !/net::|ERR_|Failed to load resource/.test(l)).join('\n');
    // Сбой: ненулевой код, шаг FAIL или ошибки страницы в итоговых списках ERRORS / []
    const errs = [...out.matchAll(/(?:ERRORS|allow-scripts[^\n]*?|^)\s*\[([^\]]*)\]/gm)].map((m) => m[1].trim()).filter(Boolean);
    const bad = r.status !== 0 || /\bFAIL\b/.test(out) || errs.length;
    console.log(`${bad ? '✗' : '✓'} ${s}`);
    if (bad) { failed++; console.log(out); }
  }
  server.kill();
  process.exit(failed ? 1 : 0);
});
