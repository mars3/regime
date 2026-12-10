#!/usr/bin/env python3
"""Собирает index.html из src/app.html: подставляет демо-данные и настройки Supabase.

Настройки берутся из src/config.json; переменные окружения SUPABASE_URL и
SUPABASE_PUBLISHABLE_KEY их переопределяют (например, для своего проекта).
Сюда кладётся только публичный (publishable) ключ — никогда не service_role/secret.
"""
import base64, json, os, pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent
cfg = json.loads((root / 'src/config.json').read_text(encoding='utf-8'))
url = os.environ.get('SUPABASE_URL', cfg['supabaseUrl']).rstrip('/')
key = os.environ.get('SUPABASE_PUBLISHABLE_KEY', cfg['publishableKey'])
if key.startswith('sb_secret_') or 'service_role' in key:
    sys.exit('Это секретный ключ. В приложение можно класть только publishable-ключ.')

seed = json.dumps(json.loads((root / 'src/seed.json').read_text(encoding='utf-8')),
                  ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
# Шрифты встраиваем прямо в страницу (data: URI): работают офлайн, в песочницах и без доступа к CDN
fonts_dir = root / 'src/fonts'
fonts_css = (fonts_dir / 'fonts.css').read_text(encoding='utf-8')
def embed(m):
    f = fonts_dir / m.group(1)
    return f"url(data:font/woff2;base64,{base64.b64encode(f.read_bytes()).decode()})"
fonts_css = re.sub(r'url\(([^)]+\.woff2)\)', embed, fonts_css)

html = (root / 'src/app.html').read_text(encoding='utf-8')
for mark, value in (('/*FONTS*/', fonts_css), ('/*SEED*/null', seed), ("/*SB_URL*/''", json.dumps(url)), ("/*SB_KEY*/''", json.dumps(key))):
    assert html.count(mark) == 1, mark
    html = html.replace(mark, value)
(root / 'index.html').write_text(html, encoding='utf-8')
print('index.html собран:', url)
