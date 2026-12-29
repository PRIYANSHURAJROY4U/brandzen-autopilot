// Usage: node scripts/make-explainer.mjs reels/<name>.json [--preview]
// Voice-led motion-graphics reel. Format: .claude/skills/daily-reel/SKILL.md
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { oneTake } from "./one-take.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const [file, flag] = process.argv.slice(2);
if (!file) throw new Error("Pass a reel file, e.g. reels/my-reel.json");
const reelPath = path.resolve(root, file);
const name = path.basename(reelPath, ".json");
if (!/^[a-z0-9-]+$/.test(name)) throw new Error("Reel file name: a-z, 0-9, - only");
const reel = JSON.parse(fs.readFileSync(reelPath, "utf8"));
if (!/^[a-z0-9-]+$/.test(reel.brand ?? "")) throw new Error("Bad brand slug");
const brandDir = path.join(root, "public", "brands", reel.brand);
const brand = { ...JSON.parse(fs.readFileSync(path.join(brandDir, "brand.json"), "utf8")), slug: reel.brand };

// ---- validate ----
const icons = "home pin key star phone chat play search food cart car heart shirt chart check camera tag user clock globe bulb calendar grid shield send book rupee bolt".split(" ");
const V = {
  // type: [text limits, lists: [min, max, limits]]
  hook: [{ kicker: 26 }, {}],
  stack: [{ title: 26 }, { items: [1, 4, { icon: 0, title: 24, sub: 34 }] }],
  profile: [{ handle: 20, category: 26, button: 20 }, { steps: [0, 3, { icon: 0, label: 12, chips: 18 }] }],
  browser: [{ url: 26, headline: 28, toast: 22 }, { rows: [1, 2, { title: 24, sub: 28 }] }],
  highlights: [{ handle: 22 }, { items: [3, 6, { icon: 0, label: 12 }] }],
  grid: [{ handle: 22 }, { legend: [2, 3, { icon: 0, label: 15 }] }],
  chat: [{ title: 22, toast: 24 }, { messages: [2, 3, { text: 52 }] }],
  search: [{ query: 24 }, { results: [2, 3, { title: 22, sub: 28 }] }],
  phone: [{ hook: 34 }, { marks: [2, 3, { label: 18 }] }],
  versus: [{}, { left: [2, 4, 22], right: [2, 4, 22] }],
  cta: [{ word: 8, note: 34 }, {}],
  end: [{}, {}],
};
const bad = [];
const warn = [];
const plain = (t) => t.replace(/\*/g, "");
const toks = (t) => plain(t).split(/\s+/).filter(Boolean);
const lim = (o, limits, w) => {
  for (const [k, n] of Object.entries(limits)) {
    if (k === "icon") {
      if (!icons.includes(o.icon)) bad.push(`${w}: unknown icon "${o.icon}". Use: ${icons.join(" ")}`);
    } else for (const t of [o[k] ?? ""].flat()) if (t.length > n) bad.push(`${w}: ${k} "${t}" is ${t.length} characters, max ${n}`);
  }
};
(reel.scenes ?? []).forEach((s, i) => {
  const v = s.visual ?? {};
  const w = `scene ${i + 1} (${v.type})`;
  const def = V[v.type];
  if (!def) return bad.push(`${w}: unknown visual. Use: ${Object.keys(V).join(", ")}`);
  if (!["dark", "light"].includes(s.theme)) bad.push(`${w}: theme must be dark or light`);
  if (v.type === "hook" && s.theme !== "dark") bad.push(`${w}: hook must be dark`);
  lim(v, def[0], w);
  for (const [k, [a, b, l]] of Object.entries(def[1])) {
    const items = v[k] ?? [];
    if (items.length < a || items.length > b) bad.push(`${w}: ${k} needs ${a} to ${b} entries`);
    for (const o of items) {
      if (typeof l === "number") {
        if (o.length > l) bad.push(`${w}: "${o}" over ${l} characters`);
        continue;
      }
      lim(o, l, w);
      if (o.on !== undefined && !(o.on >= 0 && o.on < toks(s.text ?? "").length)) bad.push(`${w}: "on" ${o.on} is past the last word (words count from 0)`);
    }
  }
  if (v.icon && !icons.includes(v.icon)) bad.push(`${w}: unknown icon "${v.icon}"`);
  if (v.photo && !brand.media[v.photo]) bad.push(`${w}: unknown photo "${v.photo}". Use: ${Object.keys(brand.media).join(", ")}`);
  if (v.type === "end") return;
  if (!s.say || !s.text) return bad.push(`${w}: needs say and text`);
  if (toks(s.say).length !== toks(s.text).length) bad.push(`${w}: say has ${toks(s.say).length} words, text has ${toks(s.text).length}; they must match one to one`);
  if (toks(s.text).length > 18) bad.push(`${w}: ${toks(s.text).length} words, max 18; split the scene`);
});
if (reel.scenes?.[0]?.visual?.type !== "hook") bad.push("First scene must be hook");
else if (toks(reel.scenes[0].text ?? "").length > 10) bad.push("Hook: max 10 words");
if (reel.scenes?.at(-1)?.visual?.type !== "end") bad.push("Last scene must be end");
if (reel.scenes?.at(-2)?.visual?.type !== "cta") bad.push("Second last scene must be cta");
if (bad.length) {
  console.error("Fix these first:\n- " + bad.join("\n- "));
  process.exit(1);
}

