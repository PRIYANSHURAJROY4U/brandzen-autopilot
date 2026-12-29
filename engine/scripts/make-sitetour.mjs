// Usage: node scripts/make-sitetour.mjs reels/<name>.json [--preview]
// "Site tour" reel: real footage of a website (scrolls, taps, theme switch) in a phone or desktop frame,
// with voiceover and captions. Spec: docs/reel-sitetour.md. Voice, timing and sound work like make-glitch.mjs.
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { oneTake } from "./one-take.mjs";
import { captureSite } from "./capture-site.mjs";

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
if (!/^https:\/\//.test(reel.site ?? "")) bad.push("site: the https:// address of the website");
(reel.beats ?? []).forEach((b, i) => {
  const w = `beat ${i + 1} (${b.kind ?? "scene"})`;
  if (b.kind === "end") return;
  if (!b.say || !b.text) return bad.push(`${w}: needs say and text`);
  if (toks(b.say).length !== toks(b.text).length) bad.push(`${w}: say has ${toks(b.say).length} words, text has ${toks(b.text).length}; they must match one to one`);
  if (toks(b.text).length > 12) bad.push(`${w}: ${toks(b.text).length} words, max 12; split the beat`);
  if (b.kind === "cta") {
    if (!(b.word?.length <= 8)) bad.push(`${w}: cta needs a word of up to 8 letters`);
    return;
  }
  if (b.kind === "statement") return;
  if (b.ui) {
    if (!["lock", "search"].includes(b.ui.type)) bad.push(`${w}: ui.type is lock or search`);
    for (const n of b.ui.notes ?? []) if (!(n.on >= 0 && n.on < toks(b.text).length) || (n.text ?? "").length > 40) bad.push(`${w}: each note needs text (max 40) and an "on" word index`);
    if (b.ui.type === "search" && (!b.ui.query || !b.ui.result)) bad.push(`${w}: search needs query and result`);
    return;
  }
  if (!b.shot) return bad.push(`${w}: needs a shot, a ui screen, or kind statement`);
  if (!["phone", "desktop", undefined].includes(b.shot.device)) bad.push(`${w}: shot.device is phone or desktop`);
  if ((b.label ?? "").length > 24) bad.push(`${w}: label over 24 characters`);
  for (const c of b.shot.clicks ?? []) if (!(c.on >= 0 && c.on < toks(b.text).length) || !c.target) bad.push(`${w}: each click needs a target and an "on" word index inside the line`);
});
if (reel.beats?.[0]?.kind !== "hook") bad.push("First beat must be kind hook");
else if (toks(reel.beats[0].text).length > 10) bad.push("Hook: max 10 words");
if (reel.beats?.at(-1)?.kind !== "end") bad.push("Last beat must be kind end");
if (reel.beats?.at(-2)?.kind !== "cta") bad.push("Second last beat must be kind cta");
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
const voice = reel.voice ?? brand.voiceover?.voice ?? "hi-IN-SwaraNeural";
fs.rmSync(path.join(tmp, "voice-fallback.txt"), { force: true });
try {
  const rate = reel.rate ?? brand.voiceover?.rate ?? "+18%";
  if (reel.oneTake !== false && voice.startsWith("eleven:"))
    oneTake({ lines: reel.beats, spoken, voice, rate, settings: reel.voiceSettings ?? brand.voiceover?.settings, tmp, python, ttsScript: process.env.TTS_SCRIPT ?? path.join(root, "scripts", "tts.py"), ff });
  else speak(voice, rate);
  console.log(`Voice: ${reel.voice ? voice : brand.voiceover?.voiceName ?? voice}`);
} catch (e) {
  if (!voice.startsWith("eleven:")) throw e;
  speak("hi-IN-MadhurNeural", "+18%");
  console.log("VOICE FALLBACK: ElevenLabs failed, used edge-tts hi-IN-MadhurNeural instead. Tell the user.");
  fs.writeFileSync(path.join(tmp, "voice-fallback.txt"), "hi-IN-MadhurNeural");
}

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
const beats = reel.beats.map((b) => {
  let words = [];
  let seconds = b.kind === "end" ? 2.6 : 2.4;
  if (b.vo) {
    const bounds = JSON.parse(fs.readFileSync(b.vo + ".json", "utf8"));
    const at = alignWords(b.say, bounds);
    words = toks(b.text).map((t, k) => ({ t, at: at[k], em: b.text.split(/\s+/).filter(Boolean)[k].includes("*") }));
    // One take: keep the natural pause up to the next line; else pad after the last word.
    seconds = b.segLen ? b.segLen + (b.kind === "cta" ? 1.0 : b.hold ?? 0) : bounds.at(-1)[2] + (b.kind === "cta" ? 1.2 : b.hold ?? 0.35);
  }
  seconds = Math.ceil(seconds * 30) / 30;
  const shot = b.shot ? { ...b.shot, seconds, clicks: (b.shot.clicks ?? []).map((c) => ({ target: c.target, at: words[c.on].at })) } : null;
  for (const c of shot?.clicks ?? []) ticks.push(clock + c.at);
  const ui = b.ui ? { ...b.ui, notes: (b.ui.notes ?? []).map((n) => ({ app: n.app, text: n.text, at: words[n.on].at })), tapAt: b.ui.tapOn !== undefined ? words[b.ui.tapOn].at : undefined } : undefined;
  if (ui?.tapAt !== undefined) ticks.push(clock + ui.tapAt);
  for (const n of ui?.notes ?? []) ticks.push(clock + n.at);
  const beat = { kind: b.kind ?? "scene", label: b.label, clock: b.clock, ui, shotSpec: shot, word: b.word, note: b.note, words, seconds, start: clock };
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

// ---- capture the website ----
const withShot = beats.filter((b) => b.shotSpec);
const shots = await captureSite({ root, site: reel.site, name, shots: withShot.map((b) => b.shotSpec) });
withShot.forEach((b, i) => (b.shot = { device: b.shotSpec.device ?? "phone", ...shots[i] }));
for (const b of beats) delete b.shotSpec;

// ---- render ----
const props = path.join(tmp, "props.json");
fs.writeFileSync(props, JSON.stringify({ brand, beats, url: reel.url ?? new URL(reel.site).host, endLine: reel.endLine, night: !!reel.night, audio, tint: reel.tint ?? brand.colors?.accent ?? "#FF7A2F", total }));
const outDir = process.env.REEL_OUT_DIR ? path.resolve(process.env.REEL_OUT_DIR) : path.resolve(root, "..", "reels");
fs.mkdirSync(outDir, { recursive: true });
const video = path.join(outDir, `${name}.mp4`);
for (const f of fs.readdirSync(tmp)) if (/^f\d+\.png$/.test(f)) fs.rmSync(path.join(tmp, f));
const times = [0.4];
for (const b of beats) times.push(b.start + b.seconds * 0.6);
if (flag === "--preview") {
  const bundle = path.join(tmp, "bundle");
  remotion("bundle", "--out-dir", bundle, "--log=error");
  times.forEach((t, i) => remotion("still", bundle, "SiteTour", path.join(tmp, `f${i + 1}.png`), `--props=${props}`, `--frame=${Math.round(t * 30)}`, "--scale=0.4", "--log=error"));
  fs.rmSync(bundle, { recursive: true, force: true });
  console.log(`Stills: ${tmp}`);
} else {
  remotion("render", "SiteTour", video, `--props=${props}`, "--crf=16", "--audio-bitrate=256k", "--log=error");
  times.forEach((t, i) => ff("-ss", String(t), "-i", video, "-vf", "scale=432:-2", "-frames:v", "1", path.join(tmp, `f${i + 1}.png`)));
  console.log(`Reel: ${video} (${total.toFixed(1)} s)`);
}
const sheet = path.join(tmp, "check.png");
ff("-start_number", "1", "-i", path.join(tmp, "f%d.png"), "-frames:v", "1", "-vf", `tile=8x${Math.ceil(times.length / 8)}`, sheet);
console.log(`Check sheet: ${sheet}`);
