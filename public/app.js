/* Ray: static comic reader. Data: data/library.json. Routes use the URL hash:
   #/  #/daftar  #/riwayat  #/cari/<q>  #/komik/<id>  #/baca/<id>/<bab> */
(() => {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/&/g, ' dan ').replace(/[^a-z0-9]+/g, ' ').trim();
const pad = n => String(n).padStart(2, '0');
const S = {
  get(k, d) { try { const v = localStorage.getItem('ray:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('ray:' + k, JSON.stringify(v)); } catch (e) {} }
};
const app = $('#app'), q = $('#q'), sr = $('#sr'), toastEl = $('#toast');
let LIB = null, FEAT = null, IDX = [], clean = [];
const BY = {};
const asset = (s, f) => f;                                    // library.json holds paths under images/
const pageSrc = (s, c, f) => `images/chapters/${s.id}/${f}`;
const coverImg = (s, cls, sizes) => `<img${cls ? ` class="${cls}"` : ''} src="${s.cover}" srcset="${(s.coverSet || []).join(', ')}" sizes="${sizes}" alt="Sampul ${esc(s.title)}" width="${s.coverW || 600}" height="${Math.round((s.coverW || 600) * 4 / 3)}" loading="lazy">`;
const setTitle = t => { document.title = t; };
let tt = 0;
const toast = m => { toastEl.textContent = m; toastEl.hidden = false; clearTimeout(tt); tt = setTimeout(() => toastEl.hidden = true, 2600); };
const isRead = (s, n) => (S.get('read', {})[s.id] || []).includes(n);
function markRead(s, n) { const r = S.get('read', {}); const l = r[s.id] || []; if (!l.includes(n)) { l.push(n); r[s.id] = l; S.set('read', r); } }

// image fade-in for every <img> on the site
document.addEventListener('load', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);
document.addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.classList.add('ok'); }, true);

/* ---------- search ---------- */
function buildIdx() {
  IDX = [];
  for (const s of LIB.series) {
    IDX.push({ s, text: norm(`${s.title} ${s.alt} ${s.author} ${s.genres.join(' ')}`) });
    for (const c of s.chapters) IDX.push({ s, c, text: norm(`${s.title} ${s.alt} bab ${c.n} episode ${c.n} chapter ${c.n} ${c.title} ${c.en}`) });
  }
}
function find(raw, limit = 60) {
  const nq = norm(raw);
  if (!nq) return [];
  const toks = nq.split(' ');
  const m = nq.match(/^(?:bab|ep|episode|chapter|ch)?\s*(\d+)$/);
  const num = m ? +m[1] : null;
  const out = [];
  for (const it of IDX) {
    if (it.c && num != null && it.c.n === num) { out.push({ it, sc: 0 }); continue; }
    if (!toks.every(t => it.text.includes(t))) continue;
    let sc = it.c ? 3 : 1;
    if (norm(it.c ? it.c.title : it.s.title).startsWith(nq)) sc -= .5;
    out.push({ it, sc });
  }
  return out.sort((a, b) => a.sc - b.sc || (a.it.c?.n ?? 0) - (b.it.c?.n ?? 0)).slice(0, limit).map(r => r.it);
}
function hl(text, raw) {
  let h = esc(text);
  for (const t of norm(raw).split(' ').filter(t => t.length > 1 && t !== 'dan' && t !== 'amp')) h = h.replace(new RegExp(`(${t})`, 'gi'), '<mark>$1</mark>');
  return h;
}
const hrefOf = it => it.c ? (it.c.pages.length ? `#/baca/${it.s.id}/${it.c.n}` : `#/komik/${it.s.id}`) : `#/komik/${it.s.id}`;
function srRow(it, raw) {
  if (!it.c) return `<a href="${hrefOf(it)}" role="option"><img class="tall" src="${(it.s.coverSet || [])[0]?.split(' ')[0] || it.s.cover}" alt=""><div><b>${hl(it.s.title, raw)}</b><span>Komik · ${it.s.av.length} bab · ${esc(it.s.author)}</span></div></a>`;
  const c = it.c;
  return `<a href="${hrefOf(it)}" role="option">${c.thumb ? `<img src="${asset(it.s, c.thumb)}" alt="">` : '<img alt="">'}<div><b>Bab ${c.n}: ${hl(c.title, raw)}</b><span>${esc(it.s.title)}${c.pages.length ? '' : ' · belum ada versi Indonesia'}</span></div></a>`;
}
let act = -1, sT = 0;
function drop() {
  const v = q.value.trim();
  if (!v || !LIB) { closeDrop(); return; }
  const r = find(v, 7);
  act = -1;
  sr.innerHTML = r.length
    ? r.map(it => srRow(it, v)).join('') + `<a href="#/cari/${encodeURIComponent(v)}"><div><b>Lihat semua hasil untuk “${esc(v)}”</b></div></a>`
    : `<div class="none">Tidak ada judul atau bab yang cocok dengan “${esc(v)}”. Coba kata lain, misalnya “ramuan” atau “bab 5”.</div>`;
  sr.hidden = false; q.setAttribute('aria-expanded', 'true');
}
function closeDrop() { sr.hidden = true; q.setAttribute('aria-expanded', 'false'); act = -1; }
q.addEventListener('input', () => { clearTimeout(sT); sT = setTimeout(drop, 120); });
q.addEventListener('focus', () => { if (q.value.trim()) drop(); });
q.addEventListener('keydown', e => {
  const items = $$('a', sr);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    if (sr.hidden || !items.length) return;
    e.preventDefault();
    act = (act + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items.forEach((a, i) => a.classList.toggle('on', i === act));
    items[act].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Escape') { closeDrop(); q.blur(); }
});
$('#sf').addEventListener('submit', e => {
  e.preventDefault();
  const items = $$('a', sr), v = q.value.trim();
  if (!sr.hidden && act >= 0 && items[act]) location.hash = items[act].getAttribute('href');
  else if (v) location.hash = `#/cari/${encodeURIComponent(v)}`;
  closeDrop(); q.blur();
});
sr.addEventListener('click', () => { closeDrop(); q.blur(); });
// the Ray logo always lands on the top of the home page, even when already there
document.addEventListener('click', e => {
  const a = e.target.closest('a.logo');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  if (location.hash === '' || location.hash === '#/' || location.hash === '#') {
    e.preventDefault();
    route();
    scrollTo({ top: 0, behavior: 'smooth' });
  }
});
document.addEventListener('click', e => { if (!e.target.closest('#sf')) closeDrop(); });

/* ---------- shared pieces ---------- */
function hero(s, home) {
  const h = S.get('hist', {})[s.id];
  const first = s.av[0], last = s.av[s.av.length - 1];
  const cont = h && s.av.find(c => c.n === h.n);
  const btns = cont
    ? `<a class="btn pri" href="#/baca/${s.id}/${cont.n}">Lanjut Bab ${cont.n}</a><a class="btn" href="#/baca/${s.id}/${first.n}">Baca dari awal</a>`
    : `<a class="btn pri" href="#/baca/${s.id}/${first.n}">Mulai baca Bab ${first.n}</a><a class="btn" href="#/baca/${s.id}/${last.n}">Bab terbaru (${last.n})</a>`;
  return `<section class="hero"><div class="bg" style="background-image:url('${asset(s, s.banner)}')"></div>
  <div class="wrap">${coverImg(s, 'cov', '(max-width: 620px) 120px, 220px').replace(' loading="lazy"', '')}
  <div class="txt"><div class="ttl">${home ? '<p style="margin:0 0 6px;font-weight:700;color:var(--acc2)">Komik pilihan</p>' : ''}<h1>${esc(s.title)}</h1>
  <p class="meta">${esc(s.author)} · ${s.av.length} bab · ${esc(s.status)}</p><div class="chips">${s.genres.map(g => `<span>${esc(g)}</span>`).join('')}</div></div>
  <p class="lead">${esc(s.synopsis)}</p><div class="acts">${btns}${home ? `<a class="btn" href="#/komik/${s.id}">Daftar bab</a>` : ''}</div></div></div></section>`;
}
function chCard({ s, c }) {
  if (!c.pages.length) return `<a class="cc na" href="${esc(c.source)}" target="_blank" rel="noopener"><div class="im"><span class="n">Bab ${c.n}</span></div><b>${esc(c.title)}</b><span>Belum ada versi Indonesia</span></a>`;
  return `<a class="cc" href="#/baca/${s.id}/${c.n}"><div class="im"><img loading="lazy" src="${asset(s, c.thumb)}" alt="" width="480" height="360"><span class="n">Bab ${c.n}</span>${isRead(s, c.n) ? '<span class="rd">Dibaca</span>' : ''}</div><b>${esc(c.title)}</b><span>${esc(s.title)} · ${c.pages.length} halaman</span></a>`;
}
function chRow(s, c, raw) {
  const h = S.get('hist', {})[s.id];
  const na = !c.pages.length, rd = isRead(s, c.n), cur = h && h.n === c.n;
  const tag = na ? '<span class="tag">Belum ada</span>' : cur ? '<span class="tag">Terakhir dibaca</span>' : rd ? '<span class="tag">Dibaca</span>' : '';
  const t = raw ? hl(c.title, raw) : esc(c.title);
  return `<a class="ch${rd ? ' read' : ''}${cur ? ' cur' : ''}${na ? ' na' : ''}" href="${na ? esc(c.source) : `#/baca/${s.id}/${c.n}`}"${na ? ' target="_blank" rel="noopener"' : ''}>
  ${c.thumb ? `<img loading="lazy" src="${asset(s, c.thumb)}" alt="">` : '<img alt="" style="visibility:hidden">'}
  <div><b>Bab ${c.n}: ${t}</b><span>${na ? 'Buka di situs resmi (Bahasa Inggris)' : `${c.pages.length} halaman · Terjemahan: ${esc(c.translator || '-')}`}</span></div>${tag}</a>`;
}
function contRow() {
  const h = S.get('hist', {});
  const l = Object.entries(h).filter(([id, v]) => BY[id] && BY[id].av.some(c => c.n === v.n)).sort((a, b) => b[1].at - a[1].at);
  if (!l.length) return '';
  return `<section class="sec wrap" style="padding-bottom:0"><div class="sh"><h2>Lanjutkan membaca</h2><a href="#/riwayat">Riwayat</a></div><div class="cont scroll">${l.map(([id, v]) => {
    const s = BY[id], c = s.av.find(x => x.n === v.n), pct = Math.round((v.page + 1) / c.pages.length * 100);
    return `<a href="#/baca/${id}/${c.n}"><img src="${asset(s, c.thumb)}" alt=""><div><b>${esc(s.title)} · Bab ${c.n}</b><span>Halaman ${v.page + 1} dari ${c.pages.length}</span><div class="bar2"><i style="width:${pct}%"></i></div></div></a>`;
  }).join('')}</div></section>`;
}

/* ---------- views ---------- */
// main menu: featured slider, update cards per comic, all new chapters, sidebar with genres and the comic list
const smallCover = s => (s.coverSet || [])[0]?.split(' ')[0] || s.cover;
const allGenres = () => [...new Set(LIB.series.flatMap(s => s.genres))];
function slider(slides) {
  return `<section class="slider" aria-roledescription="carousel" aria-label="Sorotan">
  <div class="slides" id="slides" tabindex="0">${slides.map((x, i) => {
    const s = BY[x.series], c = x.chapter ? s.av.find(v => v.n === x.chapter) : null;
    const go = c ? `#/baca/${s.id}/${c.n}` : `#/baca/${s.id}/${s.av[0].n}`;
    return `<article class="slide" aria-roledescription="slide" aria-label="${i + 1} dari ${slides.length}">
      <div class="bg" style="background-image:url('${esc(x.banner || s.banner)}')"></div>
      <div class="wrap"><a class="scov" href="#/komik/${s.id}" tabindex="-1" aria-hidden="true">${coverImg(s, '', '160px')}</a>
      <div class="stx"><span class="stag">${esc(x.tag || 'Pilihan')}</span><h2>${c ? `Bab ${c.n}: ${esc(c.title)}` : esc(s.title)}</h2>
      <p class="sser">${c ? `${esc(s.title)} · ` : ''}${s.genres.slice(0, 3).map(esc).join(' · ')}</p>
      <p class="stext">${esc(x.text || s.synopsis)}</p>
      <div class="acts"><a class="btn pri" href="${go}">${c ? `Baca Bab ${c.n}` : 'Mulai baca'}</a><a class="btn" href="#/komik/${s.id}">Detail komik</a></div></div></div></article>`;
  }).join('')}</div>
  ${slides.length > 1 ? `<button class="snav prev" id="sprev" type="button" aria-label="Sorotan sebelumnya">‹</button><button class="snav next" id="snext" type="button" aria-label="Sorotan berikutnya">›</button>
  <div class="dots" id="dots">${slides.map((_, i) => `<button type="button" aria-label="Sorotan ${i + 1}"${i ? '' : ' aria-current="true"'}></button>`).join('')}</div>` : ''}</section>`;
}
function initSlider() {
  const box = $('#slides'), dots = $$('#dots button'), n = box ? box.children.length : 0;
  if (n < 2) return;
  let i = 0, t = 0;
  const go = k => { i = (k + n) % n; box.scrollTo({ left: box.clientWidth * i, behavior: 'smooth' }); };
  const onS = () => { i = Math.round(box.scrollLeft / box.clientWidth); dots.forEach((d, j) => j === i ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current')); };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const play = () => { clearInterval(t); if (!still) t = setInterval(() => { if (!document.hidden) go(i + 1); }, 6000); };
  box.addEventListener('scroll', onS, { passive: true });
  box.addEventListener('pointerdown', () => clearInterval(t));
  box.addEventListener('mouseenter', () => clearInterval(t));
  box.addEventListener('mouseleave', play);
  box.addEventListener('keydown', e => { if (e.key === 'ArrowRight') { go(i + 1); play(); } if (e.key === 'ArrowLeft') { go(i - 1); play(); } });
  $('#sprev').onclick = () => { go(i - 1); play(); };
  $('#snext').onclick = () => { go(i + 1); play(); };
  dots.forEach((d, j) => { d.onclick = () => { go(j); play(); }; });
  play();
  clean.push(() => clearInterval(t));
}
function upCard(s) {
  const latest = s.av.slice(-3).reverse();
  return `<article class="up"><a class="upc" href="#/komik/${s.id}" tabindex="-1" aria-hidden="true">${coverImg(s, '', '110px')}</a>
  <div class="upb"><a class="upt" href="#/komik/${s.id}">${esc(s.title)}</a><span class="upm">${esc(s.type)} · ${esc(s.status)} · ${s.av.length} bab</span>
  <div class="upl">${latest.map((c, i) => `<a href="#/baca/${s.id}/${c.n}"><b>Bab ${c.n}</b><span>${esc(c.title)}</span>${i === 0 ? '<i>Terbaru</i>' : ''}${isRead(s, c.n) ? '<em>Dibaca</em>' : ''}</a>`).join('')}</div></div></article>`;
}
function home() {
  setTitle('Ray · Baca Komik Gratis Bahasa Indonesia');
  let slides = ((FEAT && FEAT.slides) || []).filter(x => BY[x.series] && (!x.chapter || BY[x.series].av.some(c => c.n === x.chapter)));
  if (!slides.length) slides = LIB.series.map(s => ({ series: s.id, tag: 'Komik pilihan' }));
  const ups = LIB.series.slice().sort((a, b) => b.av.length - a.av.length);
  app.innerHTML = `${slider(slides)}${contRow()}
  <div class="wrap homeg sec">
    <div class="mainc">
      <section><div class="sh"><h2>Update terbaru</h2><a href="#/daftar">Daftar komik</a></div><div class="ups">${ups.map(upCard).join('')}</div></section>
      <section class="sec" style="padding-bottom:0"><div class="sh"><h2>Semua bab terbaru</h2></div>
      <div class="grid" id="feed"></div><p class="more" id="fmore"></p><div id="sent" style="height:1px"></div></section>
    </div>
    <aside class="side">
      <section class="box"><h3>Genre</h3><div class="gchips">${allGenres().map(g => `<a href="#/genre/${encodeURIComponent(g)}">${esc(g)}</a>`).join('')}</div></section>
      <section class="box"><h3>Komik di Ray</h3>${LIB.series.map((s, i) => `<a class="rk" href="#/komik/${s.id}"><span class="rn">${i + 1}</span><img src="${smallCover(s)}" alt="" loading="lazy"><div><b>${esc(s.title)}</b><span>${s.av.length} bab · ${esc(s.genres.slice(0, 2).join(', '))}</span></div></a>`).join('')}</section>
      <section class="box"><h3>Tentang Ray</h3><p>Ray hanya memuat komik yang lisensinya mengizinkan dibagikan ulang, lengkap dengan nama kreator dan penerjemahnya.</p><a class="btn" href="#/daftar" style="width:100%">Lihat semua komik</a></section>
    </aside>
  </div>`;
  initSlider();
  const list = [];
  for (const x of LIB.series) for (const c of x.chapters) list.push({ s: x, c, key: x.id + ':' + c.n });
  list.sort((a, b) => b.c.n - a.c.n);
  feed(list);
}
// loads the chapter cards 12 at a time; position-based (index of the last card shown), never repeats a card
function feed(list) {
  const box = $('#feed'), more = $('#fmore'), sent = $('#sent'), seen = new Set();
  let i = 0;
  const step = () => {
    if (i >= list.length) return;
    const part = list.slice(i, i + 12); i += part.length;
    box.insertAdjacentHTML('beforeend', part.filter(x => !seen.has(x.key) && seen.add(x.key)).map(chCard).join(''));
    more.textContent = i >= list.length ? `Semua ${list.length} bab sudah tampil.` : 'Gulir untuk memuat bab lainnya…';
    setTimeout(check, 50);
  };
  const check = () => { if (i < list.length && sent.getBoundingClientRect().top < innerHeight + 800) step(); };
  const io = new IntersectionObserver(e => { if (e[0].isIntersecting) step(); }, { rootMargin: '0px 0px 800px 0px' });
  io.observe(sent);
  addEventListener('scroll', check, { passive: true });
  clean.push(() => { io.disconnect(); removeEventListener('scroll', check); });
  step();
}
function list(genre) {
  setTitle(genre ? `Genre ${genre} · Ray` : 'Daftar Komik · Ray');
  const ss = LIB.series.filter(s => !genre || s.genres.includes(genre));
  app.innerHTML = `<section class="sec wrap"><div class="sh"><h2>${genre ? `Genre: ${esc(genre)}` : 'Daftar komik'}</h2><span class="muted">${ss.length} judul</span></div>
  <div class="gchips" style="margin-bottom:22px"><a href="#/daftar"${genre ? '' : ' aria-current="page"'}>Semua</a>${allGenres().map(g => `<a href="#/genre/${encodeURIComponent(g)}"${g === genre ? ' aria-current="page"' : ''}>${esc(g)}</a>`).join('')}</div>
  ${ss.length ? '' : '<p class="muted">Belum ada komik di genre ini.</p>'}
  <div class="sl">${ss.map(s => `<a class="sc" href="#/komik/${s.id}">${coverImg(s, '', '190px')}<b>${esc(s.title)}</b><span>${s.av.length} bab · ${esc(s.genres.slice(0, 2).join(', '))}</span></a>`).join('')}</div>
  <p class="muted" style="margin-top:28px">Ray hanya memuat komik yang lisensinya mengizinkan dibagikan ulang. Judul lain akan ditambahkan bila tersedia.</p></section>`;
}
function series(s) {
  setTitle(`${s.title} · Ray`);
  const trs = [...new Set(s.chapters.map(c => c.translator).filter(Boolean))];
  app.innerHTML = `${hero(s, false)}
  <section class="sec wrap" style="padding-top:8px"><div class="info">
    <div><span>Penulis &amp; ilustrator</span><b>${esc(s.author)}</b></div>
    <div><span>Penerjemah</span><b>${esc(trs.join(', ') || '-')}</b></div>
    <div><span>Status</span><b>${esc(s.status)} · sejak ${s.since}</b></div>
    <div><span>Lisensi</span><b><a href="${esc(s.licenseUrl)}" rel="noopener" style="color:var(--acc2)">${esc(s.license)}</a></b></div>
  </div></section>
  <section class="sec wrap" style="padding-top:0"><div class="sh"><h2>Daftar bab</h2><button id="ordb" type="button"></button></div>
  <div class="cl-tools"><input id="cf" type="search" placeholder="Cari bab: judul atau nomor" aria-label="Cari bab"></div>
  <div class="cl" id="cl"></div>
  <p class="lic" style="margin-top:22px"><b>${esc(s.title)}</b> karya ${esc(s.author)}, <a href="${esc(s.home)}" rel="noopener">peppercarrot.com</a>, dilisensikan <a href="${esc(s.licenseUrl)}" rel="noopener">${esc(s.license)}</a>. Terjemahan Bahasa Indonesia oleh ${esc(trs.join(', '))}. Isi halaman tidak diubah; Ray hanya mengubah formatnya ke WebP agar lebih ringan.</p></section>`;
  let ord = S.get('ord', 'desc'), fq = '';
  const draw = () => {
    const toks = norm(fq).split(' ').filter(Boolean);
    const l = s.chapters.filter(c => !toks.length || String(c.n) === norm(fq) || toks.every(t => norm(`bab ${c.n} ${c.title} ${c.en}`).includes(t)))
      .sort((a, b) => ord === 'desc' ? b.n - a.n : a.n - b.n);
    $('#cl').innerHTML = l.length ? l.map(c => chRow(s, c, fq)).join('') : '<p class="muted">Tidak ada bab yang cocok.</p>';
    $('#ordb').textContent = ord === 'desc' ? 'Urutan: terbaru ↓' : 'Urutan: terlama ↑';
  };
  $('#ordb').onclick = () => { ord = ord === 'desc' ? 'asc' : 'desc'; S.set('ord', ord); draw(); };
  $('#cf').oninput = e => { fq = e.target.value; draw(); };
  draw();
}
function results(raw) {
  setTitle(`Cari “${raw}” · Ray`);
  q.value = raw;
  const r = find(raw, 200), ss = r.filter(x => !x.c), cs = r.filter(x => x.c);
  app.innerHTML = `<section class="sec wrap"><div class="sh"><h2>Hasil untuk “${esc(raw)}”</h2><span class="muted">${r.length} hasil</span></div>
  ${!r.length ? `<div class="empty"><h2>Tidak ditemukan</h2><p>Coba kata lain, misalnya “ramuan”, “sihir” atau nomor bab seperti “12”.</p></div>` : ''}
  ${ss.length ? `<div class="sl" style="margin-bottom:28px">${ss.map(({ s }) => `<a class="sc" href="#/komik/${s.id}">${coverImg(s, '', '190px')}<b>${hl(s.title, raw)}</b><span>${s.av.length} bab</span></a>`).join('')}</div>` : ''}
  ${cs.length ? `<h3 style="margin-bottom:12px">Bab</h3><div class="cl">${cs.map(({ s, c }) => chRow(s, c, raw)).join('')}</div>` : ''}</section>`;
}
function history() {
  setTitle('Riwayat · Ray');
  const h = S.get('hist', {}), rd = S.get('read', {});
  const l = Object.entries(h).filter(([id]) => BY[id]).sort((a, b) => b[1].at - a[1].at);
  app.innerHTML = `<section class="sec wrap"><div class="sh"><h2>Riwayat baca</h2>${l.length ? '<button id="clr" type="button">Hapus riwayat</button>' : ''}</div>
  ${l.length ? `<div class="cl">${l.map(([id, v]) => { const s = BY[id], c = s.chapters.find(x => x.n === v.n); return c ? chRow(s, c) : ''; }).join('')}</div>
  <p class="muted" style="margin-top:16px">${l.map(([id]) => `${esc(BY[id].title)}: ${(rd[id] || []).length} dari ${BY[id].av.length} bab sudah dibaca.`).join(' ')}</p>`
  : '<div class="empty"><h2>Belum ada riwayat</h2><p>Bab yang kamu baca akan muncul di sini.</p><a class="btn pri" href="#/">Mulai membaca</a></div>'}</section>`;
  const b = $('#clr');
  if (b) b.onclick = () => { S.set('hist', {}); S.set('read', {}); toast('Riwayat dihapus'); history(); };
}
function notFound(msg, s, c) {
  setTitle('Tidak ditemukan · Ray');
  app.innerHTML = `<div class="wrap empty"><h2>${esc(msg || 'Halaman tidak ditemukan')}</h2>
  <p>${c && c.source ? `<a href="${esc(c.source)}" rel="noopener" style="color:var(--acc2)">Buka bab ini di situs resmi Pepper&amp;Carrot</a>` : 'Tautan ini mungkin salah atau sudah dipindahkan.'}</p>
  <div class="acts" style="justify-content:center">${s ? `<a class="btn pri" href="#/komik/${s.id}">Daftar bab</a>` : ''}<a class="btn" href="#/">Beranda</a></div></div>`;
}

/* ---------- reader ---------- */
function reader(s, n) {
  const c = s.chapters.find(x => x.n === n);
  if (!c || !c.pages.length) { notFound(c ? `Bab ${n} belum tersedia dalam Bahasa Indonesia` : `Bab ${n} tidak ada`, s, c); return; }
  document.body.classList.add('reading');
  const i = s.av.indexOf(c), prev = s.av[i - 1], next = s.av[i + 1];
  setTitle(`Bab ${n}: ${c.title} · ${s.title} · Ray`);
  const nav = (x, sym, label) => x ? `<a class="ib" href="#/baca/${s.id}/${x.n}" aria-label="${label}" title="${label}">${sym}</a>` : `<span class="ib" aria-disabled="true" aria-label="${label}">${sym}</span>`;
  let wide = S.get('wide', false);
  app.innerHTML = `<div class="rbar" id="rbar"><div class="wrap">
    <a class="logo rlogo" href="#/" aria-label="Ray, beranda" title="Beranda"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 28 L21 4 L24 7 L9 28Z" fill="#ff6a3d"/><path d="M11 28 L25 10 L28 13 L17 28Z" fill="#ffb199"/></svg><span>Ray</span></a>
    <a class="ib" href="#/komik/${s.id}" aria-label="Kembali ke daftar bab" title="Daftar bab">←</a>
    <div class="rt"><b>${esc(s.title)}</b><span>Bab ${n}: ${esc(c.title)}</span></div>
    <select id="chsel" aria-label="Pilih bab">${s.av.map(x => `<option value="${x.n}"${x.n === n ? ' selected' : ''}>Bab ${x.n}</option>`).join('')}</select>
    ${nav(prev, '‹', 'Bab sebelumnya')}${nav(next, '›', 'Bab berikutnya')}</div><div class="prog"><i id="pbar"></i></div></div>
  <div class="pages${wide ? ' wide' : ''}" id="pages">${c.pages.map((p, k) => `<figure class="pg" data-k="${k}" style="aspect-ratio:${p.w}/${p.h}"><img alt="Halaman ${k + 1} dari ${c.pages.length}" width="${p.w}" height="${p.h}" data-src="${pageSrc(s, c, p.f)}" decoding="async"><span class="lbl">Memuat halaman ${k + 1}…</span></figure>`).join('')}</div>
  <section class="endc" id="endc"><h2>Selesai: Bab ${n}</h2>
    <div class="acts">${next ? `<a class="btn pri" href="#/baca/${s.id}/${next.n}">Bab ${next.n}: ${esc(next.title)} →</a>` : '<span class="btn" aria-disabled="true">Ini bab terakhir yang tersedia</span>'}
    ${prev ? `<a class="btn" href="#/baca/${s.id}/${prev.n}">← Bab ${prev.n}</a>` : ''}<a class="btn" href="#/komik/${s.id}">Daftar bab</a></div>
    <p class="lic"><b>${esc(s.title)}</b> Bab ${n}: ${esc(c.title)}. Karya ${esc(s.author)} (<a href="${esc(s.home)}" rel="noopener">peppercarrot.com</a>). Terjemahan Bahasa Indonesia: ${esc(c.translator || '-')}. Lisensi <a href="${esc(s.licenseUrl)}" rel="noopener">${esc(s.license)}</a>. <a href="${esc(c.source)}" rel="noopener">Sumber asli bab ini</a>.</p></section>
  <nav class="rnav" aria-label="Navigasi bab">${nav(prev, '‹', 'Bab sebelumnya')}<button class="ib" id="wd" type="button" aria-label="Ubah lebar halaman" title="Lebar halaman">⇔</button><span class="pn" id="pn">1 / ${c.pages.length}</span><button class="ib" id="totop" type="button" aria-label="Kembali ke atas" title="Ke atas">↑</button>${nav(next, '›', 'Bab berikutnya')}</nav>`;

  const figs = $$('.pg', app), pagesEl = $('#pages'), bar = $('#pbar'), pn = $('#pn'), endc = $('#endc');
  const load = f => {
    const im = f.querySelector('img');
    if (im.getAttribute('src')) return;
    im.onload = () => { f.classList.add('ok'); f.querySelector('.lbl')?.remove(); };
    im.onerror = () => {
      f.querySelector('.lbl')?.remove();
      if (!f.querySelector('.no')) f.insertAdjacentHTML('beforeend', `<div class="no"><span>Halaman ${+f.dataset.k + 1} gagal dimuat.</span><button class="btn" type="button" data-retry>Coba lagi</button></div>`);
    };
    im.src = im.dataset.src;
  };
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { load(e.target); io.unobserve(e.target); } }), { rootMargin: '1600px 0px' });
  figs.forEach(f => io.observe(f));
  figs.slice(0, 2).forEach(load);

  const hist = S.get('hist', {});
  const resume = hist[s.id] && hist[s.id].n === n ? hist[s.id].page : 0;
  let cur = -1, last = 0, saveT = 0, done = false, pre = false;
  const save = () => { const h = S.get('hist', {}); h[s.id] = { n, page: Math.max(cur, 0), at: Date.now() }; S.set('hist', h); };
  const onScroll = () => {
    const y = scrollY, H = document.documentElement.scrollHeight - innerHeight;
    bar.style.width = (H > 0 ? Math.min(100, y / H * 100) : 100) + '%';
    const mid = innerHeight * .4;
    let k = 0;
    for (const f of figs) { const t = f.getBoundingClientRect().top; if (t <= mid) k = +f.dataset.k; else break; }
    if (k !== cur) { cur = k; pn.textContent = `${k + 1} / ${c.pages.length}`; }
    for (const f of figs) if (!f.querySelector('img').getAttribute('src') && f.getBoundingClientRect().top < innerHeight + 1600) load(f);
    if (y > last + 10 && y > 200) document.body.classList.add('bars-off');
    else if (y < last - 10 || y < 200) document.body.classList.remove('bars-off');
    last = y;
    const endIn = endc.getBoundingClientRect().top < innerHeight;
    if (endIn && !done) { done = true; markRead(s, n); document.body.classList.remove('bars-off'); }
    if (!pre && next && cur >= c.pages.length - 3) { pre = true; next.pages.slice(0, 2).forEach(p => { new Image().src = pageSrc(s, next, p.f); }); }
    clearTimeout(saveT); saveT = setTimeout(save, 300);
  };
  const onKey = e => {
    if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' && next) location.hash = `#/baca/${s.id}/${next.n}`;
    if (e.key === 'ArrowLeft' && prev) location.hash = `#/baca/${s.id}/${prev.n}`;
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('keydown', onKey);
  clean.push(() => { io.disconnect(); removeEventListener('scroll', onScroll); removeEventListener('keydown', onKey); clearTimeout(saveT); save(); });

  $('#chsel').onchange = e => { location.hash = `#/baca/${s.id}/${e.target.value}`; };
  $('#totop').onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
  $('#wd').onclick = () => {
    const k = Math.max(cur, 0);
    wide = !wide; S.set('wide', wide); pagesEl.classList.toggle('wide', wide);
    figs[k].scrollIntoView(); toast(wide ? 'Halaman selebar layar' : 'Halaman lebar normal');
  };
  pagesEl.addEventListener('click', e => {
    const r = e.target.closest('[data-retry]');
    if (r) { const f = r.closest('.pg'), im = f.querySelector('img'); r.parentElement.remove(); im.removeAttribute('src'); im.dataset.src = im.dataset.src.split('?')[0] + '?r=' + Date.now(); load(f); return; }
    document.body.classList.toggle('bars-off');
  });

  if (resume > 0 && resume < figs.length) {
    figs.slice(0, resume + 2).forEach(load);
    figs[resume].scrollIntoView();
    toast(`Melanjutkan dari halaman ${resume + 1}`);
  } else scrollTo(0, 0);
  onScroll();
  save();
}

/* ---------- router ---------- */
function route() {
  clean.forEach(f => f()); clean = [];
  closeDrop();
  document.body.classList.remove('reading', 'bars-off');
  let h = '/';
  try { h = decodeURIComponent(location.hash.slice(1)) || '/'; } catch (e) {}
  const p = h.split('/').filter(Boolean);
  const page = p[0] || 'home';
  const navKey = page === 'genre' ? 'daftar' : page;
  $$('[data-nav]').forEach(a => a.dataset.nav === navKey ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (page !== 'cari') q.value = '';
  if (page !== 'baca') scrollTo(0, 0);
  if (page === 'home') home();
  else if (page === 'daftar') list();
  else if (page === 'genre') list(p.slice(1).join('/'));
  else if (page === 'riwayat') history();
  else if (page === 'cari') results(p.slice(1).join('/'));
  else if (page === 'komik' && BY[p[1]]) series(BY[p[1]]);
  else if (page === 'baca' && BY[p[1]]) reader(BY[p[1]], +p[2]);
  else notFound();
}

async function boot() {
  try {
    const [r, f] = await Promise.all([
      fetch('data/library.json', { cache: 'no-cache' }),
      fetch('data/featured.json', { cache: 'no-cache' }).catch(() => null)   // slider picks; optional
    ]);
    if (!r.ok) throw new Error(r.status);
    LIB = await r.json();
    try { if (f && f.ok) FEAT = await f.json(); } catch (e) { FEAT = null; }
  } catch (e) {
    app.innerHTML = '<div class="wrap empty"><h2>Gagal memuat Ray</h2><p>Periksa koneksi internet lalu coba lagi.</p><button class="btn pri" type="button" id="rl">Coba lagi</button></div>';
    $('#rl').onclick = () => location.reload();
    return;
  }
  for (const s of LIB.series) { s.av = s.chapters.filter(c => c.pages.length).sort((a, b) => a.n - b.n); BY[s.id] = s; }
  buildIdx();
  addEventListener('hashchange', route);
  route();
}
boot();
})();
