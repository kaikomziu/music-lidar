# 昔のバージョン(music-lidar.com/v/<版>/)を git の履歴から書き出す
#   python tools/old_versions.py
# - 下の VERSIONS の版を git archive で v/<版>/ に取り出す(曲ページ・音源・道具などは入れない)
# - どの HTML にも先頭に v/shim.js を差し込む。shim.js が
#     保存領域(localStorage・IndexedDB)を版ごとに分ける / サーバーとの通信を止める(ゲスト専用)/
#     Service Worker を登録させない / 音源・動画を今のファイルへ振り向ける / 上に「昔のバージョン」の帯を出す
# - 音源・動画(audio/・video/)は、中身がまったく同じファイルが今のサイトにあればそれを読む。
#   ない物(作り直す前の音源)だけ v/media/<hash>.bin に置く
#   → audio/・video/ の中身を差し替えたら、このスクリプトをもう一度実行する(足りない物が v/media に入る)
# - 一覧ページ v/index.html もここで作る
import io, json, re, shutil, subprocess, sys, tarfile
from pathlib import Path

root = Path(__file__).resolve().parent.parent
out = root / 'v'

# (版, コミット, 日付, 見出し, 説明)
VERSIONS = [
    ('1.0.0', '460e99e9', '2026-10-17', 'はじまりの版', '公開した日の最初の版。内蔵曲は3曲だけ。キャラもガチャもまだありません'),
    ('1.9.0', 'f6cdff79', '2026-10-17', '公開初日の完成形', '1日でキャラガチャ・編成・譜面メーカー・ギミック・ジャケットまで入った、初日の夜の姿'),
    ('1.19.0', '4287bbb2', '2026-10-20', 'ホーム画面ができた', 'タイトルの次にモードを選ぶホーム画面と「みんなでライブ」が入った版。曲は16曲'),
    ('1.30.0', '624f06c2', '2026-10-22', 'ついに100曲', '内蔵曲が100曲に。きくだけモード・チュートリアル・ハロウィンガチャもこのころ'),
    ('1.40.0', '8ca441d3', '2026-10-24', '最初のアカウントの最後', '名前とパスワードの昔のアカウントだった最後の版。段位道場・お気に入りが入っています'),
    ('1.61.0', '80817b46', '2026-11-19', '全曲にMV', '全曲に特製MVがついた版。デイリーチャレンジ・クリスマスイベント・フレンドもこのころ'),
    ('1.89.0', 'ff026342', '2026-11-24', '昔のデザインの最後', 'タイトル画面やリザルトを作り直す前の、最後の版。EXTRA・INFERNO・練習モード・オートプレイ入り'),
    ('1.94.0', '578126ee', '2026-11-26', '幻のオーロラガラス', '全部をすりガラスのデザインにして、2日後に元に戻した版。ここでしか見られません'),
    ('1.106.0', '084537f0', '2026-12-05', 'ストーリーの前', 'ガチャの派手な演出と「逆転昇格」が入った版。ストーリーモードの1つ前'),
]

# 書き出さない物(曲ページ・まとめ・音源・道具・管理者ページなど)
SKIP_DIRS = ('audio/', 'video/', 'music/', 'collections/', 'tools/', 'docs/', 'supabase/', 'admin/', '_vtmp/', 'v/')
SKIP_FILES = {'CNAME', 'sitemap.xml', '404.html', 'AI_GUIDE.md', 'README.md', 'CLAUDE.md', 'robots.txt', '.gitignore', 'manifest.webmanifest'}


def git(*a, text=True):
    return subprocess.run(['git', *a], cwd=root, check=True, capture_output=True, text=text).stdout


def tree(commit):
    """{パス: blobのhash}"""
    res = {}
    for line in git('ls-tree', '-r', '-z', commit).split('\0'):
        if not line:
            continue
        meta, path = line.split('\t', 1)
        res[path] = meta.split()[2]
    return res


def inject(html, ver, media):
    head = (f'<meta name="robots" content="noindex">'
            f'<script>window.__OLDV={json.dumps({"v": ver, "media": media}, ensure_ascii=False)}</script>'
            f'<script src="/v/shim.js"></script>')
    html = re.sub(r'<link[^>]+rel="(?:manifest|canonical)"[^>]*>', '', html)
    html = re.sub(r'<meta[^>]+name="robots"[^>]*>', '', html)
    html, n = re.subn(r'(<head[^>]*>)', lambda m: m.group(1) + head, html, count=1)
    if not n:
        html = head + html
    return html


def main():
    head_by_hash = {}
    for p, h in tree('HEAD').items():
        if p.startswith(('audio/', 'video/')):
            head_by_hash.setdefault(h, '/' + p)
    (out / 'media').mkdir(parents=True, exist_ok=True)
    used_media = set()

    for ver, commit, date, title, desc in VERSIONS:
        dst = out / ver
        if dst.exists():
            shutil.rmtree(dst)
        dst.mkdir(parents=True)
        files = tree(commit)
        # 音源・動画の振り向け先
        media = {}
        for p, h in files.items():
            if not p.startswith(('audio/', 'video/')):
                continue
            if h in head_by_hash:
                media[p] = head_by_hash[h]
            else:
                name = f'{h}{Path(p).suffix}'
                f = out / 'media' / name
                if not f.exists():
                    f.write_bytes(git('cat-file', 'blob', h, text=False))
                media[p] = f'/v/media/{name}'
                used_media.add(name)
        # 本体を取り出す
        data = subprocess.run(['git', 'archive', '--format=tar', commit], cwd=root, check=True, capture_output=True).stdout
        n = 0
        with tarfile.open(fileobj=io.BytesIO(data)) as tar:
            for m in tar.getmembers():
                if not m.isfile():
                    continue
                if m.name.startswith(SKIP_DIRS) or m.name in SKIP_FILES or m.name.endswith('.md'):
                    continue
                b = tar.extractfile(m).read()
                if m.name.endswith('.html'):
                    b = inject(b.decode('utf-8'), ver, media).encode('utf-8')
                t = dst / m.name
                t.parent.mkdir(parents=True, exist_ok=True)
                t.write_bytes(b)
                n += 1
        print(f'{ver}: {n} files, media {len(media)}')

    # もう使っていない v/media の物を消す
    for f in (out / 'media').iterdir():
        if f.name not in used_media:
            f.unlink()
    # 一覧から外した版のフォルダを消す
    keep = {v[0] for v in VERSIONS} | {'media'}
    for d in out.iterdir():
        if d.is_dir() and d.name not in keep and re.fullmatch(r'\d+\.\d+\.\d+', d.name):
            shutil.rmtree(d)

    write_index()


def write_index():
    from html import escape
    latest = re.search(r"version: '([\d.]+)'", (root / 'js' / 'changelog.js').read_text(encoding='utf-8')).group(1)
    cards = '\n'.join(
        f'''    <li class="ov-card"><a href="/v/{v}/">
      <span class="ov-ver">v{v}</span><span class="ov-date">{d}</span>
      <b>{escape(t)}</b><span class="ov-desc">{escape(s)}</span><span class="ov-go">遊ぶ ▶</span></a></li>'''
        for v, c, d, t, s in reversed(VERSIONS))
    tpl = (root / 'tools' / 'old_versions.html').read_text(encoding='utf-8')
    (out / 'index.html').write_text(tpl.replace('<!--CARDS-->', cards).replace('<!--LATEST-->', latest), encoding='utf-8')
    print('v/index.html')


if __name__ == '__main__':
    main()
