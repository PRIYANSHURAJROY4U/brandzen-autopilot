// Opens a reel on a raw hook clip from the owner's hook library (brand/hooks.json, docs/hook-clips.md).
// Usage:
//   node scripts/hook-clip.mjs list [date]        approved clips BrandZen has not used yet, as JSON
//   node scripts/hook-clip.mjs open <id> <date>   queue/<date>/body.mp4 (the rendered reel) -> reel.mp4 with the clip in front
// `open` also adds the clip's frames to the top of check.png and writes hook-clip.json, which is what marks the clip as used.
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, QUEUE, freeHookClips, pickDate } from "./lib.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const ffmpeg = process.env.FFMPEG_PATH || "ffmpeg";
const ff = (...a) => execFileSync(ffmpeg, ["-y", "-v", "error", ...a], { stdio: ["ignore", "inherit", "inherit"] });
const stop = (m) => {
  console.error(m);
  process.exit(1);
};
const probe = (f) => JSON.parse(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,width,height:format=duration", "-of", "json", f], { encoding: "utf8" }));
const loudness = (f) => {
  const { stderr } = spawnSync(ffmpeg, ["-hide_banner", "-i", f, "-map", "0:a:0", "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" });
  return Number(stderr.match(/I:\s+(-?[\d.]+) LUFS/g)?.at(-1)?.match(/-?[\d.]+/)?.[0] ?? NaN);
};

if (cmd === "list") {
  console.log(JSON.stringify(freeHookClips(pickDate(rest[0])), null, 2));
} else if (cmd === "open") {
  const id = rest[0];
  if (!rest[1]) stop("Give the date: node scripts/hook-clip.mjs open <id> <date>");
  const date = pickDate(rest[1]);
  const dir = path.join(QUEUE, date);
  const free = freeHookClips(date);
  if (!free.some((h) => h.id === id)) stop(`"${id}" is not an unused, approved clip. Unused: ${free.map((h) => h.id).join(", ") || "none"}`);
  const clip = path.join(ROOT, "hook-clips", `${id}.mp4`);
  const body = path.join(dir, "body.mp4");
  if (!fs.existsSync(body)) stop(`Missing ${body}: save the rendered reel there first.`);

  const [c, b] = [probe(clip), probe(body)];
  if (!c.streams.some((s) => s.codec_type === "audio")) stop(`${id} has no sound.`);
  const seconds = Number(c.format.duration);
  const total = seconds + Number(b.format.duration);
  const { width: W, height: H } = b.streams.find((s) => s.codec_type === "video");

  // Lift the clip to about -16 LUFS (the reel itself is -14), with a limiter for sudden hits.
  const lufs = loudness(clip);
  const gain = Number.isFinite(lufs) ? Math.min(12, -16 - lufs) : 0;
  const video = (i) => `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,crop=${W}:${H},fps=30,setsar=1,format=yuv420p[v${i}]`;
  const graph = [
    video(0),
    video(1),
    `[0:a]aresample=48000,aformat=channel_layouts=stereo,volume=${gain.toFixed(1)}dB,alimiter=limit=0.8:level=0,apad,atrim=0:${seconds},afade=t=out:st=${(seconds - 0.12).toFixed(2)}:d=0.12[a0]`,
    "[1:a]aresample=48000,aformat=channel_layouts=stereo[a1]",
    "[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]",
  ].join(";");
  const reel = path.join(dir, "reel.mp4");
  ff("-i", clip, "-i", body, "-filter_complex", graph, "-map", "[v]", "-map", "[a]", "-c:v", "libx264", "-preset", "medium", "-crf", "16", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", reel);

  // Eight frames of the finished opening (the clip, then the first second of the reel) above the reel's own check sheet.
  const check = path.join(dir, "check.png");
  const own = path.join(dir, "check-body.png");
  const top = path.join(dir, "check-hook.png");
  const span = seconds + 1;
  ff("-t", String(span), "-i", reel, "-vf", `fps=${8 / span},scale=324:-2,tile=8x1`, "-frames:v", "1", top);
  if (fs.existsSync(own)) ff("-i", top, "-i", own, "-filter_complex", "[1:v][0:v]scale2ref=w=iw:h=ow/mdar[b][t];[t][b]vstack", "-frames:v", "1", check);
  else fs.copyFileSync(top, check);

  // The profile cover comes from the reel after the clip, where the first line is on screen.
  const coverMs = Math.round((seconds + 2.5) * 1000);
  fs.writeFileSync(path.join(dir, "hook-clip.json"), JSON.stringify({ id, seconds, coverMs }, null, 2) + "\n");
  console.log(`Opened on ${id} (${seconds.toFixed(1)} s). Reel is now ${total.toFixed(1)} s.${total > 60 ? " TOO LONG: over 60 s, shorten the script and render again." : ""}`);
  console.log(`Check sheet: ${check} (top row is the opening)`);
} else stop("Use: list [date] | open <id> <date>");
