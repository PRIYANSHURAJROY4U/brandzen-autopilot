// Publish a day's reviewed BrandZen post through the Instagram API (Instagram Login).
// Usage: node scripts/publish.mjs [date] [--dry-run | --check]  (--check: token and permission only)
// Env: IG_ACCESS_TOKEN (long-lived Instagram user token), optional IG_API_VERSION, PAGES_BASE.
import fs from "node:fs";
import path from "node:path";
import { ROOT, pickDate, readPost, writePost, mediaUrls, readHookClip, updateLog, output } from "./lib.mjs";

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const date = pickDate(args.find((a) => !a.startsWith("--")));
const token = process.env.IG_ACCESS_TOKEN?.trim();
// Instagram-login tokens (IGAA...) use graph.instagram.com; Facebook/unified-login tokens (EAA...) use
// graph.facebook.com with the Instagram account id in IG_USER_ID.
const FB = token?.startsWith("EAA");
const API = `https://graph.${FB ? "facebook" : "instagram"}.com/${process.env.IG_API_VERSION || "v24.0"}`;
const config = JSON.parse(fs.readFileSync(path.join(ROOT, "brand", "config.json"), "utf8"));
const handle = config.handle.replace(/^@/, "").toLowerCase();

const done = (result, message) => {
  console.log(message);
  output("result", result);
  output("message", message);
  process.exit(0);
};
const fail = (message) => {
  console.error(message);
  output("result", "failed");
  output("message", message);
  process.exit(1);
};

if (!token) done("skipped", "IG_ACCESS_TOKEN is not set: cloud publishing is off, nothing posted.");

