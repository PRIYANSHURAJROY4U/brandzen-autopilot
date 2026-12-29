// Usage: node scripts/make-duo.mjs reels/<name>.json [--preview]
// "Duo" reel: Seth ji and Kabir (BrandZen) talk it out while a board animates the point. Two voices.
// Spec: docs/reel-duo.md. Sound works like make-glitch.mjs.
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
const plain = (t) => t.replace(/\*/g, "");
const toks = (t) => plain(t).split(/\s+/).filter(Boolean);
const bad = [];
const SC = {
  learning: [{ title: 30, right: 24, note: 60 }, { resets: [0, 4, { label: 22 }] }],
  counter: [{ title: 30, right: 24, unit: 40, note: 50 }, { resets: [0, 4, {}] }],
  week: [{ title: 30, right: 24, note: 60 }, {}],
  stats: [{ title: 30, right: 24, note: 50 }, { items: [2, 4, { label: 22, value: 8 }] }],
  big: [{ big: 12, text: 60 }, {}],
  map: [{ query: 28, note: 50 }, { pins: [1, 5, { label: 16 }] }],
  profile: [{ title: 30, right: 24 }, { fields: [2, 5, { label: 12, value: 24 }] }],
  reviews: [{ title: 30, right: 24 }, { items: [1, 2, { text: 40, reply: 40 }] }],
};
if (!reel.cast?.seth?.voice || !reel.cast?.kabir?.voice) bad.push("cast: needs seth.voice and kabir.voice");
if (!(reel.series?.length <= 30)) bad.push("series: the tag at the top, max 30 characters");
(reel.beats ?? []).forEach((b, i) => {
  const w = `beat ${i + 1} (${b.kind ?? b.who})`;
  if (b.kind === "end") return;
  if (b.kind === "cta") {
    if (!(b.word?.length <= 8) || !b.note) bad.push(`${w}: cta needs a word (max 8) and a note`);
    return;
  }
  if (!["seth", "kabir"].includes(b.who)) return bad.push(`${w}: who is seth or kabir`);
  if (!b.say || !b.text) return bad.push(`${w}: needs say and text`);
  if (toks(b.say).length !== toks(b.text).length) bad.push(`${w}: say has ${toks(b.say).length} words, text has ${toks(b.text).length}; they must match one to one`);
  if (toks(b.text).length > 14) bad.push(`${w}: ${toks(b.text).length} words, max 14; split the line`);
  if (!b.scene) return;
  const def = SC[b.scene.type];
  if (!def) return bad.push(`${w}: unknown board. Use: ${Object.keys(SC).join(", ")}`);
  for (const [k, n] of Object.entries(def[0])) if ((b.scene[k] ?? "").length > n) bad.push(`${w}: ${k} over ${n} characters`);
  for (const [k, [a, z, lim]] of Object.entries(def[1])) {
    const list = b.scene[k] ?? [];
    if (list.length < a || list.length > z) bad.push(`${w}: ${k} needs ${a} to ${z} entries`);
    for (const o of list) {
      for (const [f, n] of Object.entries(lim)) if (String(o[f] ?? "").length > n) bad.push(`${w}: ${k}.${f} "${o[f]}" over ${n} characters`);
      if (o.on !== undefined && !(o.on >= 0 && o.on < toks(b.text).length)) bad.push(`${w}: "on" ${o.on} is past the last word`);
    }
  }
});
if (reel.beats?.at(-1)?.kind !== "end") bad.push("Last beat must be kind end");
if (reel.beats?.at(-2)?.kind !== "cta") bad.push("Second last beat must be kind cta");
if (toks(reel.beats?.[0]?.text ?? "").length > 12) bad.push("First line (the hook): max 12 words");
if (bad.length) {
  console.error("Fix these first:\n- " + bad.join("\n- "));
  process.exit(1);
}

