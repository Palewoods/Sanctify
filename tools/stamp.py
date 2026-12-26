"""Stamps the addresses of the site's own files in index.html with a fingerprint of their contents
(app/data.js, app/app.js, app/games.js, and the language files), so browsers keep each file until it
actually changes and always fetch the new one after an update. The stylesheets (app/style.css, then app/revamp.css)
are written into index.html itself, so a first visit doesn't wait for another answer from the server: edit them in app/.

Run it after changing any of those files:

    python tools/stamp.py
"""
import hashlib, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
INDEX = os.path.join(ROOT, 'index.html')
LANGS = ('es', 'pl', 'fr', 'pt', 'it', 'de', 'ru', 'uk')

def digest(*paths):
    h = hashlib.sha1()
    for p in paths:
        # the same fingerprint whatever line endings this copy was checked out with
        h.update(open(os.path.join(ROOT, p), 'rb').read().replace(b'\r\n', b'\n'))
    return h.hexdigest()[:8]

s = open(INDEX, encoding='utf-8').read()
stamps = {}
css = '\n'.join(open(os.path.join(ROOT, 'app', f), encoding='utf-8').read() for f in ('style.css', 'revamp.css'))
css = re.sub(r'\n\s+', '\n', re.sub(r'/\*.*?\*/', '', css, flags=re.S)).strip()
s, n = re.subn(r'(<style id="appCss">).*?(</style>)', lambda m: m[1] + css + m[2], s, flags=re.S)
assert n == 1, ('styles', n)
for name in ('app/data.js', 'app/app.js'):
    v = digest(name)
    s, n = re.subn(re.escape(name) + r'(\?v=[0-9a-f]+)?"', f'{name}?v={v}"', s)
    assert n == 1, (name, n)
    stamps[name] = v
v = digest(*[f'lang/{l}.js' for l in LANGS])
s, n = re.subn(r"lang/' \+ ui \+ '\.js(\?v=[0-9a-f]+)?\"", f"lang/' + ui + '.js?v={v}\"", s)
assert n == 1, ('lang', n)
stamps['lang'] = v
# the games load only when opened (app/games.js), from index.html's meta tag and from the 404 page
v = digest('app/games.js')
s, n = re.subn(r'app/games\.js(\?v=[0-9a-f]+)?"', f'app/games.js?v={v}"', s)
assert n == 1, ('games', n)
stamps['app/games.js'] = v
page404 = os.path.join(ROOT, '404.html')
p = open(page404, encoding='utf-8').read()
p, n = re.subn(r'app/games\.js(\?v=[0-9a-f]+)?"', f'app/games.js?v={v}"', p)
assert n == 1, ('404 games', n)
open(page404, 'w', encoding='utf-8', newline='\n').write(p)
open(INDEX, 'w', encoding='utf-8', newline='\n').write(s)
print(' '.join(f'{k}={v}' for k, v in stamps.items()))
# The daily Discord post copies some of the site's code (NEEDED in bot/core.mjs), so check that it still builds
import subprocess
if subprocess.run(['node', os.path.join(ROOT, 'bot', 'daily.mjs'), '--dry'], stdout=subprocess.DEVNULL).returncode:
    sys.exit('The daily Discord post no longer builds: see the error above, and NEEDED in bot/core.mjs')
