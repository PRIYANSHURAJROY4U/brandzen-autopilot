// Shared helpers for the BrandZen workflows.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const QUEUE = path.join(ROOT, "brand", "queue");

// Today's date in India (the posting schedule runs on IST).
export const indiaDate = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const pickDate = (arg) => (arg && /^(\d{4}-\d{2}-\d{2}(-x\d+)?|test)$/.test(arg) ? arg : indiaDate());

export const postPath = (date) => path.join(QUEUE, date, "post.json");
export const readPost = (date) => (fs.existsSync(postPath(date)) ? JSON.parse(fs.readFileSync(postPath(date), "utf8")) : null);
export const writePost = (date, post) => fs.writeFileSync(postPath(date), JSON.stringify(post, null, 2) + "\n");

// Public base URL of the GitHub Pages site that serves the media.
export const pagesBase = () => {
  if (process.env.PAGES_BASE) return process.env.PAGES_BASE.replace(/\/$/, "");
  const [owner, repo] = (process.env.GITHUB_REPOSITORY || "/").split("/");
  return `https://${owner.toLowerCase()}.github.io/${repo}`;
};
// Instagram needs JPEG images, so PNG slides are served as .jpg.
export const servedName = (f) => path.basename(f).replace(/\.png$/i, ".jpg");
export const mediaUrls = (date, post) => post.files.map((f) => `${pagesBase()}/q/${date}/${servedName(f)}`);

// Set the status (and link) of a date's row in brand/log.md, or add one.
export function updateLog(date, status, link = "", post = null) {
  const file = path.join(ROOT, "brand", "log.md");
  const lines = fs.readFileSync(file, "utf8").split("\n");
  let hit = false;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (!lines[i].startsWith(`| ${date} |`)) continue;
    const cells = lines[i].split("|");
    // | date | type | hook | word | status | link |
    if (cells.length >= 8) {
      cells[5] = ` ${status} `;
      cells[6] = ` ${link} `;
      lines[i] = cells.join("|");
      hit = true;
    }
    break;
  }
  if (!hit && post) {
    const end = lines.length && lines.at(-1) === "" ? lines.length - 1 : lines.length;
    lines.splice(end, 0, `| ${date} | ${post.type} | ${post.hook} | ${post.commentWord ?? ""} | ${status} | ${link} |`);
  }
  fs.writeFileSync(file, lines.join("\n"));
}

// Write a key=value pair for later workflow steps.
export const output = (k, v) => {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${k}<<__EOF__\n${v}\n__EOF__\n`);
};