// ---- tools ----
const firstFile = (...c) => c.find((f) => f && fs.existsSync(f));
// Windows laptop paths first, then whatever is on PATH (GitHub Actions / Linux).
const ffmpeg = process.env.FFMPEG_PATH ?? firstFile("D:/DevCache/agent-reach/tools/ffmpeg/bin/ffmpeg.exe") ?? "ffmpeg";
const python = process.env.PYTHON_PATH ?? firstFile(path.join(root, ".venv", "Scripts", "python.exe"), path.join(root, ".venv", "bin", "python")) ?? "python3";
const ff = (...a) => execFileSync(ffmpeg, ["-y", "-v", "error", ...a], { stdio: ["ignore", "inherit", "inherit"] });
const remotion = (...a) => execFileSync(process.execPath, [path.join(root, "node_modules/@remotion/cli/remotion-cli.js"), ...a], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
const tmp = path.join(root, "out", name);
fs.mkdirSync(tmp, { recursive: true });

// ---- voice (cached by text) ----
// Voice: the reel's own, else the brand's default (brand.json "voiceover"), else edge-tts Swara.
// Full stops inside a scene leave dead air; commas keep the pace.
// Keep real sentence ends so the voice pauses like a person (owner, 2026-12-20: commas made it sound robotic).
const spoken = (t) => t.trim().replace(/।/g, ".");
const speak = (voice, rate) => {
  const jobs = [];
  for (const s of reel.scenes) {
    if (!s.say) continue;
    s.vo = path.join(tmp, "vo-" + crypto.createHash("sha1").update(voice + rate + spoken(s.say)).digest("hex").slice(0, 12));
    if (!fs.existsSync(s.vo + ".json")) jobs.push({ say: spoken(s.say), voice, rate, out: s.vo });
  }
  if (!jobs.length) return;
  fs.writeFileSync(path.join(tmp, "jobs.json"), JSON.stringify(jobs));
  execFileSync(python, ["-I", path.join(root, "scripts", "tts.py"), path.join(tmp, "jobs.json")], { stdio: "inherit" });
};
const voice = reel.voice ?? brand.voiceover?.voice ?? "hi-IN-SwaraNeural";
fs.rmSync(path.join(tmp, "voice-fallback.txt"), { force: true });
try {
  const rate = reel.rate ?? brand.voiceover?.rate ?? "+18%";
  if (reel.oneTake !== false && voice.startsWith("eleven:"))
    oneTake({ lines: reel.scenes, spoken, voice, rate, settings: reel.voiceSettings ?? brand.voiceover?.settings, tmp, python, ttsScript: process.env.TTS_SCRIPT ?? path.join(root, "scripts", "tts.py"), ff });
  else speak(voice, rate);
  console.log(`Voice: ${reel.voice ? voice : brand.voiceover?.voiceName ?? voice}`);
} catch (e) {
  // ElevenLabs out of credits or unreachable: keep the daily reel going with a free male voice.
  if (!voice.startsWith("eleven:")) throw e;
  speak("hi-IN-MadhurNeural", "+18%");
  console.log("VOICE FALLBACK: ElevenLabs failed, used edge-tts hi-IN-MadhurNeural instead. Tell the user.");
  fs.writeFileSync(path.join(tmp, "voice-fallback.txt"), "hi-IN-MadhurNeural");
}

// ---- timing ----
const strip = (t) => [...t.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "")];
const alignWords = (say, bounds, w) => {
  const chars = bounds.flatMap(([t, a, b]) => {
    const c = strip(t);
    return c.map((_, i) => a + ((b - a) * i) / c.length);
  });
  const tokens = toks(say);
  const len = tokens.reduce((n, t) => n + strip(t).length, 0);
  if (len !== chars.length) warn.push(`${w}: voice timings matched approximately`);
  let p = 0;
  return tokens.map((t) => {
    const at = chars[Math.min(chars.length - 1, Math.round((p / len) * chars.length))];
    p += strip(t).length;
    return at;
  });
};
let clock = 0;
const ticks = [];
const LISTS = ["items", "steps", "rows", "legend", "messages", "results", "marks", "left", "right"];
const scenes = reel.scenes.map((s, i) => {
  const v = s.visual;
  let words = [];
  let seconds = 2.6;
  if (s.vo) {
    const bounds = JSON.parse(fs.readFileSync(s.vo + ".json", "utf8"));
    const at = alignWords(s.say, bounds, `scene ${i + 1}`);
    words = s.text.split(/\s+/).filter(Boolean).map((t, k) => ({ t: plain(t), at: at[k], em: t.includes("*") }));
    seconds = s.segLen ? s.segLen + (v.type === "cta" ? 0.9 : 0) : bounds.at(-1)[2] + (v.type === "cta" ? 1.1 : 0.42);
  }
  seconds = Math.ceil(seconds * 30) / 30;
  const reveal = {};
  for (const k of LISTS.filter((x) => v[x])) {
    reveal[k] = v[k].map((o, j) => {
      const t = o.on !== undefined ? words[o.on].at : 0.35 + ((seconds - 1.1) * (j + (k === "right" ? 0.5 : 0))) / v[k].length;
      ticks.push(clock + t);
      return t;
    });
  }
  const scene = { theme: s.theme, visual: v, words, seconds, reveal, start: clock };
  clock = Math.round((clock + seconds) * 30) / 30;
  return scene;
});
const total = clock;
if (total < 20 || total > 60) warn.push(`Reel is ${total.toFixed(1)}s; aim for 25 to 50`);

