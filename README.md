# Ray

Ray is a free comic reading site in Bahasa Indonesia. It only hosts comics whose licence allows republishing.

It is a static site (`public/`) served by an assets-only Cloudflare Worker (`wrangler.jsonc`). Workers Builds deploys it on every push.

## Layout

```
public/
  index.html, style.css, app.js     the site (hash routes: #/, #/komik/<id>, #/baca/<id>/<bab>, #/cari/<q>)
  _headers                          cache rules: images for a year, data for 5 minutes
  data/library.json                 series, chapters, page sizes (made by tools/update_comics.py)
  data/featured.json                home slider picks (edit by hand)
  images/covers/<slug>.webp         cover, plus -400w and -800w
  images/banners/<slug>[-<bab>].webp  wide banners for the slider and series pages
  images/chapters/<slug>/<bab>-<n>.webp      page n of chapter <bab>, in reading order
  images/chapters/<slug>/<bab>-thumb.webp    480x360 card image
```

Images are converted to WebP and resized before they are committed. Ray does not use Cloudflare Images.

## Cloudflare rules (free plan)

- Keep the Worker assets-only. Don't add `run_worker_first` for image paths, and don't enable Workers caching. Either one turns image requests into Worker requests, and the free plan allows 100,000 Worker requests a day.
- Each deployed version allows up to 20,000 files of at most 25 MiB each. Keep the repo under about 1 GB; it is about 80 MB now.

## Local preview

```
python -m http.server 8787 --directory public
```

Then open http://localhost:8787.

## Updating the comics

```
pip install pillow
python tools/update_comics.py --originals "<a folder outside the repo>"
```

It downloads any new Indonesian Pepper&Carrot pages, converts them to WebP and rewrites `data/library.json`. See `CLAUDE.md` for the full project notes.

## Comic credits and licence

**Pepper&Carrot** is by David Revoy (https://www.peppercarrot.com) and licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Indonesian translations are by
Bonaventura Aditya Perdana, Aldrian Obaja Muis, Reinaldo Calvin, Dika Michio and Efsan Simanjuntak; each chapter's translator is in `data/library.json`.

Ray converts each page to WebP without changing its content. Covers, banners and thumbnails are only cropped and resized. Every chapter in the reader shows its credits and licence.
