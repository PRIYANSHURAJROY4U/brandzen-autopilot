"""Shared helpers for the Python reel makers (make-zoom.py, make-desk.py).

Voice: one ElevenLabs take through tts.py (model eleven_v4, delivery tags allowed), edge-tts fallback.
Music: an instrumental made for the reel by Eleven Music (POST /v1/music); if that fails, the original synth bed
(make_bed.py). Writes engine/out/<name>/voice.wav and voice-meta.json for the voice checker, a check sheet, and
the mp4 into REEL_OUT_DIR. Needs Pillow, numpy and ffmpeg.
"""
import hashlib, json, math, os, re, subprocess, sys, urllib.error, urllib.request
from functools import lru_cache

import numpy as np
from PIL import Image, ImageDraw, ImageFont

ENGINE = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
W, H, FPS = 1080, 1920, 30
FONT_DIR = os.path.join(ENGINE, "public", "fonts", "ttf")
FONTS = {
    "black": "InterDisplay-Black.otf", "xb": "InterDisplay-ExtraBold.otf", "bold": "InterDisplay-Bold.otf",
    "semi": "Inter-SemiBold.otf", "med": "Inter-Medium.otf", "reg": "Inter-Regular.otf",
    "serif_b": "Caladea-Bold.ttf", "serif_bi": "Caladea-BoldItalic.ttf", "serif_i": "Caladea-Italic.ttf",
    "mono": "DejaVuSansMono.ttf", "monob": "DejaVuSansMono-Bold.ttf",
    "brico": "bricolage.ttf", "instr": "instrument-italic.ttf",
}
TAG = re.compile(r"^\[[^\]]*\]$")


@lru_cache(None)
def font(name, size):
    f = ImageFont.truetype(os.path.join(FONT_DIR, FONTS[name]), int(size))
    if name == "brico":
        try:
            f.set_variation_by_axes([96, 800])
        except Exception:
            pass
    return f


def load_brand(slug):
    d = os.path.join(ENGINE, "public", "brands", slug)
    b = json.load(open(os.path.join(d, "brand.json"), encoding="utf8"))
    b["logoPath"] = os.path.join(d, b.get("logo", "logo.png"))
    return b


