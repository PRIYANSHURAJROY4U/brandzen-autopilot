// BrandZen carousel / single-post generator.
// Usage: node tools/make-carousel.mjs <spec.json> <outDir>
// Spec: { "slides": [ {type, ...}, ... ] }  (1 slide = single image post)
// Slide types and fields (title/lead: wrap words in *stars* for the saffron serif italic):
//   cover     { kicker, title, lead }
//   statement { kicker, title, lead }                     (also the Sunday question post)
//   list      { kicker, title, items: [{h, p}] x2-4, start? }  (start = first number, to continue a list across slides)
//   steps     { kicker, title, items: [{h, p}] x2-4 }
//   versus    { kicker, title, rows: [[left, right]] x2-5, lead? }
//   pills     { kicker, title, pills: [string] x3-9, on?: [index], lead? }
//   cta       { kicker, title, lead, button, sub }
// Every slide also takes optional "label" (top-right text).
import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
// Playwright: the laptop kit if present, else this repo's own node_modules (GitHub Actions).
const KIT = 'D:/Claude-Projects/.claude/kit/package.json';
const require = createRequire(fs.existsSync(KIT) ? KIT : import.meta.url);
const { chromium } = require('playwright');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , specPath, outDir] = process.argv;
if (!specPath || !outDir) { console.error('usage: make-carousel.mjs <spec.json> <outDir>'); process.exit(1); }
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
const slides = spec.slides || [];
const LIMITS = { kicker: 40, title: 60, lead: 140, h: 40, p: 110, pill: 28, row: 34, button: 30, sub: 60 };
const errs = [];
const chk = (s, k, where) => { if (s && String(s).replace(/\*/g, '').length > LIMITS[k]) errs.push(`${where}: ${k} too long (${String(s).length} > ${LIMITS[k]}): "${s}"`); };
if (slides.length < 1 || slides.length > 10) errs.push(`need 1-10 slides, got ${slides.length}`);
slides.forEach((s, i) => {
  const w = `slide ${i + 1} (${s.type})`;
  if (!['cover', 'statement', 'list', 'steps', 'versus', 'pills', 'cta'].includes(s.type)) errs.push(`${w}: unknown type`);
  chk(s.kicker, 'kicker', w); chk(s.title, 'title', w); chk(s.lead, 'lead', w); chk(s.button, 'button', w); chk(s.sub, 'sub', w);
  (s.items || []).forEach(it => { chk(it.h, 'h', w); chk(it.p, 'p', w); });
  if ((s.type === 'list' || s.type === 'steps') && !((s.items || []).length >= 2 && s.items.length <= 4)) errs.push(`${w}: needs 2-4 items`);
  (s.pills || []).forEach(p => chk(p, 'pill', w));
  (s.rows || []).forEach(r => { chk(r[0], 'row', w); chk(r[1], 'row', w); });
});
if (errs.length) { console.error('SPEC ERRORS:\n' + errs.join('\n')); process.exit(2); }

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const rich = s => esc(s).replace(/\*([^*]+)\*/g, '<span class="serif">$1</span>').replace(/\n/g, '<br>');
const css = fs.readFileSync(`${ROOT}/carousel/launch.html`, 'utf8').match(/<style>([\s\S]*?)<\/style>/)[1];
const mark = fs.readFileSync(`${ROOT}/logo/brandzen-mark.svg`, 'utf8').split('\n').slice(1).join('\n').replace(/<\/svg>\s*$/, '');
const n = slides.length;
const pad = i => String(i).padStart(2, '0');