// ---- sound: voice, ducked music, effects, loudness ----
const seed = parseInt(crypto.createHash("sha1").update(name).digest("hex").slice(0, 8), 16);
const bed = path.join(tmp, "bed.wav");
const sfx = path.join(tmp, "sfx.wav");
fs.writeFileSync(path.join(tmp, "bed.json"), JSON.stringify({ dur: total, cuts: scenes.map((s) => s.start), ticks, seed }));
execFileSync(python, ["-I", path.join(root, "scripts", "make_bed.py"), path.join(tmp, "bed.json"), bed, sfx], { stdio: "inherit" });
const vos = reel.scenes.map((s, i) => [s.vo, scenes[i].start]).filter(([v]) => v);
const inputs = [bed, sfx, ...vos.map(([v]) => v + ".mp3")].flatMap((f) => ["-i", f]);
const graph =
  vos.map(([, t], i) => `[${i + 2}:a]aresample=44100,adelay=${Math.round(t * 1000)}:all=1[v${i}]`).join(";") +
  `;${vos.map((_, i) => `[v${i}]`).join("")}amix=inputs=${vos.length}:normalize=0,highpass=f=80,equalizer=f=3500:t=q:w=1:g=2,acompressor=threshold=0.1:ratio=3:attack=5:release=80:makeup=2,apad=whole_dur=${total},asplit=3[vo][key][stem];` +
  "[0:a]volume=0.5[m];[m][key]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=350[duck];[1:a]volume=0.45[fx];" +
  `[vo][duck][fx]amix=inputs=3:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=9,aresample=44100,apad=whole_dur=${total}[out]`;
