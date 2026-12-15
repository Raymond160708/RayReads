"""Rebuild Ray's comic data and images from peppercarrot.com (Indonesian, CC BY 4.0).

Usage (from the repo root):
    python tools/update_comics.py --originals "C:/path/outside/repo/originals"
    python tools/update_comics.py --originals ... --force     # re-encode every WebP

What it does:
  1. Reads the Indonesian episode list, titles and translators from peppercarrot.com.
  2. Downloads missing low-res JPG pages into <originals>/pepper-carrot/epNN/PP.jpg (kept OUT of the repo).
  3. Checks every page (real JPEG, wider than 300 px, taller than 100 px; skips blank spacer strips).
  4. Writes WebP into public/images/ (layout in README.md) and rewrites public/data/library.json.
Covers, banners and thumbnails are only cropped and resized; page content is never changed.
public/data/featured.json (home slider) is hand-edited and never touched here.
Needs: Python 3.11+, Pillow with WebP (pip install pillow).
"""
import argparse, html, json, re, time, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path
from PIL import Image

REPO = Path(__file__).resolve().parent.parent
PUB = REPO / "public"
SLUG = "pepper-carrot"
BASE = "https://www.peppercarrot.com"
UA = {"User-Agent": "Mozilla/5.0 (Ray comic reader build script)"}
Q = 82
COVER = ("01", "03", 0.45)                               # episode, page, vertical position of the 3:4 crop
BANNER = ("22", "01", 0.25)                              # main 16:7 banner
SLIDE_BANNERS = {38: ("01", 0.0), 35: ("01", 0.0), 10: ("02", 0.0)}   # images/banners/<slug>-<ep>.webp
SERIES = {
    "id": SLUG, "title": "Pepper&Carrot", "alt": "Pepper dan Carrot",
    "author": "David Revoy", "since": 2014, "status": "Berjalan", "type": "Webkomik",
    "genres": ["Fantasi", "Komedi", "Petualangan", "Semua umur"],
    "synopsis": "Pepper adalah penyihir muda dari aliran Chaosah yang tinggal di dunia Hereva bersama kucing oranyenya, Carrot. Ramuan yang meledak, lomba sihir yang kacau, dan guru-guru yang galak: setiap bab adalah petualangan lucu yang bisa dibaca segala umur.",
    "license": "CC BY 4.0", "licenseUrl": "https://creativecommons.org/licenses/by/4.0/deed.id",
    "home": "https://www.peppercarrot.com/id/",
}

def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60) as r:
                return r.read()
        except Exception:
            if i == 3:
                raise
            time.sleep(2 * (i + 1))

def scrape():
    idx = get(f"{BASE}/id/webcomics/index.html").decode("utf8")
    eps = []
    for slug in sorted(set(re.findall(r"id/webcomic/(ep\d+_[^\"._]+)\.html", idx))):
        page = get(f"{BASE}/id/webcomic/{slug}__sources.html").decode("utf8")
        title = html.unescape(re.search(r"<title>([^<]+)", page).group(1)).split(" - Pepper")[0]
        title = re.sub(r"^Episode \d+:\s*", "", title).strip()
        lines = [l.strip() for l in html.unescape(re.sub(r"<[^>]+>", "\n", page)).splitlines() if l.strip()]
        tr = next((lines[i + 1].rstrip(".") for i, l in enumerate(lines[:-1]) if l.startswith("Penerjemah")), "")
        imgs = sorted(u for u in set(re.findall(r"0_sources/[^\"]+/low-res/id_[^\"]+\.jpg", page)) if re.search(r"P\d\d\.jpg$", u))
        eps.append({"n": int(slug[2:4]), "slug": slug, "title": title, "en": slug.split("_", 1)[1].replace("-", " "),
                    "translator": tr, "source": f"{BASE}/id/webcomic/{slug}.html", "imgs": imgs})
        print(f"ep{eps[-1]['n']:02d} {len(imgs):2d} pages  {title} | {tr}", flush=True)
    return eps

def pnum(u):
    return re.search(r"P(\d\d)\.jpg$", u).group(1)

def download(eps, orig):
    jobs = []
    for e in eps:
        for u in e["imgs"]:
            dest = orig / f"ep{e['n']:02d}" / f"{pnum(u)}.jpg"
            if not dest.exists():
                jobs.append((f"{BASE}/{u}", dest))
    def dl(job):
        url, dest = job
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(get(url))
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(dl, jobs))
    print(f"downloaded {len(jobs)} new pages")

