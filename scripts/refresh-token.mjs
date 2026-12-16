// Refresh the 60-day Instagram token and, with GH_PAT, store the new one as the IG_ACCESS_TOKEN secret.
// Env: IG_ACCESS_TOKEN, optional GH_PAT (fine-grained, this repo, Secrets: read and write), GITHUB_REPOSITORY.
import { execFileSync } from "node:child_process";
import { output } from "./lib.mjs";

const token = process.env.IG_ACCESS_TOKEN?.trim();
if (!token) {
  output("message", "IG_ACCESS_TOKEN is not set, nothing to refresh.");
  process.exit(0);
}
// Facebook-login tokens (EAA...) cannot be refreshed by the Instagram endpoint. Check how long they last instead:
// page and system-user tokens never expire; a user token warns 10 days before it does.
if (!token.startsWith("IG")) {
  const v = process.env.IG_API_VERSION || "v24.0";
  const r = await fetch(`https://graph.facebook.com/${v}/debug_token?${new URLSearchParams({ input_token: token, access_token: token })}`);
  const raw = await r.json();
  console.log("debug_token:", JSON.stringify(raw.error ?? { type: raw.data?.type, is_valid: raw.data?.is_valid, expires_at: raw.data?.expires_at, data_access_expires_at: raw.data?.data_access_expires_at, scopes: raw.data?.scopes }));
  const me = await fetch(`https://graph.facebook.com/${v}/${process.env.IG_USER_ID}?${new URLSearchParams({ fields: "username", access_token: token })}`).then((x) => x.json());
  console.log("account check:", JSON.stringify(me.error ? { error: me.error.message } : { username: me.username }));
  const d = raw.data ?? (me.username ? { is_valid: true, type: "unknown" } : null);
  if (!d?.is_valid) {
    const m = `Instagram token check FAILED: ${d?.error?.message ?? "token is not valid"}. Make a new token and update the IG_ACCESS_TOKEN secret.`;
    output("message", m);
    console.error(m);
    process.exit(1);
  }
  // Meta won't show this token its own expiry; assume a 60-day token counted from IG_TOKEN_SET (repo variable).
  if (d.type === "unknown") {
    const set = Date.parse(process.env.IG_TOKEN_SET || "");
    const left = set ? Math.floor((set + 60 * 86400000 - Date.now()) / 86400000) : null;
    const due = left !== null && left <= 10;
    const m = `Instagram token works (posting as @${me.username}).` + (left === null ? " Expiry unknown: set the IG_TOKEN_SET variable to the date the token was made." : due ? ` ACTION NEEDED: if it is a 60-day token it ends in about ${left} days. Make a new long-lived token, update IG_ACCESS_TOKEN and IG_TOKEN_SET.` : ` If it is a 60-day token it ends in about ${left} days; you'll get a reminder 10 days before.`);
    console.log(m);
    output("message", m);
    process.exit(due ? 1 : 0);
  }
  const exp = d.data_access_expires_at, end = d.expires_at;
  const left = (t) => Math.floor((t * 1000 - Date.now()) / 86400000);
  const parts = [`Instagram token OK (${d.type ?? "facebook"} token).`];
  parts.push(end ? `Expires in ${left(end)} days.` : "It does not expire.");
  if (exp) parts.push(`Data access renews by use; current window ends in ${left(exp)} days.`);
  const warn = (end && left(end) <= 10) || (exp && left(exp) <= 10);
  const m = (warn ? "ACTION NEEDED soon: " : "") + parts.join(" ") + (warn ? " Make a new long-lived token and update IG_ACCESS_TOKEN." : "");
  console.log(m);
  output("message", m);
  process.exit(warn ? 1 : 0);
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