const audio = `music/${name}.wav`;
fs.mkdirSync(path.join(root, "public/music"), { recursive: true });
ff(...inputs, "-filter_complex", graph, "-map", "[out]", "-t", String(total), "-ac", "2", path.join(root, "public", audio),
  "-map", "[stem]", "-t", String(total), "-ac", "1", path.join(tmp, "voice.wav"));
// Voice-only track and word timings for the voice checker (engine/scripts/voice_check.py, owner 2026-12-29).
fs.writeFileSync(path.join(tmp, "voice-meta.json"), JSON.stringify({
  engine: fs.existsSync(path.join(tmp, "voice-fallback.txt")) ? "edge-tts hi-IN-MadhurNeural (fallback)" : vos.some(([v]) => path.basename(v).startsWith("take-")) ? "elevenlabs one take" : "line by line",
  lines: vos.map(([v, start]) => ({ start, words: JSON.parse(fs.readFileSync(v + ".json", "utf8")) })),
}));

// ---- render ----
const props = path.join(tmp, "props.json");
fs.writeFileSync(props, JSON.stringify({ brand, scenes, audio, tint: reel.tint ?? "#f2c14e", total }));
const outDir = process.env.REEL_OUT_DIR ? path.resolve(process.env.REEL_OUT_DIR) : path.resolve(root, "..", "reels");
fs.mkdirSync(outDir, { recursive: true });
const video = path.join(outDir, `${name}.mp4`);
for (const f of fs.readdirSync(tmp)) if (/^f\d+\.png$/.test(f)) fs.rmSync(path.join(tmp, f));
const times = [0];
for (const s of scenes) times.push(s.start + s.seconds * 0.55, s.start + s.seconds - 0.25);
if (flag === "--preview") {
  const bundle = path.join(tmp, "bundle");
  remotion("bundle", "--out-dir", bundle, "--log=error");
  times.forEach((t, i) => remotion("still", bundle, "ExplainerReel", path.join(tmp, `f${i + 1}.png`), `--props=${props}`, `--frame=${Math.round(t * 30)}`, "--scale=0.3", "--log=error"));
  fs.rmSync(bundle, { recursive: true, force: true });
} else {
  remotion("render", "ExplainerReel", video, `--props=${props}`, "--crf=16", "--audio-bitrate=256k", "--log=error");
  times.forEach((t, i) => ff("-ss", String(t), "-i", video, "-vf", "scale=324:-2", "-frames:v", "1", path.join(tmp, `f${i + 1}.png`)));
}
const sheet = path.join(tmp, "check.png");
ff("-start_number", "1", "-i", path.join(tmp, "f%d.png"), "-frames:v", "1", "-vf", `tile=8x${Math.ceil(times.length / 8)}`, sheet);
for (const w of warn) console.log("Warning: " + w);
console.log(`Length: ${total.toFixed(1)}s`);
if (flag !== "--preview") console.log(`Video: ${video} (${(fs.statSync(video).size / 1e6).toFixed(1)} MB)`);
console.log(`Check sheet: ${sheet}`);