def ok_page(p):
    try:
        with Image.open(p) as im:
            im.verify()
        with Image.open(p) as im:
            return im.format == "JPEG" and im.size[0] > 300 and im.size[1] > 100, im.size
    except Exception:
        return False, None

def crop(src, ratio, y, width=None):
    im = Image.open(src).convert("RGB")
    W, H = im.size
    m = round(W * 0.045)                                  # trim the white page border
    im = im.crop((m, m, W - m, H - m))
    w, h = im.size
    ch = min(h, round(w / ratio))
    top = max(0, min(h - ch, round((h - ch) * y)))
    im = im.crop((0, top, w, top + ch))
    return im.resize((width, round(width / ratio)), Image.LANCZOS) if width else im

def to_webp(job):
    src, dst = job
    with Image.open(src) as im:
        im.convert("RGB").save(dst, "WEBP", quality=Q, method=5)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--originals", required=True, help="folder for the original JPGs, outside the repo")
    ap.add_argument("--force", action="store_true", help="re-encode WebP files that already exist")
    a = ap.parse_args()
    orig = Path(a.originals) / SLUG
    eps = scrape()
    download(eps, orig)

    cdir = PUB / "images" / "chapters" / SLUG
    for d in (cdir, PUB / "images" / "covers", PUB / "images" / "banners"):
        d.mkdir(parents=True, exist_ok=True)
    chapters, jobs, skipped = [], [], []
    for e in sorted(eps, key=lambda e: e["n"]):
        pages, srcs = [], []
        for u in e["imgs"]:
            p = orig / f"ep{e['n']:02d}" / f"{pnum(u)}.jpg"
            good, size = ok_page(p)
            if not good:
                skipped.append(str(p)); continue
            f = f"{e['n']}-{len(pages) + 1}.webp"
            pages.append({"f": f, "w": size[0], "h": size[1]}); srcs.append(p)
            if a.force or not (cdir / f).exists():
                jobs.append((str(p), str(cdir / f)))
        thumb = None
        if srcs:
            thumb = f"images/chapters/{SLUG}/{e['n']}-thumb.webp"
            crop(srcs[1] if len(srcs) > 1 else srcs[0], 4 / 3, 0.0, 480).save(PUB / thumb, "WEBP", quality=80, method=6)
        chapters.append({"n": e["n"], "title": e["title"], "en": e["en"], "translator": e["translator"],
                         "source": e["source"], "thumb": thumb, "pages": pages})
    with ProcessPoolExecutor() as ex:
        list(ex.map(to_webp, jobs, chunksize=8))

    cov = crop(orig / f"ep{COVER[0]}" / f"{COVER[1]}.jpg", 3 / 4, COVER[2])
    cov.save(PUB / "images" / "covers" / f"{SLUG}.webp", "WEBP", quality=Q, method=6)
    for w in (400, 800):
        cov.resize((w, round(w * 4 / 3)), Image.LANCZOS).save(PUB / "images" / "covers" / f"{SLUG}-{w}w.webp", "WEBP", quality=Q, method=6)
    crop(orig / f"ep{BANNER[0]}" / f"{BANNER[1]}.jpg", 16 / 7, BANNER[2], 1600).save(PUB / "images" / "banners" / f"{SLUG}.webp", "WEBP", quality=80, method=6)
    for n, (pg, y) in SLIDE_BANNERS.items():
        src = orig / f"ep{n:02d}" / f"{pg}.jpg"
        if src.exists():
            crop(src, 16 / 7, y, 1600).save(PUB / "images" / "banners" / f"{SLUG}-{n}.webp", "WEBP", quality=80, method=6)

    s = dict(SERIES, cover=f"images/covers/{SLUG}.webp", coverW=cov.size[0],
             coverSet=[f"images/covers/{SLUG}-400w.webp 400w", f"images/covers/{SLUG}-800w.webp 800w", f"images/covers/{SLUG}.webp {cov.size[0]}w"],
             banner=f"images/banners/{SLUG}.webp", chapters=chapters)
    (PUB / "data" / "library.json").write_text(json.dumps({"series": [s]}, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
    print(f"chapters {len(chapters)}  pages {sum(len(c['pages']) for c in chapters)}  encoded {len(jobs)}  skipped {len(skipped)}")
    for p in skipped:
        print("  skipped (not a real page):", p)

if __name__ == "__main__":
    main()