def ff(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def toks(t):
    return [x for x in t.replace("*", "").split() if x]


# ------------------------------------------------------------------ voice
def voice_take(spec, brand, tmp, reuse_audio=None, reuse_words=None):
    """One take for all `say` lines. Returns (mp3 path, words [[word, start, end]] without tags, engine text).
    Each line may carry "tag" (e.g. "curious", "warmly", "softly", "confident", "happy", "pause"): eleven_v4 reads
    it as delivery direction and does not speak it. Tags never go in `say`, so the voice checker sees clean lines."""
    lines = [l for l in spec["lines"] if l.get("say")]
    if reuse_audio and reuse_words:
        words = [w for w in json.load(open(reuse_words, encoding="utf8")) if not TAG.match(w[0])]
        return reuse_audio, words, "reused take"
    vo = brand.get("voiceover", {})
    voice = vo.get("voice", "eleven:pHG3exaXQt8bmTWbaVOs")
    model = spec.get("voiceModel") or vo.get("modelPy") or "eleven_v4"
    def tags(l):
        t = l.get("tag")
        if not t or model not in ("eleven_v4", "eleven_v3"):
            return ""
        return "".join(f"[{x}] " for x in ([t] if isinstance(t, str) else t))
    text = " ".join(tags(l) + l["say"] for l in lines)
    key = hashlib.sha1((voice + model + text).encode()).hexdigest()[:12]
    out = os.path.join(tmp, "take-" + key)
    engine = f"elevenlabs {model} one take"
    if not os.path.exists(out + ".json"):
        job = {"say": text, "voice": voice, "rate": "", "out": out, "model": model}
        if model == "eleven_multilingual_v2":
            job["rate"] = vo.get("rate", "")
            job["settings"] = vo.get("settings", {})
        json.dump([job], open(os.path.join(tmp, "jobs.json"), "w"), ensure_ascii=False)
        try:
            subprocess.run([sys.executable, "-I", os.path.join(ENGINE, "scripts", "tts.py"), os.path.join(tmp, "jobs.json")], check=True)
        except subprocess.CalledProcessError:
            print("VOICE FALLBACK: ElevenLabs failed, used edge-tts hi-IN-MadhurNeural instead. Tell the user.")
            job = {"say": " ".join(l["say"] for l in lines), "voice": "hi-IN-MadhurNeural", "rate": "+10%", "out": out}
            json.dump([job], open(os.path.join(tmp, "jobs.json"), "w"), ensure_ascii=False)
            subprocess.run([sys.executable, "-I", os.path.join(ENGINE, "scripts", "tts.py"), os.path.join(tmp, "jobs.json")], check=True)
            open(os.path.join(tmp, "voice-fallback.txt"), "w").write("hi-IN-MadhurNeural")
            engine = "edge-tts hi-IN-MadhurNeural (fallback)"
    words = [w for w in json.load(open(out + ".json", encoding="utf8")) if not TAG.match(w[0])]
    n_script = sum(len(toks(l["say"])) for l in lines)
    if len(words) != n_script:
        print(f"Note: take has {len(words)} words, script {n_script}; word timings are matched in order")
    return out + ".mp3", words, engine


def line_word_ranges(spec):
    """Global word index range of each `say` line."""
    out, i = [], 0
    for l in spec["lines"]:
        n = len(toks(l.get("say", "")))
        out.append((i, i + n - 1))
        i += n
    return out


def write_voice_meta(tmp, words, engine, spec):
    ranges = line_word_ranges(spec)
    lines = []
    for a, b in ranges:
        if b >= a and b < len(words):
            lines.append({"start": 0.0, "words": words[a:b + 1]})
    json.dump({"engine": engine, "lines": lines}, open(os.path.join(tmp, "voice-meta.json"), "w"), ensure_ascii=False)


# ------------------------------------------------------------------ music
def eleven_music(prompt, seconds, out_mp3):
    key = os.environ.get("ELEVENLABS_API_KEY")
    if not key:
        raise RuntimeError("no ELEVENLABS_API_KEY")
    body = json.dumps({"prompt": prompt, "music_length_ms": int(min(max(seconds, 10), 120) * 1000),
                       "model_id": "music_v2_5", "force_instrumental": True}).encode()
    req = urllib.request.Request("https://api.elevenlabs.io/v1/music?output_format=mp3_48000_192", data=body,
                                 headers={"xi-api-key": key, "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        open(out_mp3, "wb").write(r.read())


def music_bed(spec, total, tmp, name):
    """Returns (path, source). spec["music"] is a prompt for Eleven Music (instrumental, no vocals)."""
    if os.environ.get("REEL_MUSIC"):  # a music file to use instead (tests, or a track the owner picked)
        return os.environ["REEL_MUSIC"], "file " + os.path.basename(os.environ["REEL_MUSIC"])
    prompt = spec.get("music")
    mp3 = os.path.join(tmp, "music-" + hashlib.sha1((prompt or name).encode()).hexdigest()[:10] + ".mp3")
    if prompt and not os.path.exists(mp3):
        try:
            eleven_music(prompt + " Instrumental only, no vocals, sits under a voiceover.", total + 1, mp3)
        except Exception as e:  # noqa: BLE001 - any failure falls back to the synth bed
            print(f"Music: Eleven Music failed ({e}); using the synth bed")
    if prompt and os.path.exists(mp3):
        return mp3, "eleven music v2.5"
    bed, sfx = os.path.join(tmp, "bed.wav"), os.path.join(tmp, "sfx.wav")
    seed = int(hashlib.sha1(name.encode()).hexdigest()[:8], 16)
    json.dump({"dur": total, "cuts": [0, total * 0.35, total * 0.7], "ticks": [], "seed": seed}, open(os.path.join(tmp, "bed.json"), "w"))
    subprocess.run([sys.executable, "-I", os.path.join(ENGINE, "scripts", "make_bed.py"), os.path.join(tmp, "bed.json"), bed, sfx], check=True)
    return bed, "synth bed (make_bed.py)"


SR = 48000


def load_audio(path):
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).copy()


def whoosh(dur, seed, gain=0.5):
    n = int(dur * SR)
    rng = np.random.default_rng(seed)
    x = rng.normal(0, 1, n)
    t = np.linspace(0, 1, n)
    cut = 0.02 + 0.35 * np.sin(np.pi * t) ** 2
    y, acc = np.zeros(n), 0.0
    for i in range(n):
        acc += cut[i] * (x[i] - acc)
        y[i] = acc
    y = (y - np.convolve(y, np.ones(64) / 64, "same")) * np.sin(np.pi * t) ** 1.5
    y /= np.abs(y).max() + 1e-9
    return np.stack([y * (1 - 0.3 * t), y * (0.7 + 0.3 * t)], 1) * gain


def thump(seed, gain=0.5):
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    y = np.sin(2 * np.pi * 70 * t) * np.exp(-t * 22) + rng.normal(0, 1, n) * np.exp(-t * 60) * 0.5
    return np.stack([y, y], 1) * gain


def pop(seed, gain=0.55):
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    rng = np.random.default_rng(seed)
    y = rng.normal(0, 1, n) * np.exp(-t * 40) * 0.5 + 0.3 * np.sin(2 * np.pi * 180 * t) * np.exp(-t * 18)
    y += sum(np.sin(2 * np.pi * f * t) * np.exp(-t * 7) * 0.08 for f in (2637, 3136, 3520, 4186))
    y /= np.abs(y).max()
    return np.stack([y, y], 1) * gain


def mix(vo_mp3, music_path, total, fx, out_wav, voice_wav):
    """fx: list of (clip ndarray, at seconds). Music loops with a crossfade and ducks under the voice."""
    n = int(total * SR)
    vo = load_audio(vo_mp3)
    out = np.zeros((n, 2), np.float32)
    out[: min(n, len(vo))] += vo[:n]
    mu = load_audio(music_path)
    xf = int(1.5 * SR)
    m = mu.copy()
    while len(m) < n and len(mu) > 2 * xf:
        ramp = np.linspace(0, 1, xf)[:, None]
        m = np.concatenate([m[:-xf], m[-xf:] * (1 - ramp) + mu[:xf] * ramp, mu[xf:]])
    m = np.pad(m, ((0, max(0, n - len(m))), (0, 0)))[:n]
    env = np.abs(np.pad(vo[:, 0], (0, max(0, n - len(vo))))[:n])
    win = int(0.25 * SR)
    env = np.convolve(env, np.ones(win) / win, "same")
    sp = np.clip(env / (env.max() * 0.15 + 1e-9), 0, 1)
    g = 0.42 - 0.24 * sp
    fade = np.ones(n)
    fl = int(1.0 * SR)
    fade[-fl:] = np.linspace(1, 0.2, fl)
    out += m * (g * fade)[:, None]
    for clip, at in fx:
        s = int(at * SR)
        if 0 <= s < n:
            out[s:s + len(clip)] += clip[: n - s]
    pk = np.abs(out).max()
    if pk > 0.98:
        out *= 0.98 / pk
    raw = out.astype(np.float32).tobytes()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ac", "2", "-ar", str(SR), "-i", "-",
                    "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", out_wav], input=raw, check=True)
    v = np.pad(vo[:, 0], (0, max(0, n - len(vo))))[:n].astype(np.float32)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "f32le", "-ac", "1", "-ar", str(SR), "-i", "-", voice_wav],
                   input=v.tobytes(), check=True)


