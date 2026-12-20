// The daily clock. Runs every 5 minutes inside telegram-inbox.yml, which cron-job.org triggers reliably
// (GitHub's own schedule fired hours late, so make and publish have no schedule of their own).
//   6 PM to 11 PM India time: no post for today yet  -> start make     (at most once every 3 hours)
//   8 PM to midnight:          today's post is ready  -> start publish  (at most once every 40 minutes, 3 tries a night)
//   Any time: an extra post (queue/<date>-x<n>) that is ready and has a "publishAt" time -> start extra
//             (from publishAt until 3 hours after it, at most once every 40 minutes, 3 tries)
// Test without starting anything: CLOCK_NOW=2026-12-21T13:02:00+05:30 CLOCK_DRY=1 node scripts/clock.mjs
// A run already queued or running counts, so the clock never doubles up.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { QUEUE, readPost } from "./lib.mjs";

const now = process.env.CLOCK_NOW ? new Date(process.env.CLOCK_NOW) : new Date();
const ist = new Date(now.getTime() + 5.5 * 3600e3);
const hour = ist.getUTCHours() + ist.getUTCMinutes() / 60;
const date = ist.toISOString().slice(0, 10);
const post = readPost(date);
const gh = (args) => {
  if (process.env.CLOCK_DRY && args[0] === "workflow") return console.log(`DRY RUN: gh ${args.join(" ")}`);
  return execFileSync("gh", args, { encoding: "utf8" });
};
const runs = (wf) => JSON.parse(gh(["run", "list", "-w", wf, "-L", "20", "--json", "status,createdAt,event"]));
const minutesAgo = (r) => (now - new Date(r.createdAt)) / 60e3;
// Start of today's 8 PM window, in UTC.
const windowStart = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), 20, 0) - 5.5 * 3600e3 - 15 * 60e3);

const status = post?.status ?? "none";
console.log(`Clock: ${date} ${ist.toISOString().slice(11, 16)} IST, post status: ${status}`);

if (hour >= 18 && hour < 23 && (!post || status === "rebuild")) {
  const recent = runs("make.yml").filter((r) => r.status !== "completed" || minutesAgo(r) < 180);
  if (recent.length) console.log("Make already started recently.");
  else {
    gh(["workflow", "run", "make.yml"]);
    console.log("Started make.");
  }
}

if (hour >= 20 && status === "ready") {
  const all = runs("publish.yml");
  const busy = all.some((r) => r.status !== "completed" || minutesAgo(r) < 40);
  const tonight = all.filter((r) => new Date(r.createdAt) >= windowStart).length;
  if (busy) console.log("Publish already started recently.");
  else if (tonight >= 3) console.log("Publish tried 3 times tonight; leaving it for the owner.");
  else {
    gh(["workflow", "run", "publish.yml"]);
    console.log("Started publish.");
  }
}

// Extra posts the owner approved for a set time.
for (const id of fs.readdirSync(QUEUE).filter((d) => /^\d{4}-\d{2}-\d{2}-x\d+$/.test(d)).sort()) {
  const extra = readPost(id);
  if (extra?.status !== "ready" || !extra.publishAt) continue;
  const at = new Date(extra.publishAt);
  const late = (now - at) / 60e3;
  if (Number.isNaN(late)) { console.log(`Extra ${id}: publishAt is not a valid time.`); continue; }
  if (late < 0) { console.log(`Extra ${id} waits until ${extra.publishAt}.`); continue; }
  if (late > 180) { console.log(`Extra ${id} missed its time by over 3 hours; leaving it for the owner.`); continue; }
  const all = runs("extra.yml");
  if (all.some((r) => r.status !== "completed" || minutesAgo(r) < 40)) console.log(`Extra ${id}: a run started recently.`);
  else if (all.filter((r) => new Date(r.createdAt) >= at).length >= 3) console.log(`Extra ${id} tried 3 times; leaving it for the owner.`);
  else {
    gh(["workflow", "run", "extra.yml", "-f", `id=${id}`, "-f", "wait_minutes=0"]);
    console.log(`Started extra ${id}.`);
  }
  break; // one extra at a time
}
