// One-take voiceover: the whole script in a single ElevenLabs request, so the voice flows like a person
// reading start to end (line-by-line requests sound robotic: every line restarts its intonation).
// The take is cut between words into one clip per line; each line gets `vo` (clip path without extension)
// and `segLen` (seconds up to the next line, natural pause included).
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const strip = (t) => [...t.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "")];
const toks = (t) => t.replace(/\*/g, "").split(/\s+/).filter(Boolean);

export function oneTake({ lines, spoken, voice, rate, settings, tmp, python, ttsScript, ff }) {
  const voiced = lines.filter((l) => l.say);
  const full = voiced.map((l) => spoken(l.say)).join(" ");
  const take = path.join(tmp, "take-" + crypto.createHash("sha1").update(voice + rate + JSON.stringify(settings ?? {}) + full).digest("hex").slice(0, 12));
  if (!fs.existsSync(take + ".json")) {
    fs.writeFileSync(path.join(tmp, "jobs.json"), JSON.stringify([{ say: full, voice, rate, out: take, ...(settings ? { settings } : {}) }]));
    execFileSync(python, ["-I", ttsScript, path.join(tmp, "jobs.json")], { stdio: "inherit" });
  }
  const cs = JSON.parse(fs.readFileSync(take + ".json", "utf8")).flatMap(([t, a, b]) => {
    const c = strip(t);
    return c.map((_, k) => ({ s: a + ((b - a) * k) / c.length, e: a + ((b - a) * (k + 1)) / c.length }));
  });
  let c0 = 0;
  const at = (i) => cs[Math.max(0, Math.min(i, cs.length - 1))];
  const spans = voiced.map((l) =>
    toks(l.say).map((t) => {
      const n = Math.max(1, strip(t).length);
      const r = [t, at(c0).s, at(c0 + n - 1).e];
      c0 += strip(t).length;
      return r;
    }),
  );
  if (Math.abs(c0 - cs.length) > 3) console.log(`Note: take alignment off by ${c0 - cs.length} characters`);
  const end = cs.at(-1).e + 0.35;
  voiced.forEach((l, i) => {
    const from = i === 0 ? 0 : (spans[i - 1].at(-1)[2] + spans[i][0][1]) / 2;
    const to = i === voiced.length - 1 ? end : (spans[i].at(-1)[2] + spans[i + 1][0][1]) / 2;
    l.vo = `${take}-${i}`;
    l.segLen = to - from;
    ff("-ss", from.toFixed(3), "-to", to.toFixed(3), "-i", take + ".mp3", "-c:a", "libmp3lame", "-b:a", "160k", l.vo + ".mp3");
    fs.writeFileSync(l.vo + ".json", JSON.stringify(spans[i].map(([t, s, e]) => [t, s - from, e - from])));
  });
}