# ------------------------------------------------------------------ render and encode
def render_video(render_frame, total, out_mp4, parts=None):
    """render_frame(t) -> PIL RGB 1080x1920. Renders in parallel processes (fork) when parts > 1."""
    n = int(round(total * FPS))
    parts = parts or max(1, min(4, os.cpu_count() or 1))
    tmp_parts = []

    def work(a, b, path):
        cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS),
               "-i", "-", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-pix_fmt", "yuv420p", path]
        pr = subprocess.Popen(cmd, stdin=subprocess.PIPE)
        for fi in range(a, b):
            pr.stdin.write(render_frame(fi / FPS).tobytes())
        pr.stdin.close()
        pr.wait()

    pids = []
    for k in range(parts):
        a, b = n * k // parts, n * (k + 1) // parts
        path = f"{out_mp4}.part{k}.mp4"
        tmp_parts.append(path)
        if parts == 1:
            work(a, b, path)
            continue
        pid = os.fork()
        if pid == 0:
            try:
                work(a, b, path)
            finally:
                os._exit(0)
        pids.append(pid)
    for pid in pids:
        os.waitpid(pid, 0)
    lst = out_mp4 + ".txt"
    open(lst, "w").write("".join(f"file '{os.path.abspath(p)}'\n" for p in tmp_parts))
    ff("-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", out_mp4)
    for p in tmp_parts + [lst]:
        os.remove(p)


