// Refresh the 60-day Instagram token and, with GH_PAT, store the new one as the IG_ACCESS_TOKEN secret.
// Env: IG_ACCESS_TOKEN, optional GH_PAT (fine-grained, this repo, Secrets: read and write), GITHUB_REPOSITORY.
import { execFileSync } from "node:child_process";
import { output } from "./lib.mjs";

const token = process.env.IG_ACCESS_TOKEN?.trim();
if (!token) {
  output("message", "IG_ACCESS_TOKEN is not set, nothing to refresh.");
  process.exit(0);
}
const res = await fetch(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: "ig_refresh_token", access_token: token })}`);
const json = await res.json();
if (!res.ok || !json.access_token) {
  const m = `Instagram token refresh FAILED: ${json.error?.message ?? res.status}. Make a new token and update the IG_ACCESS_TOKEN secret.`;
  console.error(m);
  output("message", m);
  process.exit(1);
}
console.log(`::add-mask::${json.access_token}`);
const days = Math.round(json.expires_in / 86400);
if (!process.env.GH_PAT) {
  const m = `Instagram token refreshed, valid ${days} more days. No GH_PAT secret, so the stored token was not replaced: if Meta issued a new string, it expires on the old date.`;
  console.log(m);
  output("message", m);
  process.exit(0);
}
execFileSync("gh", ["secret", "set", "IG_ACCESS_TOKEN", "--repo", process.env.GITHUB_REPOSITORY], {
  input: json.access_token,
  env: { ...process.env, GH_TOKEN: process.env.GH_PAT },
  stdio: ["pipe", "inherit", "inherit"],
});
const m = `Instagram token refreshed and saved, valid ${days} days.`;
console.log(m);
output("message", m);
