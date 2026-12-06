// Diagnose the IG_ACCESS_TOKEN secret without revealing it: prefix (4 chars), length, and which API accepts it.
const t = process.env.IG_ACCESS_TOKEN ?? "";
const s = t.trim();
console.log(`prefix=${s.slice(0, 4)} length=${s.length} innerWhitespace=${/\s/.test(s)} hadOuterWhitespace=${t !== s}`);
for (const [name, url] of [
  ["instagram", `https://graph.instagram.com/me?fields=user_id,username&access_token=${encodeURIComponent(s)}`],
  ["facebook", `https://graph.facebook.com/me?fields=id,name&access_token=${encodeURIComponent(s)}`],
  ["facebook-ig", `https://graph.facebook.com/me/accounts?fields=name,instagram_business_account{id,username}&access_token=${encodeURIComponent(s)}`],
]) {
  const j = await (await fetch(url)).json().catch(() => ({}));
  console.log(name, j.error ? `ERROR ${j.error.message}` : `OK ${JSON.stringify(j).replace(/"id":"\d+"/g, '"id":"…"').slice(0, 300)}`);
}
