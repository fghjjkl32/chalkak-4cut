"""index.html과 CSS, JS 파일을 한 파일(chalkak-4cut.html)로 합친다.

사용법 (저장소 맨 위 폴더에서):
    python3 tools/bundle.py
"""
import re
from pathlib import Path

root = Path(__file__).resolve().parent.parent
html = (root / "index.html").read_text(encoding="utf-8")

css = (root / "style.css").read_text(encoding="utf-8")
html = html.replace('<link rel="stylesheet" href="style.css">', "<style>\n" + css + "\n</style>")


def inline(m):
    js = (root / m.group(1)).read_text(encoding="utf-8")
    return "<script>\n" + js + "\n</script>"


# CDN 주소(https://...)는 그대로 두고, 이 폴더의 .js 파일만 안에 넣는다
html = re.sub(r'<script src="([a-z]+\.js)"></script>', inline, html)
(root / "chalkak-4cut.html").write_text(html, encoding="utf-8")
print("chalkak-4cut.html을 만들었습니다.")
