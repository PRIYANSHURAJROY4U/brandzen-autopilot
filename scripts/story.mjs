// Share a BrandZen feed post to the Instagram story (reel = the video, carousel = slide 1, image = the image).
// Usage:
//   node scripts/story.mjs <date>     story for that day's cloud post (run by publish.yml right after posting)
//   node scripts/story.mjs latest     story for the newest post on the profile
//   node scripts/story.mjs new        story for any 8 PM post (cloud or laptop) not yet on the story (run by telegram-inbox.yml)
// Flags: --dry-run (pick the media, post nothing), --container-test (let Instagram check the story file, post nothing), --force (post even if a story already followed the post).
// Shared post ids are kept in brand/stories.txt, so nothing is shared twice.
import fs from "node:fs";
import path from "node:path";
import { ROOT, QUEUE, readPost, mediaUrls, output } from "./lib.mjs";

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const force = args.includes("--force");
const target = args.find((a) => !a.startsWith("--")) ?? "new";
const token = process.env.IG_ACCESS_TOKEN?.trim();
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
if (!token) done("skipped", "IG_ACCESS_TOKEN is not set, no story.");
if (config.storyAfterPost === false) done("skipped", "Stories are off (storyAfterPost is false in brand/config.json).");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(method, p, params = {}) {
  const body = new URLSearchParams({ ...params, access_token: token });
  for (let i = 0; ; i++) {
    try {
      const res = method === "GET" ? await fetch(`${API}/${p}?${body}`) : await fetch(`${API}/${p}`, { method, body });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) throw new Error(`${method} ${p}: ${json.error?.message ?? res.status}`);
      return json;
    } catch (e) {
      // Retry only network drops, never an API answer (a POST that reached Instagram must not repeat).
      if (i >= 2 || !/fetch failed/.test(e.message)) throw e;
      await sleep(3000);
    }
  }
}
async function waitReady(id) {
  for (let i = 0; i < 60; i++) {
    const { status_code, status } = await api("GET", id, { fields: "status_code,status" });
    if (status_code === "FINISHED") return;
    if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error(`story container ${status_code}: ${status ?? ""}`);
    await sleep(10e3);
  }
  throw new Error("story container not ready after 10 minutes");
}
const reachable = async (u) => {
  try {
    const r = await fetch(u, { method: "HEAD" });
    return r.ok && /^(image\/jpeg|video\/mp4)/.test(r.headers.get("content-type") ?? "");
  } catch {
    return false;
  }
};
const istHour = (iso) => (new Date(iso).getUTCHours() + new Date(iso).getUTCMinutes() / 60 + 5.5) % 24;

try {
  if (FB && !process.env.IG_USER_ID) fail("Facebook-type token: set the IG_USER_ID repo variable.");
  const me = FB ? await api("GET", process.env.IG_USER_ID.trim(), { fields: "id,username" }) : await api("GET", "me", { fields: "user_id,username" });
  if (me.username?.toLowerCase() !== handle) fail(`Token belongs to @${me.username}, not @${handle}. No story.`);
  const uid = FB ? me.id : (me.user_id ?? me.id);

  const FIELDS = "id,caption,media_type,media_product_type,media_url,thumbnail_url,permalink,timestamp,children{media_type,media_url}";
  const recent = (await api("GET", `${uid}/media`, { fields: FIELDS, limit: "6" })).data ?? [];
  const STATE = path.join(ROOT, "brand", "stories.txt");
  const shared = new Set(fs.existsSync(STATE) ? fs.readFileSync(STATE, "utf8").split(/\s+/).filter(Boolean) : []);
  const storiedAfter = (m) => shared.has(m.id);

  // 1. Which post?
  let media, post, date;
  if (/^\d{4}-\d{2}-\d{2}(-x\d+)?$/.test(target)) {
    date = target;
    post = readPost(date);
    if (post?.status !== "posted") done("none", `BrandZen ${date} is not posted yet, no story.`);
    media = recent.find((m) => m.id === post.mediaId || m.permalink === post.link);
    if (!media) fail(`Could not find the ${date} post on the profile, no story.`);
  } else if (target === "latest") {
    media = recent[0];
    if (!media) done("none", "No posts on the profile yet, no story.");
  } else {
    // "new": the evening auto-posts (7:30 to 11 PM India time), 20 minutes or older (publish.yml shares its own right away).
    const age = (m) => (Date.now() - new Date(m.timestamp)) / 60e3;
    media = recent.find((m) => age(m) >= 20 && age(m) <= 4 * 60 && istHour(m.timestamp) >= 19.5 && istHour(m.timestamp) < 23 && !storiedAfter(m));
    if (!media) done("none", "No new evening post to share to the story.");
  }
  if (!force && storiedAfter(media)) done("already", `${media.permalink} is already on the story, not sharing it again.`);

  // 2. Which file? Prefer our own copy on GitHub Pages (full quality), else Instagram's copy.
  const isVideo = media.media_type === "VIDEO";
  const first = media.media_type === "CAROUSEL_ALBUM" ? media.children?.data?.[0] : media;
  let source = null;
  // A cloud post has its own copy on GitHub Pages; Instagram will not fetch a video from its own CDN link.
  if (!post) {
    for (const d of fs.existsSync(QUEUE) ? fs.readdirSync(QUEUE) : []) {
      const p = readPost(d);
      if (p && (p.mediaId === media.id || p.link === media.permalink)) [post, date] = [p, d];
    }
  }
  if (post && date) {
    const own = mediaUrls(date, post)[0];
    if (await reachable(own)) source = own;
  }
  source ??= first?.media_url;
  const sourceIsVideo = /\.mp4($|\?)/.test(source ?? "") || (source === first?.media_url && first?.media_type === "VIDEO");
  if (!source) fail(`No media URL for ${media.permalink}, no story.`);
  const what = isVideo ? "reel" : media.media_type === "CAROUSEL_ALBUM" ? "carousel (slide 1)" : "image";
  // --container-test: build the story container and wait for Instagram to accept it, but never publish it.
  if (args.includes("--container-test")) {
    const id = (await api("POST", `${uid}/media`, { media_type: "STORIES", [sourceIsVideo ? "video_url" : "image_url"]: source })).id;
    await waitReady(id);
    done("dry-run", `Container test OK: Instagram accepted the ${what} from ${source.split("?")[0]} as a story. Not published.`);
  }
  if (dry) done("dry-run", `Dry run: would share the ${what} ${media.permalink} to the story from ${source.split("?")[0]}. Nothing posted.`);

  // 3. Story container, publish. A video that Instagram refuses (for example over 60 s) falls back to the cover image.
  let creation;
  try {
    creation = (await api("POST", `${uid}/media`, { media_type: "STORIES", [sourceIsVideo ? "video_url" : "image_url"]: source })).id;
    await waitReady(creation);
  } catch (e) {
    if (!sourceIsVideo || !media.thumbnail_url) throw e;
    console.log(`Video story failed (${e.message}), using the cover image.`);
    creation = (await api("POST", `${uid}/media`, { media_type: "STORIES", image_url: media.thumbnail_url })).id;
    await waitReady(creation);
  }
  const { id } = await api("POST", `${uid}/media_publish`, { creation_id: creation });
  fs.appendFileSync(STATE, `${media.id}
`);
  done("posted", `BrandZen story is up: the ${what} ${media.permalink} (story id ${id}).`);
} catch (e) {
  fail(`BrandZen story NOT posted: ${e.message}`);
}