const body = slides.map((s, i) => {
  const last = i === n - 1, single = n === 1;
  const top = `<div class="top"><b>Brand<i>Zen</i></b><span>${esc(s.label || '@brandzen4u')}</span></div>`;
  const foot = single
    ? `<div class="foot"><span>@brandzen4u</span><span>Brand · Sell · Grow</span></div>`
    : `<div class="foot"><span>${pad(i + 1)} / ${pad(n)}</span>${last ? '<span>Brand · Sell · Grow</span>' : '<span class="sw">Swipe →</span>'}</div>`;
  const k = s.kicker ? `<div class="k">${esc(s.kicker)}</div>` : '';
  const lead = s.lead ? `<p class="lead">${rich(s.lead)}</p>` : '';
  let inner = '', cls = 'slide c';
  switch (s.type) {
    case 'cover':
      cls = 'slide';
      inner = `${k}<h1>${rich(s.title)}</h1>${lead}<svg class="enso" viewBox="0 0 1000 1000">${mark}</svg>`; break;
    case 'statement':
      inner = `<svg class="enso" style="opacity:.16;right:-260px;bottom:-330px;width:760px;height:760px;z-index:0" viewBox="0 0 1000 1000">${mark}</svg><div style="position:relative;z-index:1">${k}<h1>${rich(s.title)}</h1>${lead.replace('class="lead"', 'class="lead" style="max-width:780px"')}</div>`; break;
    case 'list':
      inner = `${k}<h2>${rich(s.title)}</h2><div class="list">${s.items.map((it, j) => `<div class="it"><div class="n">${pad(j + (s.start || 1))}</div><div><h3>${esc(it.h)}</h3><p>${esc(it.p)}</p></div></div>`).join('')}</div>${lead}`; break;
    case 'steps':
      inner = `${k}<h2>${rich(s.title)}</h2><div class="steps">${s.items.map((it, j) => `<div class="st"><div class="d">${j + 1}</div><div><h3>${esc(it.h)}</h3><p>${esc(it.p)}</p></div></div>`).join('')}</div>`; break;
    case 'versus':
      inner = `${k}<h2>${rich(s.title)}</h2><div class="vs">${s.rows.map(r => `<div class="row"><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}</div>${lead}`; break;
    case 'pills':
      inner = `${k}<h2>${rich(s.title)}</h2><div style="margin-top:56px">${s.pills.map((p, j) => `<span class="pill${(s.on || []).includes(j) ? ' on' : ''}">${esc(p)}</span>`).join('')}</div>${lead}`; break;
    case 'cta':
      cls = 'slide';
      inner = `${k}<h2>${rich(s.title)}</h2>${lead}<svg class="enso" style="right:-120px;bottom:300px;width:560px;height:560px;opacity:.5" viewBox="0 0 1000 1000">${mark}</svg><div class="cta"><h3>${esc(s.button)}</h3><p>${esc(s.sub || 'Follow @brandzen4u for daily growth tips.')}</p></div>`; break;
  }
  return `<section class="${cls}">${top}${inner}${foot}</section>`;
}).join('\n');

const html = `<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@400;500;600;700;800&family=Instrument+Serif:ital@1&display=swap" rel="stylesheet">
<style>${css}</style></head><body>${body}</body></html>`;

fs.mkdirSync(outDir, { recursive: true });
const htmlPath = path.resolve(outDir, 'slides.html');
fs.writeFileSync(htmlPath, html);
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1080, height: 1350 } });
await p.goto(pathToFileURL(htmlPath).href);
await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(600);
// overflow check: content must stay inside the slide and clear of header/footer
const over = await p.$$eval('section.slide', els => els.map((el, i) => {
  const r = el.getBoundingClientRect(); const bad = [];
  el.querySelectorAll('h1,h2,.list,.vs,.steps,.lead,.cta,.pill').forEach(c => {
    const q = c.getBoundingClientRect();
    if (q.top < r.top + 95 || q.bottom > r.bottom - 95 || q.right > r.right - 40) bad.push(c.className || c.tagName);
  });
  return bad.length ? `slide ${i + 1}: overflows (${[...new Set(bad)].join(', ')})` : null;
}).filter(Boolean));
const els = await p.$$('section.slide');
const files = [];
for (let i = 0; i < els.length; i++) {
  const f = path.join(outDir, `slide-${pad(i + 1)}.png`);
  await els[i].screenshot({ path: f }); files.push(f);
}
// contact sheet for review
await p.setViewportSize({ width: 1800, height: 900 });
const sheet = path.resolve(outDir, 'check.html');
fs.writeFileSync(sheet, `<body style="margin:0;background:#000;display:flex;flex-wrap:wrap">${files.map(f => `<img src="${path.basename(f)}" style="width:360px;height:450px">`).join('')}</body>`);
await p.goto(pathToFileURL(sheet).href);
await p.waitForTimeout(300);
await p.screenshot({ path: path.join(outDir, 'check.png'), fullPage: true });
await b.close();
console.log(files.join('\n'));
console.log(`Check sheet: ${path.join(outDir, 'check.png')}`);
if (over.length) { console.error('LAYOUT WARNINGS:\n' + over.join('\n')); process.exit(3); }
