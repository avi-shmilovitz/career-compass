"""Bundle src/ into a single self-contained index.html (CSS, JS and the html2pdf library inlined).

Usage: python build.py
"""
import pathlib
import re
import time
import urllib.request

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / 'src'
CDN_SCRIPT = re.compile(r'<script src="(https://cdnjs[^"]+)" defer></script>')


def inline_js(code: str) -> str:
    return '<script>\n' + code.replace('</script', '<\\/script') + '\n</script>'


def fetch(url: str, attempts: int = 4) -> str:
    for i in range(attempts):
        try:
            return urllib.request.urlopen(url, timeout=60).read().decode('utf-8')
        except Exception:
            if i == attempts - 1:
                raise
            time.sleep(3 * (i + 1))


def main() -> None:
    html = (SRC / 'index.html').read_text(encoding='utf-8')
    css = (SRC / 'css' / 'styles.css').read_text(encoding='utf-8')
    html = html.replace('<link rel="stylesheet" href="css/styles.css">', '<style>\n' + css + '\n</style>')

    html = CDN_SCRIPT.sub(lambda m: inline_js(fetch(m.group(1))), html)

    for name in ['config', 'version', 'questions', 'professions', 'engine', 'app']:
        tag = f'<script src="js/{name}.js"></script>'
        code = (SRC / 'js' / f'{name}.js').read_text(encoding='utf-8')
        html = html.replace(tag, inline_js(code))

    if 'src="js/' in html or 'href="css/' in html or 'src="https://cdnjs' in html:
        raise SystemExit('Bundling failed: unresolved local reference')
    out = ROOT / 'index.html'
    out.write_text(html, encoding='utf-8')
    print(f'Built {out} ({out.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
