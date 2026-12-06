// Hold (or release) a day's post. Usage: node scripts/hold.mjs [date] [hold|release]
import { pickDate, readPost, writePost, updateLog, output } from "./lib.mjs";

const date = pickDate(process.argv[2]);
const action = process.argv[3] === "release" ? "release" : "hold";
const post = readPost(date);
let m;
if (!post) m = `No BrandZen post for ${date}.`;
else if (post.status === "posted") m = `BrandZen ${date} is already posted: ${post.link}`;
else if (action === "release" && post.review?.verdict !== "PASS") m = `BrandZen ${date} has no reviewer PASS, so it stays ${post.status}.`;
else {
  post.status = action === "hold" ? "held" : "ready";
  writePost(date, post);
  updateLog(date, post.status, "", post);
  m = action === "hold" ? `BrandZen ${date} is held: it will not be posted.` : `BrandZen ${date} is ready again and will post at the next publish run.`;
}
console.log(m);
output("message", m);