// Instagram sometimes answers "An unknown error has occurred" (code 1/2, is_transient). Reads and container
// creation are safe to repeat, so they retry up to 4 times; media_publish never repeats (the dedupe step
// on the next run catches a publish that went through).
async function api(method, p, params = {}) {
  const body = new URLSearchParams({ ...params, access_token: token });
  const safe = method === "GET" || /\/media$/.test(p);
  for (let i = 1; ; i++) {
    let json = {}, res = null, netErr = null;
    try {
      res = method === "GET" ? await fetch(`${API}/${p}?${body}`) : await fetch(`${API}/${p}`, { method, body });
      json = await res.json().catch(() => ({}));
    } catch (e) {
      netErr = e;
    }
    if (!netErr && res.ok && !json.error) return json;
    const e = json.error;
    const transient = netErr || e?.is_transient || [1, 2, 4, 17, 341].includes(e?.code) || (res && res.status >= 500);
    const msg = `${method} ${p}: ${netErr?.message ?? e?.message ?? res.status}${e?.code ? ` (code ${e.code})` : ""}`;
    if (!safe || !transient || i >= 4) throw new Error(msg);
    console.log(`${msg}, retrying in ${20 * i} s (try ${i + 1} of 4)`);
    await new Promise((r) => setTimeout(r, 20e3 * i));
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitReady(id, label) {
  for (let i = 0; i < 90; i++) {
    const { status_code, status } = await api("GET", id, { fields: "status_code,status" });
    if (status_code === "FINISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error(`${label} container ${status_code}: ${status ?? ""}`);
    await sleep(10e3);
  }
  throw new Error(`${label} container not ready after 15 minutes`);
}

try {
  // 1. Right account?
  if (FB && !process.env.IG_USER_ID) fail("Facebook-type token: set the IG_USER_ID repo variable to the @brandzen4u Instagram account id.");
  const me = FB ? await api("GET", process.env.IG_USER_ID.trim(), { fields: "id,username" }) : await api("GET", "me", { fields: "user_id,username" });
  if (me.username?.toLowerCase() !== handle) fail(`Token belongs to @${me.username}, not @${handle}. Nothing posted.`);
  const uid = FB ? me.id : (me.user_id ?? me.id);
  if (args.includes("--check")) {
    const lim = await api("GET", `${uid}/content_publishing_limit`, { fields: "quota_usage,config" });
    done("check", `Instagram token OK: @${me.username}, publishing allowed (${lim.data?.[0]?.quota_usage ?? 0} of ${lim.data?.[0]?.config?.quota_total ?? "?"} posts used in 24 h). Nothing posted.`);
  }
  const post = readPost(date);
  if (!post) done("none", `No BrandZen post was made for ${date}, nothing posted.`);
  if (post.status === "posted") done("posted-already", `Already posted: ${post.link}`);
  // --force (owner said "post" on Telegram): a held post that passed review may go out now.
  if (args.includes("--force") && ["held", "awaiting-approval"].includes(post.status)) post.status = "ready";
  if (post.status !== "ready") done("held", `BrandZen ${date} not posted: status is "${post.status}".`);
  if (post.review?.verdict !== "PASS") done("held", `BrandZen ${date} not posted: no reviewer PASS.`);
  // Second checker, voice only (owner, 2026-12-29): a reel with a voiceover needs its PASS too,
  // unless the owner listened and said "post" on Telegram (--force).
  if (!args.includes("--force") && post.type === "reel" && post.voice !== "none" && post.voiceReview?.verdict !== "PASS")
    done("held", `BrandZen ${date} not posted: no voice checker PASS (${post.voiceReview?.verdict ?? "not checked"}).`);

  // 2. Never post twice: is the hook already on the profile?
  const firstLine = post.caption.split("\n")[0].trim();
  const recent = await api("GET", `${uid}/media`, { fields: "caption,permalink,timestamp", limit: "8" });
  const dupe = recent.data?.find((m) => (m.caption ?? "").split("\n")[0].trim() === firstLine);
  if (dupe) {
    Object.assign(post, { status: "posted", link: dupe.permalink, postedAt: dupe.timestamp });
    writePost(date, post);
    updateLog(date, "posted", dupe.permalink, post);
    done("posted-already", `Already on Instagram, marked posted: ${dupe.permalink}`);
  }

  // 3. Media must be live on GitHub Pages.
  const urls = mediaUrls(date, post);
  for (const u of urls) {
    const r = await fetch(u, { method: "HEAD" });
    const type = r.headers.get("content-type") ?? "";
    if (!r.ok || !/^(image\/jpeg|video\/mp4)/.test(type)) fail(`Media not reachable (${r.status} ${type}): ${u}`);
  }
  if (dry) done("dry-run", `Dry run OK for @${me.username}: ${post.type}, ${urls.length} file(s), all reachable. Nothing posted.`);

  // 4. Containers.
  let creation;
  const coverMs = post.coverMs ?? readHookClip(date)?.coverMs;
  if (post.type === "reel") {
    creation = (await api("POST", `${uid}/media`, { media_type: "REELS", video_url: urls[0], caption: post.caption, share_to_feed: "true", ...(coverMs ? { thumb_offset: String(coverMs) } : {}) })).id;
    await waitReady(creation, "Reel");
  } else if (urls.length === 1) {
    creation = (await api("POST", `${uid}/media`, { image_url: urls[0], caption: post.caption })).id;
    await waitReady(creation, "Image");
  } else {
    const children = [];
    for (const u of urls) children.push((await api("POST", `${uid}/media`, { image_url: u, is_carousel_item: "true" })).id);
    for (const c of children) await waitReady(c, "Slide");
    creation = (await api("POST", `${uid}/media`, { media_type: "CAROUSEL", children: children.join(","), caption: post.caption })).id;
    await waitReady(creation, "Carousel");
  }

  // 5. Publish and record.
  const { id } = await api("POST", `${uid}/media_publish`, { creation_id: creation });
  const { permalink } = await api("GET", id, { fields: "permalink" });
  Object.assign(post, { status: "posted", link: permalink, mediaId: id, postedAt: new Date().toISOString() });
  writePost(date, post);
  updateLog(date, "posted", permalink, post);
  output("link", permalink);
  done("posted", `BrandZen ${post.type} is live: "${post.hook}" ${permalink}`);
} catch (e) {
  fail(`BrandZen ${date} NOT published: ${e.message}`);
}
