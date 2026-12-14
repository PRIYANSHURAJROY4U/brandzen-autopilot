// The daily clock. Runs every 5 minutes inside telegram-inbox.yml, which cron-job.org triggers reliably
// (GitHub's own schedule fired hours late, so make and publish have no schedule of their own).
//   6 PM to 11 PM India time: no post for today yet  -> start make     (at most once every 3 hours)
//   8 PM to midnight:          today's post is ready  -> start publish  (at most once every 40 minutes, 3 tries a night)
// A run already queued or running counts, so the clock never doubles up.
import { execFileSync } from "node:child_process";
import { indiaDate, readPost } from "./lib.mjs";

const now = new Date();
const ist = new Date(now.getTime() + 5.5 * 3600e3);
const hour = ist.getUTCHours() + ist.getUTCMinutes() / 60;
const date = indiaDate();
const post = readPost(date);
const gh = (args) => execFileSync("gh", args, { encoding: "utf8" });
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