// ---- tools ----
const firstFile = (...c) => c.find((f) => f && fs.existsSync(f));
const ffmpeg = process.env.FFMPEG_PATH ?? firstFile("D:/DevCache/agent-reach/tools/ffmpeg/bin/ffmpeg.exe") ?? "ffmpeg";
const python = process.env.PYTHON_PATH ?? firstFile(path.join(root, ".venv", "Scripts", "python.exe"), path.join(root, ".venv", "bin", "python")) ?? "python3";
const ff = (...a) => execFileSync(ffmpeg, ["-y", "-v", "error", ...a], { stdio: ["ignore", "inherit", "inherit"] });
const remotion = (...a) => execFileSync(process.execPath, [path.join(root, "node_modules/@remotion/cli/remotion-cli.js"), ...a], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
const tmp = path.join(root, "out", name);
fs.mkdirSync(tmp, { recursive: true });

// ---- voice (cached by text) ----
// Keep real sentence ends so the voice pauses like a person (owner, 2026-12-20: commas made it sound robotic).
const spoken = (t) => t.trim().replace(/।/g, ".");
const speak = (voice, rate) => {
  const jobs = [];
  for (const b of reel.beats) {
    if (!b.say) continue;
    b.vo = path.join(tmp, "vo-" + crypto.createHash("sha1").update(voice + rate + spoken(b.say)).digest("hex").slice(0, 12));
    if (!fs.existsSync(b.vo + ".json")) jobs.push({ say: spoken(b.say), voice, rate, out: b.vo });
  }
  if (!jobs.length) return;
  fs.writeFileSync(path.join(tmp, "jobs.json"), JSON.stringify(jobs));
  execFileSync(python, ["-I", process.env.TTS_SCRIPT ?? path.join(root, "scripts", "tts.py"), path.join(tmp, "jobs.json")], { stdio: "inherit" });
};
const strip = (t) => [...t.normalize("NFC").replace(/[^\p{L}\p{M}\p{N}]/gu, "")];
for (const who of ["seth", "kabir"]) {
  const c = reel.cast[who];
  const lines = reel.beats.filter((b) => b.who === who);
  if (!lines.length) continue;
  oneTake({ lines, spoken, voice: c.voice, rate: c.rate ?? "+0%", settings: c.settings, tmp, python, ttsScript: process.env.TTS_SCRIPT ?? path.join(root, "scripts", "tts.py"), ff });
}
console.log("Voices: Seth ji and Kabir (ElevenLabs)");

// ---- timing ----
const alignWords = (say, bounds) => {
  const chars = bounds.flatMap(([t, a, b]) => {
    const c = strip(t);
    return c.map((_, i) => a + ((b - a) * i) / c.length);
  });
  const tokens = toks(say);
  const len = tokens.reduce((n, t) => n + strip(t).length, 0);
  let p = 0;
  return tokens.map((t) => {
    const at = chars[Math.min(chars.length - 1, Math.round((p / len) * chars.length))];
    p += strip(t).length;
    return at;
  });
};
let clock = 0;
const ticks = [];
let sceneStart = 0;
const beats = reel.beats.map((b) => {
  let words = [];
  let seconds = b.kind === "end" ? 2.6 : b.kind === "cta" ? 3.2 : 2;
  if (b.vo) {
    const bounds = JSON.parse(fs.readFileSync(b.vo + ".json", "utf8"));
    const at = alignWords(b.say, bounds);
    const ends = toks(b.say).map((_, k) => (k + 1 < at.length ? at[k + 1] - 0.03 : bounds.at(-1)[2]));
    words = toks(b.text).map((t, k) => ({ t, at: at[k], end: ends[k], em: b.text.split(/\s+/).filter(Boolean)[k].includes("*") }));
    // Dialogue: a short beat of silence after each line, a little longer when the speaker changes.
    seconds = bounds.at(-1)[2] + (b.hold ?? 0.28);
  }
  seconds = Math.ceil(seconds * 30) / 30;
  let scene = b.scene;
  if (scene) {
    scene = { ...scene };
    sceneStart = clock;
    for (const k of ["resets", "items", "pins", "fields"]) {
      if (!scene[k]) continue;
      scene[k] = scene[k].map((o, j) => {
        const at = o.on !== undefined ? words[o.on].at : 0.35 + ((seconds - 0.8) * j) / scene[k].length;
        ticks.push(clock + at);
        return { ...o, at };
      });
    }
    if (scene.mine) scene.mine = { ...scene.mine, at: scene.mine.on !== undefined ? words[scene.mine.on].at : 0.6 };
    if (scene.mine) ticks.push(clock + scene.mine.at);
  }
  const beat = { kind: b.kind ?? "line", who: b.who, mood: b.mood, scene, word: b.word, note: b.note, words, seconds, start: clock, sceneStart };
  clock = Math.round((clock + seconds) * 30) / 30;
  return beat;
});
const total = clock;
if (total < 20 || total > 60) console.log(`Note: reel is ${total.toFixed(1)}s; aim for 25 to 50`);

// ---- sound ----
const seed = parseInt(crypto.createHash("sha1").update(name).digest("hex").slice(0, 8), 16);
const bed = path.join(tmp, "bed.wav");
const sfx = path.join(tmp, "sfx.wav");
fs.writeFileSync(path.join(tmp, "bed.json"), JSON.stringify({ dur: total, cuts: beats.map((b) => b.start), ticks, seed }));
execFileSync(python, ["-I", path.join(root, "scripts", "make_bed.py"), path.join(tmp, "bed.json"), bed, sfx], { stdio: "inherit" });
const vos = reel.beats.map((b, i) => [b.vo, beats[i].start]).filter(([v]) => v);
const inputs = [bed, sfx, ...vos.map(([v]) => v + ".mp3")].flatMap((f) => ["-i", f]);
const graph =
  vos.map(([, t], i) => `[${i + 2}:a]aresample=44100,adelay=${Math.round(t * 1000)}:all=1[v${i}]`).join(";") +
  `;${vos.map((_, i) => `[v${i}]`).join("")}amix=inputs=${vos.length}:normalize=0,highpass=f=80,equalizer=f=3500:t=q:w=1:g=2,acompressor=threshold=0.1:ratio=3:attack=5:release=80:makeup=2,apad=whole_dur=${total},asplit=3[vo][key][stem];` +
  "[0:a]volume=0.45[m];[m][key]sidechaincompress=threshold=0.02:ratio=6:attack=15:release=350[duck];[1:a]volume=0.55[fx];" +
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
fs.writeFileSync(props, JSON.stringify({ brand, beats, series: reel.series, audio, total }));
const outDir = process.env.REEL_OUT_DIR ? path.resolve(process.env.REEL_OUT_DIR) : path.resolve(root, "..", "reels");
fs.mkdirSync(outDir, { recursive: true });
const video = path.join(outDir, `${name}.mp4`);
for (const f of fs.readdirSync(tmp)) if (/^f\d+\.png$/.test(f)) fs.rmSync(path.join(tmp, f));
const times = [0.4];
for (const b of beats) times.push(b.start + b.seconds * 0.6);
if (flag === "--preview") {
  const bundle = path.join(tmp, "bundle");
  remotion("bundle", "--out-dir", bundle, "--log=error");
  times.forEach((t, i) => remotion("still", bundle, "Duo", path.join(tmp, `f${i + 1}.png`), `--props=${props}`, `--frame=${Math.round(t * 30)}`, "--scale=0.4", "--log=error"));
  fs.rmSync(bundle, { recursive: true, force: true });
  console.log(`Stills: ${tmp}`);
} else {
  remotion("render", "Duo", video, `--props=${props}`, "--crf=16", "--audio-bitrate=256k", "--log=error");
  times.forEach((t, i) => ff("-ss", String(t), "-i", video, "-vf", "scale=432:-2", "-frames:v", "1", path.join(tmp, `f${i + 1}.png`)));
  console.log(`Reel: ${video} (${total.toFixed(1)} s)`);
}
const sheet = path.join(tmp, "check.png");
ff("-start_number", "1", "-i", path.join(tmp, "f%d.png"), "-frames:v", "1", "-vf", `tile=8x${Math.ceil(times.length / 8)}`, sheet);
console.log(`Check sheet: ${sheet}`);
