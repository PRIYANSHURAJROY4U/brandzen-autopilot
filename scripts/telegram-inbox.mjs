// Read the owner's Telegram replies and act on them. Runs every few minutes from telegram-inbox.yml.
// Commands (only from TELEGRAM_CHAT_ID, only messages from the last 30 minutes):
//   post [date]     publish now (also releases a held post that passed review)   aliases: yes, approve, publish
//   hold [date]     do not post it                                               aliases: stop, no
//   release [date]  undo hold, post at 8 PM
//   status [date]   what is queued
//   story           share the latest post to the Instagram story
// Date defaults to today (India). Actions run through the publish / hold workflows, so they queue safely.
import { execFileSync } from "node:child_process";
import { indiaDate, readPost, pagesBase } from "./lib.mjs";

const bot = process.env.TELEGRAM_BOT_TOKEN?.trim();
const chat = process.env.TELEGRAM_CHAT_ID?.trim();
if (!bot || !chat) {
  console.log("Telegram not set up.");
  process.exit(0);
}
// Retries network drops (ECONNRESET) a couple of times before giving up.
const api = async (m, body) => {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`https://api.telegram.org/bot${bot}/${m}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      return await r.json();
    } catch (e) {
      if (i >= 2) throw e;
      await new Promise((res) => setTimeout(res, 3000));
    }
  }
};
const reply = (text) => api("sendMessage", { chat_id: chat, text, disable_web_page_preview: true });
const dispatch = (wf, inputs) =>
  execFileSync("gh", ["workflow", "run", wf, ...Object.entries(inputs).flatMap(([k, v]) => ["-f", `${k}=${v}`])], { stdio: "inherit" });

const me = await api("getMe", {});
console.log(`Bot: @${me.result?.username}`);
const got = await api("getUpdates", { timeout: 0, allowed_updates: ["message"] });
if (!got.ok) {
  console.log(`Telegram getUpdates error: ${got.error_code} ${got.description}`);
  process.exit(1);
}
const result = got.result ?? [];
const owner = result.filter((u) => String(u.message?.chat?.id) === chat);
const fresh = owner.filter((u) => Date.now() / 1000 - u.message.date <= 30 * 60);
console.log(`Updates: ${result.length}, from owner chat: ${owner.length}, fresh: ${fresh.length}, other chat ids end in: ${[...new Set(result.filter((u) => !owner.includes(u)).map((u) => String(u.message?.chat?.id ?? "?").slice(-3)))].join(",") || "-"}`);
const HELP = 'Reply with:\npost - publish today\'s post now\nhold - stop it\nrelease - undo hold (posts at 8 PM)\nstatus - what is queued\nstory - put the latest post on the story\nAdd a date for another day, e.g. "post 2026-12-08".';
const ALIAS = { yes: "post", approve: "post", publish: "post", stop: "hold", no: "hold" };
let last = 0;
for (const u of result) {
  last = Math.max(last, u.update_id);
  const m = u.message;
  if (!m?.text || String(m.chat?.id) !== chat) continue; // only the owner's chat
  if (Date.now() / 1000 - m.date > 30 * 60) {
    // Too old to act on safely: say so instead of staying silent.
    const at = new Date((m.date + 5.5 * 3600) * 1000).toISOString().slice(11, 16);
    await reply(`I missed your "${m.text.slice(0, 40)}" from ${at} (it is too old to act on). Send it again if you still need it.`);
    continue;
  }
  const [w, d] = m.text.trim().toLowerCase().replace(/^\//, "").split(/\s+/);
  const cmd = ALIAS[w] ?? w;
  const date = /^\d{4}-\d{2}-\d{2}(-x\d+)?$/.test(d ?? "") ? d : indiaDate();
  const post = readPost(date);
  const what = post ? `${post.type} "${post.hook}"` : null;
  console.log(`Command: ${cmd} ${date}`);
  if (cmd === "story") {
    dispatch("story.yml", { target: "latest" });
    await reply("OK, sharing the latest post to the story. I'll confirm in a minute or two.");
  } else if (cmd === "status") {
    await reply(post ? `${date}: ${what}\nStatus: ${post.status}${post.link ? `\n${post.link}` : `\nPreview: ${pagesBase()}/q/${date}/`}` : `No cloud post for ${date}.`);
  } else if (!["post", "hold", "release"].includes(cmd)) {
    await reply(HELP);
  } else if (!post) {
    await reply(`No cloud post for ${date}, nothing to ${cmd}.`);
  } else if (post.status === "posted") {
    await reply(`Already posted: ${post.link}`);
  } else if (!["ready", "held", "awaiting-approval"].includes(post.status)) {
    await reply(post.status === "laptop" ? `${what} is the laptop's post today; the laptop posts it at 8 PM.` : `${what} can't be changed: status is "${post.status}".`);
  } else if (cmd === "post") {
    if (post.review?.verdict !== "PASS") await reply(`${what} did not pass review, so it can't be posted.`);
    else {
      dispatch("publish.yml", { date, force: "true" });
      await reply(`OK, posting ${what} now. The link follows in a minute or two.`);
    }
  } else {
    dispatch("hold.yml", { date, action: cmd });
    await reply(cmd === "hold" ? `OK, holding ${what}. It won't be posted.` : `OK, releasing ${what}. It posts at 8 PM.`);
  }
}
if (last) await api("getUpdates", { offset: last + 1, timeout: 0 }); // mark handled
