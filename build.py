#!/usr/bin/env python3
"""Собирает index.html из src/app.html: подставляет начальные данные (пустые) и настройки Supabase.

Настройки берутся из src/config.json; переменные окружения SUPABASE_URL и
SUPABASE_PUBLISHABLE_KEY их переопределяют (например, для своего проекта).
Сюда кладётся только публичный (publishable) ключ — никогда не service_role/secret.
"""
import argparse, base64, json, os, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument('--seed', default=str(root / 'src/seed.json'), help='начальные данные (тесты берут tests/fixtures/demo.json)')
ap.add_argument('--out', default=str(root / 'index.html'))
args = ap.parse_args()
cfg = json.loads((root / 'src/config.json').read_text(encoding='utf-8'))
url = os.environ.get('SUPABASE_URL', cfg['supabaseUrl']).rstrip('/')
key = os.environ.get('SUPABASE_PUBLISHABLE_KEY', cfg['publishableKey'])
if key.startswith('sb_secret_') or 'service_role' in key:
    sys.exit('Это секретный ключ. В приложение можно класть только publishable-ключ.')

seed = json.dumps(json.loads(pathlib.Path(args.seed).read_text(encoding='utf-8')),
                  ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
# Шрифты встраиваем прямо в страницу (data: URI): работают офлайн, в песочницах и без доступа к CDN
fonts_dir = root / 'src/fonts'
fonts_css = (fonts_dir / 'fonts.css').read_text(encoding='utf-8')
def embed(m):
    f = fonts_dir / m.group(1)
    return f"url(data:font/woff2;base64,{base64.b64encode(f.read_bytes()).decode()})"
fonts_css = re.sub(r'url\(([^)]+\.woff2)\)', embed, fonts_css)

html = (root / 'src/app.html').read_text(encoding='utf-8')
# Реквизиты владельца сервиса для правовых документов (src/config.json → operator: name, bin, contact)
operator = json.dumps(cfg.get('operator') or {}, ensure_ascii=False).replace('</', '<\\/')
for mark, value in (('/*FONTS*/', fonts_css), ('/*SEED*/null', seed), ('/*OPERATOR*/null', operator), ("/*SB_URL*/''", json.dumps(url)), ("/*SB_KEY*/''", json.dumps(key))):
    assert html.count(mark) == 1, mark
    html = html.replace(mark, value)
# Политика безопасности контента: только наши встроенные скрипты (по хешу) и только сервер Supabase для сети
import hashlib
hashes = ' '.join("'sha256-%s'" % base64.b64encode(hashlib.sha256(m.encode('utf-8')).digest()).decode()
                  for m in re.findall(r'<script>(.*?)</script>', html, re.S))
host = re.sub(r'^https?://', '', url)
csp = ("default-src 'none'; script-src %s; style-src 'unsafe-inline'; img-src 'self' data: blob:; font-src data:; "
       "connect-src %s wss://%s; manifest-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'") % (hashes, url, host)
assert html.count('/*CSP*/') == 1
html = html.replace('/*CSP*/', csp)
pathlib.Path(args.out).write_text(html, encoding='utf-8')
print(pathlib.Path(args.out).name, 'собран:', url)
