"""Bundle src/ into a single self-contained index.html (CSS, JS and the html2pdf library inlined).

Usage: python build.py
"""
import pathlib
import re
import urllib.request

ROOT = pathlib.Path(__file__).parent
SRC = ROOT / 'src'
LIB_URL = 'https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js'


def inline_js(code: str) -> str:
    return '<script>\n' + code.replace('</script', '<\\/script') + '\n</script>'


def main() -> None:
    html = (SRC / 'index.html').read_text(encoding='utf-8')
    css = (SRC / 'css' / 'styles.css').read_text(encoding='utf-8')
    html = html.replace('<link rel="stylesheet" href="css/styles.css">', '<style>\n' + css + '\n</style>')

    lib = urllib.request.urlopen(LIB_URL, timeout=60).read().decode('utf-8')
    html = re.sub(r'<script src="https://cdnjs[^"]+" defer></script>', lambda _: inline_js(lib), html)

    for name in ['questions', 'professions', 'engine', 'app']:
        tag = f'<script src="js/{name}.js"></script>'
        code = (SRC / 'js' / f'{name}.js').read_text(encoding='utf-8')
        html = html.replace(tag, inline_js(code))

    if 'src="js/' in html or 'href="css/' in html:
        raise SystemExit('Bundling failed: unresolved local reference')
    out = ROOT / 'index.html'
    out.write_text(html, encoding='utf-8')
    print(f'Built {out} ({out.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
