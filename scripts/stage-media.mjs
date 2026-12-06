// Copy a day's media into site/q/<date>/ for GitHub Pages (PNG -> JPEG for Instagram),
// plus a small preview page at site/q/<date>/index.html.
// Usage: node scripts/stage-media.mjs [date]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { QUEUE, ROOT, pickDate, readPost, servedName, pagesBase } from "./lib.mjs";

const date = pickDate(process.argv[2]);
const post = readPost(date);
const site = path.join(ROOT, "site");
fs.mkdirSync(site, { recursive: true });
fs.writeFileSync(path.join(site, ".nojekyll"), "");
fs.writeFileSync(path.join(site, "index.html"), `<!doctype html><meta charset="utf-8"><title>BrandZen</title><p>BrandZen media. Latest: <a href="q/${date}/">${date}</a></p>`);
// A Pages deploy replaces the whole site, so carry forward media of other queued posts from the live site.
for (const d of fs.existsSync(QUEUE) ? fs.readdirSync(QUEUE) : []) {
  const other = d !== date && readPost(d);
  if (!other || !["ready", "awaiting-approval"].includes(other.status)) continue;
  const dir = path.join(site, "q", d);
  fs.mkdirSync(dir, { recursive: true });
  for (const name of [...other.files.map(servedName), "check.png", "index.html"]) {
    const res = await fetch(`${pagesBase()}/q/${d}/${name}`);
    if (res.ok) fs.writeFileSync(path.join(dir, name), Buffer.from(await res.arrayBuffer()));
    else console.log(`Could not carry forward ${d}/${name} (${res.status})`);
  }
}
if (!post) {
  console.log(`No post.json for ${date}; staged the site without it.`);
  process.exit(0);
}
const dir = path.join(site, "q", date);
fs.mkdirSync(dir, { recursive: true });
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
const tags = [];
for (const f of post.files) {
  const src = path.join(QUEUE, date, path.basename(f));
  const out = path.join(dir, servedName(f));
  if (!fs.existsSync(src)) throw new Error(`Missing media file ${src}`);
  if (/\.png$/i.test(src)) execFileSync("ffmpeg", ["-y", "-v", "error", "-i", src, "-q:v", "2", out]);
  else fs.copyFileSync(src, out);
  const name = path.basename(out);
  tags.push(/\.mp4$/i.test(name) ? `<video src="${name}" controls playsinline style="width:100%"></video>` : `<img src="${name}" style="width:100%">`);
}
const check = path.join(QUEUE, date, "check.png");
if (fs.existsSync(check)) fs.copyFileSync(check, path.join(dir, "check.png"));
fs.writeFileSync(
  path.join(dir, "index.html"),
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>BrandZen ${date}</title>
<body style="margin:0 auto;max-width:540px;font:15px system-ui;background:#0B0A12;color:#F5F1E8;padding:12px">
<h3>${esc(post.type)} · ${date} · ${esc(post.status)}${post.review ? ` · review ${post.review.score}/10` : ""}</h3>
${tags.join("\n")}
<pre style="white-space:pre-wrap">${esc(post.caption)}</pre></body>`,
);
console.log(`Staged ${post.files.length} file(s): ${pagesBase()}/q/${date}/`);