def encode_final(video, audio, out, max_mb=9.5, seconds=40.0):
    """Two-pass so the upload stays under the size limit (config maxReelMB)."""
    kbps = int((max_mb * 8 * 1000 * 0.93) / seconds) - 130
    kbps = max(900, min(kbps, 4000))
    log = out + ".pl"
    ff("-i", video, "-c:v", "libx264", "-preset", "slow", "-b:v", f"{kbps}k", "-maxrate", f"{int(kbps * 1.6)}k",
       "-bufsize", f"{kbps * 2}k", "-pix_fmt", "yuv420p", "-pass", "1", "-passlogfile", log, "-an", "-f", "mp4", os.devnull)
    ff("-i", video, "-c:v", "libx264", "-preset", "slow", "-b:v", f"{kbps}k", "-maxrate", f"{int(kbps * 1.6)}k",
       "-bufsize", f"{kbps * 2}k", "-pix_fmt", "yuv420p", "-pass", "2", "-passlogfile", log, "-an", out + ".v.mp4")
    ff("-i", out + ".v.mp4", "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
       "-ar", "48000", "-shortest", "-movflags", "+faststart", out)
    for f in os.listdir(os.path.dirname(out) or "."):
        if f.startswith(os.path.basename(log)):
            os.remove(os.path.join(os.path.dirname(out) or ".", f))
    os.remove(out + ".v.mp4")


def check_sheet(render_frame, times, path):
    cols = 6
    rows = math.ceil(len(times) / cols)
    sheet = Image.new("RGB", (cols * 324, rows * 610), (30, 30, 30))
    d = ImageDraw.Draw(sheet)
    for i, t in enumerate(times):
        sheet.paste(render_frame(t).resize((324, 576)), ((i % cols) * 324, (i // cols) * 610))
        d.text(((i % cols) * 324 + 8, (i // cols) * 610 + 580), f"{t:.1f}s", fill=(255, 255, 255), font=font("bold", 22))
    sheet.save(path)


def out_paths(spec_path):
    name = os.path.splitext(os.path.basename(spec_path))[0]
    if not re.fullmatch(r"[a-z0-9-]+", name):
        raise SystemExit("Reel file name: a-z, 0-9, - only")
    tmp = os.path.join(ENGINE, "out", name)
    os.makedirs(tmp, exist_ok=True)
    out_dir = os.path.abspath(os.environ.get("REEL_OUT_DIR") or os.path.join(ENGINE, "..", "reels"))
    os.makedirs(out_dir, exist_ok=True)
    return name, tmp, out_dir


def parse_args():
    a = sys.argv[1:]
    if not a:
        raise SystemExit("Pass a reel file, e.g. reels/brandzen-x.json [--preview] [--reuse-voice take.mp3 words.json]")
    spec_path = a[0]
    preview = "--preview" in a
    reuse = None
    if "--reuse-voice" in a:
        i = a.index("--reuse-voice")
        reuse = (a[i + 1], a[i + 2])
    return spec_path, preview, reuse


# ------------------------------------------------------------------ captions (shared styles)
def caption_bold(img, text, y, pop_=1.0, size=76):
    """Big white words with a dark outline, highlighted words (*word*) in the accent colour."""
    d = ImageDraw.Draw(img)
    f = font("black", size)
    words, on = [], False
    for t in text.split():
        on = on or t.startswith("*")
        words.append((t.replace("*", ""), on))
        if t.rstrip(".,?!:;").endswith("*") or t.endswith("*"):
            on = False
    gap = f.getlength(" ") + 24
    lines, cur, wid = [], [], 0
    for w_, hl in words:
        ww = f.getlength(w_)
        if cur and wid + gap + ww > 920:
            lines.append(cur)
            cur, wid = [], 0
        cur.append((w_, hl, ww))
        wid += (gap if len(cur) > 1 else 0) + ww
    lines.append(cur)
    scale = 0.86 + 0.14 * min(1, max(0, pop_))
    layer = Image.new("RGBA", (W, 100 * len(lines) + 40), (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    for n, ln in enumerate(lines):
        total = sum(x[2] for x in ln) + gap * (len(ln) - 1)
        x = (W - total) / 2
        yy = 60 + n * 92
        for w_, hl, ww in ln:
            ld.text((x, yy), w_, font=f, fill=(255, 122, 47) if hl else (255, 255, 255), anchor="lm", stroke_width=8, stroke_fill=(11, 10, 18))
            x += ww + gap
    if scale < 0.999:
        layer = layer.resize((int(layer.width * scale), int(layer.height * scale)), Image.BILINEAR)
    img.paste(layer, (int((W - layer.width) / 2), int(y - layer.height / 2)), layer)
