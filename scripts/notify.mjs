// Send a Telegram message (optionally with a photo) to the owner's phone.
// Usage: node scripts/notify.mjs "<text>" [photo.png]
//        node scripts/notify.mjs --made [date]   (summary of the day's post, with its check sheet)
// Env: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID. Without them it only prints.
import fs from "node:fs";
import path from "node:path";
import { QUEUE, freeHookClips, pickDate, readHookClip, readPost, pagesBase } from "./lib.mjs";

let [text, photo] = process.argv.slice(2);
if (text === "--made") {
  const date = pickDate(photo);
  const post = readPost(date);
  photo = path.join(QUEUE, date, "check.png");
  const run = process.env.GITHUB_SERVER_URL ? `\nRun: ${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}` : "";
  if (!post) text = `BrandZen: no post was made for ${date}.${run}`;
  else if (post.status === "ready")
    text = `BrandZen ${post.type} ready for 8 PM: "${post.hook}" (review ${post.review?.score}/10${post.voiceReview ? `, voice ${post.voiceReview.verdict} ${post.voiceReview.score ?? ""}/10` : ""})\nPreview: ${pagesBase()}/q/${date}/\nReply "hold" to stop it, or "post" to post it now.`;
  else if (post.status === "awaiting-approval") text = `BrandZen ${post.type} waiting for your OK: "${post.hook}"\nPreview: ${pagesBase()}/q/${date}/\nReply "post" to post it now.`;
  else text = `BrandZen ${date} is ${post.status}: "${post.hook}"${post.review?.notes ? `\nReviewer: ${post.review.notes}` : ""}${post.voiceReview?.verdict === "FAIL" ? `\nVoice: ${(post.voiceReview.failed ?? []).slice(0, 2).join(" | ") || post.voiceReview.notes}` : ""}${run}`;
  if (post?.type === "reel") {
    const clip = readHookClip(date);
    const left = freeHookClips(date).filter((h) => h.id !== clip?.id).length;
    text += `\n${clip ? `Opens on hook clip: ${clip.id}` : `No hook clip${post.hookClipNote ? `: ${post.hookClipNote}` : ""}`}. Unused clips left: ${left}.`;
  }
}
console.log(text);
const bot = process.env.TELEGRAM_BOT_TOKEN?.trim();
const chat = process.env.TELEGRAM_CHAT_ID?.trim();
if (!bot || !chat) {
  console.log("(Telegram not set up: message printed only)");
  process.exit(0);
}
const api = `https://api.telegram.org/bot${bot}`;
let res;
if (photo && fs.existsSync(photo) && fs.statSync(photo).size < 10e6) {
  const form = new FormData();
  form.append("chat_id", chat);
  form.append("caption", text.slice(0, 1000));
  form.append("photo", new Blob([fs.readFileSync(photo)]), path.basename(photo));
  res = await fetch(`${api}/sendPhoto`, { method: "POST", body: form });
} else {
  res = await fetch(`${api}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: chat, text, disable_web_page_preview: true }) });
}
if (!res.ok) console.error(`Telegram error ${res.status}: ${(await res.text()).slice(0, 200)}`);
