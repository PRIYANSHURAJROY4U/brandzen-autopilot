// Diagnose the IG_ACCESS_TOKEN secret without revealing it: prefix, length, and which endpoints accept it.
const s = (process.env.IG_ACCESS_TOKEN ?? "").trim();
console.log(`prefix=${s.slice(0, 4)} length=${s.length}`);
const hide = (x) => JSON.stringify(x).slice(0, 400);
const tries = [
  "https://graph.facebook.com/v24.0/me?fields=id,name",
  "https://graph.facebook.com/v24.0/me/permissions",
  "https://graph.facebook.com/v24.0/me?fields=instagram_business_account",
  "https://graph.facebook.com/v24.0/me/instagram_accounts?fields=id,username",
  "https://graph.facebook.com/v24.0/me/accounts?fields=name,instagram_business_account{id,username}",
  "https://graph.facebook.com/v24.0/me?fields=user_id,username",
  "https://graph.facebook.com/v24.0/me/businesses?fields=id,name",
];
for (const u of tries) {
  const j = await (await fetch(`${u}${u.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(s)}`)).json().catch(() => ({}));
  console.log("TRY", u.replace("https://graph.facebook.com/v24.0/", ""), j.error ? `ERROR ${j.error.message}` : `OK ${hide(j)}`);
}
