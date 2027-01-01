"""voice_check.py: measures a reel's voiceover and says whether it sounds made by a machine.

Owner, 2026-12-29: the cat-hook reel's voice sounded AI-made: words repeated themselves and the pauses
fell where no person would pause. This check measures; it never guesses from the script alone.

Usage (from the repo root):
  python3 -I engine/scripts/voice_check.py --spec engine/reels/<file>.json \
      --audio engine/out/<name>/voice.wav [--meta engine/out/<name>/voice-meta.json] \
      [--post brand/queue/<date>/post.json] [--skip 0] [--asr auto|whisper|eleven|none] \
      [--require-transcript] --out brand/queue/<date>/voice-check.json
  Script only (before voicing, costs nothing):
  python3 -I engine/scripts/voice_check.py --spec engine/reels/<file>.json --out /tmp/script-check.json

--audio is best the voice-only track that the reel makers write to engine/out/<name>/voice.wav.
A finished reel (mp4) also works; use --skip with the hook clip's seconds. Music under the voice makes
the pause numbers less exact, and the report says so.

Checks (each is measured, each failure names where it is):
  engine      the voice came from the free fallback voice (edge-tts) instead of ElevenLabs
  script      Hindi typed in Roman letters inside `say` (read with an English accent), "..." dead air
  pauses      pauses at places with no comma or full stop, dead air, and machine-regular gaps
              (every line end the same length: lines made one by one and joined with a fixed gap)
  rate        words per minute, overall and per line
  pitch       how much the voice moves up and down (flat = robotic)
  repeats     the same word or words said twice in a row when the script has them once
              (from the transcript, and from the audio itself: two stretches that sound identical)
  transcript  what an independent speech-to-text model hears, against the script (missed, swapped
              or mispronounced words)

Exit code 0 = PASS, 1 = FAIL, 2 = could not run. The JSON report is written either way.
"""
import argparse, difflib, json, math, os, re, subprocess, sys, tempfile, unicodedata, urllib.request

import numpy as np

SR = 16000
HOP = 0.01  # seconds per analysis frame

# ---------------------------------------------------------------- text helpers
PUNCT_END = re.compile(r"(\.\.\.|…|[.?!।])[\"'”’)]*$")
PUNCT_SOFT = re.compile(r"[,;:—–-][\"'”’)]*$")
# Common Hindi words that should be in Devanagari inside `say` (Roman letters get an English accent).
ROMAN_HINDI = set("""
hai hain tha thi the ho hoga hogi nahi nahin na kya kyun kyon kaise kab kahan kaun koi kuch sab
aap aapka aapki aapke tum tumhara hum humara mera meri mere apna apni apne yeh ye woh wo is us
ka ki ke ko se mein me par pe tak aur ya bhi hi toh to jab tab phir fir lekin magar agar
wala wali wale karo kare karna karte karta karti kiya kiye kar raha rahi rahe gaya gayi gaye
dekho dekha dekhi socho suno bolo likho padho chahiye chahte milega milegi lagta lagti lage
abhi aaj kal din raat saal mahina dukaan dukan grahak paisa paise bahut zyada kam accha achha
acchi bura sahi galat pehle baad sirf bas haan ji bhai yaar matlab samjho isliye kyunki
billi dekh dekhe padhe padhna banayi banaya banai sabak seedha seedhi aisi aisa aise jaisi jaisa jaise mohalla mohalle
barf saal wahi wali koi saath toli lage laga dukaan dukan likho likha chahiye bola bolo god ghar log logon
baat baatein naya nayi naye purana purani bada badi chhota chhoti pura poora poori sabse pyaar khushi tyohaar
""".split())
DEV = re.compile(r"[\u0900-\u097F]")
LAT = re.compile(r"[A-Za-z]")

CONS = {
    "क": "k", "ख": "k", "ग": "g", "घ": "g", "ङ": "n", "च": "c", "छ": "c", "ज": "j", "झ": "j", "ञ": "n",
    "ट": "t", "ठ": "t", "ड": "d", "ढ": "d", "ण": "n", "त": "t", "थ": "t", "द": "d", "ध": "d", "न": "n",
    "प": "p", "फ": "f", "ब": "b", "भ": "b", "म": "m", "य": "y", "र": "r", "ल": "l", "ळ": "l", "व": "v",
    "श": "s", "ष": "s", "स": "s", "ह": "h", "क़": "k", "ख़": "k", "ग़": "g", "ज़": "j", "फ़": "f",
    "ड़": "r", "ढ़": "r", "ऱ": "r", "ं": "n", "ँ": "n",
}


def skeleton(word):
    """Consonant skeleton that is the same for a word in Devanagari or Roman letters (फ़ेस्टिवल ~ festival)."""
    w = word.lower().strip()
    w = re.sub(r"[^\w\u0900-\u097F]|[\u0964\u0965]", "", w)
    if DEV.search(w):
        w = w.replace("\u093c", "")  # nukta: क़ -> क (map above covers the common ones)
        out = "".join(CONS.get(ch, "") for ch in w)
    else:
        for a, b in (("ch", "c"), ("sh", "s"), ("th", "t"), ("dh", "d"), ("bh", "b"), ("kh", "k"), ("gh", "g"),
                     ("jh", "j"), ("ph", "f"), ("w", "v"), ("z", "j"), ("q", "k"), ("x", "ks"), ("ck", "k")):
            w = w.replace(a, b)
        w = re.sub(r"c(?=[eiy])", "s", w).replace("c", "k")
        out = re.sub(r"[aeiou]", "", w)
        # A Roman "c" from Hindi (chalo) was mapped to c above before the k rule: keep c for "ch" words.
    out = re.sub(r"(.)\1+", r"\1", out)
    return out or w[:1]


def same_word(a, b):
    sa, sb = skeleton(a), skeleton(b)
    if sa == sb:
        return True
    return difflib.SequenceMatcher(None, sa, sb).ratio() >= 0.66


def tokens(text):
    return [t for t in text.replace("*", "").split() if re.search(r"[\w\u0900-\u097F]", t)]


# ---------------------------------------------------------------- audio helpers
def load(path, skip):
    cmd = ["ffmpeg", "-v", "error", "-ss", str(skip), "-i", path, "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    raw = subprocess.run(cmd, capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()


def frames_db(x):
    win, hop = int(0.03 * SR), int(HOP * SR)
    n = max(1, 1 + (len(x) - win) // hop)
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    f = x[np.minimum(idx, len(x) - 1)]
    rms = np.sqrt((f ** 2).mean(axis=1) + 1e-12)
    return 20 * np.log10(rms + 1e-9), f


def speech_mask(db, mixed):
    loud = np.percentile(db, 90)
    floor = np.percentile(db, 15)
    # Voice-only track: silence is far below speech. Mixed reel: music fills the gaps, so the line sits
    # closer to the speech level.
    thr = max(floor + 6, loud - (16 if mixed else 30))
    m = db > thr
    # close tiny holes (stop consonants) and drop blips
    m = close_runs(m, False, 6)
    m = close_runs(m, True, 5)
    return m, thr


def close_runs(mask, value, max_len):
    m = mask.copy()
    i = 0
    while i < len(m):
        if m[i] == value:
            j = i
            while j < len(m) and m[j] == value:
                j += 1
            if j - i <= max_len and i > 0 and j < len(m):
                m[i:j] = not value
            i = j
        else:
            i += 1
    return m


def runs(mask, value):
    out, i = [], 0
    while i < len(mask):
        if mask[i] == value:
            j = i
            while j < len(mask) and mask[j] == value:
                j += 1
            out.append((i, j))
            i = j
        else:
            i += 1
    return out


def pitch_track(x, mask):
    win, hop = int(0.04 * SR), int(HOP * SR)
    lo, hi = int(SR / 350), int(SR / 70)
    f0 = []
    for k in np.nonzero(mask)[0][::2]:
        seg = x[k * hop: k * hop + win]
        if len(seg) < win:
            continue
        seg = seg - seg.mean()
        ac = np.correlate(seg, seg, "full")[win - 1:]
        if ac[0] <= 0:
            continue
        ac = ac / ac[0]
        lag = lo + int(np.argmax(ac[lo:hi]))
        if ac[lag] > 0.5:
            f0.append(SR / lag)
    return np.array(f0)


def mel_frames(x):
    win, hop, nfft, nb = int(0.025 * SR), int(HOP * SR), 512, 40
    n = max(1, 1 + (len(x) - win) // hop)
    idx = np.arange(win)[None, :] + hop * np.arange(n)[:, None]
    f = x[np.minimum(idx, len(x) - 1)] * np.hanning(win)
    spec = np.abs(np.fft.rfft(f, nfft)) ** 2
    mel = lambda hz: 2595 * np.log10(1 + hz / 700)
    pts = 700 * (10 ** (np.linspace(mel(80), mel(7600), nb + 2) / 2595) - 1)
    bins = np.floor((nfft + 1) * pts / SR).astype(int)
    fb = np.zeros((nb, nfft // 2 + 1))
    for b in range(nb):
        l, c, r = bins[b], bins[b + 1], bins[b + 2]
        fb[b, l:c] = (np.arange(l, c) - l) / max(1, c - l)
        fb[b, c:r] = (r - np.arange(c, r)) / max(1, r - c)
    m = np.log(spec @ fb.T + 1e-8)
    m = m - m.mean(axis=1, keepdims=True)
    return m / (np.linalg.norm(m, axis=1, keepdims=True) + 1e-8)


def audio_repeats(x, mask):
    """Two stretches of speech (0.3 s or more, 0.2 to 1.5 s apart) that sound the same: a looped word."""
    m = mel_frames(x)
    n = min(len(m), len(mask))
    m, mask = m[:n], mask[:n]
    hits = []
    k = 30  # 0.3 s
    for lag in range(20, 150):
        if lag + k >= n:
            break
        sim = (m[:-lag] * m[lag:]).sum(axis=1)
        both = mask[:-lag] & mask[lag:]
        sim = np.where(both, sim, 0)
        smooth = np.convolve(sim, np.ones(k) / k, "valid")
        for i in np.nonzero(smooth > 0.86)[0]:
            hits.append((i * HOP, (i + lag) * HOP, lag * HOP, float(smooth[i])))
    # keep the best hit per region
    hits.sort(key=lambda h: -h[3])
    kept = []
    for h in hits:
        if all(abs(h[0] - g[0]) > 0.6 for g in kept):
            kept.append(h)
    return sorted(kept)[:10]


# ---------------------------------------------------------------- transcript
def transcribe(path, skip, mode):
    """Returns (engine, [(word, start, end)]) or (None, reason)."""
    tried = []
    if mode in ("auto", "whisper"):
        try:
            from faster_whisper import WhisperModel
            size = os.environ.get("VOICE_CHECK_WHISPER", "medium")
            model = WhisperModel(size, device="cpu", compute_type="int8")
            with tempfile.TemporaryDirectory() as d:
                wav = os.path.join(d, "a.wav")
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(skip), "-i", path, "-ac", "1", "-ar", "16000", wav], check=True)
                segs, _ = model.transcribe(wav, language="hi", word_timestamps=True, vad_filter=False,
                                           condition_on_previous_text=False, beam_size=5)
                words = [(w.word.strip(), w.start, w.end) for s in segs for w in (s.words or []) if w.word.strip()]
            return f"whisper-{size}", words
        except Exception as e:  # not installed or model not reachable
            tried.append(f"whisper: {e.__class__.__name__}: {str(e)[:120]}")
            if mode == "whisper":
                return None, "; ".join(tried)
    if mode in ("auto", "eleven"):
        key = os.environ.get("ELEVENLABS_API_KEY")
        if not key:
            tried.append("eleven: no ELEVENLABS_API_KEY")
        else:
            try:
                with tempfile.TemporaryDirectory() as d:
                    mp3 = os.path.join(d, "a.mp3")
                    subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", str(skip), "-i", path, "-ac", "1", "-b:a", "96k", mp3], check=True)
                    data = open(mp3, "rb").read()
                b = "----voicecheck7d1"
                body = (f"--{b}\r\nContent-Disposition: form-data; name=\"model_id\"\r\n\r\nscribe_v1\r\n"
                        f"--{b}\r\nContent-Disposition: form-data; name=\"language_code\"\r\n\r\nhin\r\n"
                        f"--{b}\r\nContent-Disposition: form-data; name=\"tag_audio_events\"\r\n\r\nfalse\r\n"
                        f"--{b}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"a.mp3\"\r\nContent-Type: audio/mpeg\r\n\r\n").encode() + data + f"\r\n--{b}--\r\n".encode()
                req = urllib.request.Request("https://api.elevenlabs.io/v1/speech-to-text", data=body,
                                             headers={"xi-api-key": key, "Content-Type": f"multipart/form-data; boundary={b}"})
                with urllib.request.urlopen(req, timeout=180) as r:
                    res = json.load(r)
                words = [(w["text"].strip(), w["start"], w["end"]) for w in res.get("words", []) if w.get("type") == "word"]
                return "elevenlabs-scribe", words
            except Exception as e:
                tried.append(f"eleven: {str(e)[:160]}")
    return None, "; ".join(tried) or "transcript check switched off"


def align(script_toks, heard):
    """Word alignment (edit distance, a fuzzy skeleton match counts as the same word).
    Returns the differences and the word error rate."""
    n, m = len(script_toks), len(heard)
    eq = [[same_word(script_toks[i], heard[j][0]) for j in range(m)] for i in range(n)]
    D = np.zeros((n + 1, m + 1), dtype=int)
    D[:, 0] = np.arange(n + 1)
    D[0, :] = np.arange(m + 1)
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            D[i, j] = min(D[i - 1, j - 1] + (0 if eq[i - 1][j - 1] else 1), D[i - 1, j] + 1, D[i, j - 1] + 1)
    ops, i, j = [], n, m
    while i > 0 or j > 0:
        if i > 0 and j > 0 and D[i, j] == D[i - 1, j - 1] + (0 if eq[i - 1][j - 1] else 1):
            if not eq[i - 1][j - 1]:
                ops.append({"type": "heard differently", "script": script_toks[i - 1], "heard": heard[j - 1][0], "at": round(heard[j - 1][1], 2)})
            i, j = i - 1, j - 1
        elif i > 0 and D[i, j] == D[i - 1, j] + 1:
            ops.append({"type": "missing", "script": script_toks[i - 1]})
            i -= 1
        else:
            ops.append({"type": "extra", "heard": heard[j - 1][0], "at": round(heard[j - 1][1], 2)})
            j -= 1
    return ops[::-1], int(D[n, m]) / max(1, n)


def transcript_repeats(script_toks, heard):
    sk = [skeleton(t) for t in script_toks]
    script_pairs = {(sk[i], sk[i + 1]) for i in range(len(sk) - 1)}
    script_bi = {tuple(sk[i:i + 4]) for i in range(len(sk) - 3)}
    out = []
    hs = [skeleton(w) for w, *_ in heard]
    for i in range(len(hs) - 1):
        if hs[i] == hs[i + 1] and len(hs[i]) > 1 and (hs[i], hs[i]) not in script_pairs:
            out.append({"words": f"{heard[i][0]} {heard[i + 1][0]}", "at": round(heard[i][1], 2)})
    for i in range(len(hs) - 3):
        if hs[i:i + 2] == hs[i + 2:i + 4] and tuple(hs[i:i + 4]) not in script_bi:
            out.append({"words": " ".join(w for w, *_ in heard[i:i + 4]), "at": round(heard[i][1], 2)})
    return out


# ---------------------------------------------------------------- hard words, one at a time
# A speech model that hears a whole sentence fixes small slips from context ("मलयालम" comes out right even
# when the voice said it wrong). So every hard word (names, places, English words, regional words) is cut
# out alone, with silence around it, and transcribed again without any context. Owner, 2027-01-01:
# "Malayalam spell is wrong in voice ... needs perfection from checker".
VOWEL_SIGNS = {"ा": "aa", "ि": "i", "ी": "ii", "ु": "u", "ू": "uu", "ृ": "ri", "े": "e", "ै": "ai", "ो": "o", "ौ": "au",
               "ॅ": "e", "ॉ": "o", "ं": "n", "ँ": "n", "ः": "h"}
INDEP = {"अ": "a", "आ": "aa", "इ": "i", "ई": "ii", "उ": "u", "ऊ": "uu", "ऋ": "ri", "ए": "e", "ऐ": "ai", "ओ": "o", "औ": "au",
         "ऑ": "o", "ऍ": "e"}
PH_CONS = {"क": "k", "ख": "kh", "ग": "g", "घ": "gh", "ङ": "n", "च": "ch", "छ": "chh", "ज": "j", "झ": "jh", "ञ": "n",
           "ट": "T", "ठ": "Th", "ड": "D", "ढ": "Dh", "ण": "N", "त": "t", "थ": "th", "द": "d", "ध": "dh", "न": "n",
           "प": "p", "फ": "ph", "ब": "b", "भ": "bh", "म": "m", "य": "y", "र": "r", "ल": "l", "ळ": "L", "ऴ": "zh", "व": "v",
           "श": "sh", "ष": "sh", "स": "s", "ह": "h"}
NUKTA = {"क": "q", "ख": "kh", "ग": "g", "ज": "z", "फ": "f", "ड": "R", "ढ": "Rh"}


def phonetic(word):
    """A sound spelling that keeps vowels, so 'मलयालम' (malayaalam) and 'मल्यालम' (malyaalam) differ."""
    w = unicodedata.normalize("NFC", word)
    w = re.sub(r"[^\w\u0900-\u097F]|[\u0964\u0965]", "", w).replace("\u200d", "").replace("\u200c", "")
    if not DEV.search(w):
        w = w.lower()
        for a, b in (("ee", "ii"), ("oo", "uu"), ("w", "v"), ("ph", "f"), ("q", "k"), ("x", "ks"), ("ck", "k"), ("z", "j")):
            w = w.replace(a, b)
        w = re.sub(r"c(?=[eiy])", "s", w)
        w = re.sub(r"c(?!h)", "k", w)
        return w
    out, chars = [], list(unicodedata.normalize("NFD", w))
    i = 0
    while i < len(chars):
        ch = chars[i]
        nxt = chars[i + 1] if i + 1 < len(chars) else ""
        if ch in PH_CONS:
            c = PH_CONS[ch]
            if nxt == "\u093c":
                c = NUKTA.get(ch, c)
                i += 1
                nxt = chars[i + 1] if i + 1 < len(chars) else ""
            out.append(c)
            if nxt == "\u094d":
                i += 2
                continue
            if nxt in ("ं", "ँ", "ः"):
                out.append("a" + VOWEL_SIGNS[nxt])
                i += 2
                continue
            if nxt in VOWEL_SIGNS:
                out.append(VOWEL_SIGNS[nxt])
                i += 2
                continue
            out.append("a")  # inherent vowel; the final one is dropped below (Hindi drops it at a word end)
        elif ch in INDEP:
            out.append(INDEP[ch])
        elif ch in VOWEL_SIGNS:
            out.append(VOWEL_SIGNS[ch])
        i += 1
    s = "".join(out)
    if len(s) > 2 and s.endswith("a") and not s.endswith("aa") and out and out[-1] == "a":
        s = s[:-1]
    # Coarsen what speech-to-text spells either way.
    s = s.lower().replace("aa", "a").replace("ii", "i").replace("uu", "u").replace("w", "v").replace("z", "j")
    return s


def loose(p):
    p = p.replace("aa", "a").replace("ii", "i").replace("uu", "u").replace("ee", "i").replace("oo", "u")
    p = p.replace("ph", "f").replace("sh", "s").replace("th", "t").replace("dh", "d").replace("kh", "k").replace("gh", "g").replace("bh", "b").replace("jh", "j").replace("chh", "ch")
    return re.sub(r"(.)\1+", r"\1", p)


def hard_words(spec, lines):
    """(line, index in the script, say word) of every word that a Hindi voice may say wrong."""
    scenes = [s for s in (spec.get("scenes") or spec.get("beats") or spec.get("lines") or []) if s.get("say")]
    extra = {w.strip("*.,?!") for w in spec.get("checkWords", [])}
    out, k = [], 0
    for n, s in enumerate(scenes, 1):
        say = tokens(s["say"])
        text = tokens(s.get("text", "")) if s.get("text") else []
        for i, t in enumerate(say):
            roman = re.sub(r"[^A-Za-z]", "", text[i]) if len(text) == len(say) else ""
            bare = re.sub(r"[^\w\u0900-\u097F]|[\u0964\u0965]", "", t)
            hard = (
                bare in extra or LAT.search(t) is not None
                or re.search("[फज]\u093c", unicodedata.normalize("NFD", t)) is not None or "ळ" in t or "ऴ" in t
                or (roman[:1].isupper() and roman.lower() not in ROMAN_HINDI and len(bare) >= 3)
                or (roman and roman.lower() not in ROMAN_HINDI and len(roman) >= 6)
            )
            if hard:
                out.append((n, k, t))
            k += 1
    return out


def syllables(x):
    """Vowel peaks in a short clip: a rough count of syllables actually spoken."""
    if len(x) < int(0.1 * SR):
        return 0
    hop = int(0.01 * SR)
    spec = np.abs(np.fft.rfft(np.lib.stride_tricks.sliding_window_view(x, int(0.025 * SR))[::hop] * np.hanning(int(0.025 * SR)), 512))
    f = np.fft.rfftfreq(512, 1 / SR)
    band = spec[:, (f > 300) & (f < 2500)].sum(axis=1)
    e = 20 * np.log10(band + 1e-9)
    e = np.convolve(e, np.ones(5) / 5, "same")
    thr = e.max() - 18
    peaks, last = 0, -99
    for i in range(1, len(e) - 1):
        if e[i] > thr and e[i] >= e[i - 1] and e[i] > e[i + 1]:
            lo = e[max(0, i - 8):i].min() if i > 0 else e[i]
            if e[i] - lo >= 2.0 and i - last >= 9:
                peaks += 1
                last = i
    return peaks


def expected_syllables(word):
    p = phonetic(word)
    return max(1, len(re.findall(r"[aeiou]+", p)))


def isolate(x, timeline, picks, path):
    """Writes the hard words one after another with 1.2 s of silence between them. Returns their spans."""
    gap = np.zeros(int(1.2 * SR), dtype=np.float32)
    parts, spans, t = [gap], [], 1.2
    for _, k, word in picks:
        if k >= len(timeline):
            continue
        _, s, e = timeline[k]
        a, b = max(0, int((s - 0.06) * SR)), min(len(x), int((e + 0.08) * SR))
        clip = x[a:b].copy()
        fade = min(len(clip) // 4, int(0.02 * SR))
        if fade:
            clip[:fade] *= np.linspace(0, 1, fade)
            clip[-fade:] *= np.linspace(1, 0, fade)
        spans.append((k, word, t, t + len(clip) / SR, syllables(clip), a / SR, b / SR))
        parts += [clip, gap]
        t += len(clip) / SR + 1.2
    y = np.concatenate(parts)
    pcm = (np.clip(y, -1, 1) * 32767).astype("<i2").tobytes()
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "s16le", "-ar", str(SR), "-ac", "1", "-i", "-", path], input=pcm, check=True)
    return spans


# ---------------------------------------------------------------- main
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--audio", help="voice.wav, or the reel; leave out to check only the script before voicing (free)")
    ap.add_argument("--meta")
    ap.add_argument("--post")
    ap.add_argument("--engine", help="voice engine text, e.g. post.json voice")
    ap.add_argument("--skip", type=float, default=0.0)
    ap.add_argument("--asr", default="auto", choices=["auto", "whisper", "eleven", "none"])
    ap.add_argument("--transcript", help="JSON [[word, start, end], ...] from a speech-to-text run done elsewhere (must hear the audio, not echo the script)")
    ap.add_argument("--hard-words-transcript", help="JSON [[word, start, end], ...] of the hard-words file (written next to --out as *-hard-words.wav), transcribed elsewhere")
    ap.add_argument("--pronunciations", default=os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "brand", "pronunciations.json"))
    ap.add_argument("--require-transcript", action="store_true")
    ap.add_argument("--out", required=True)
    a = ap.parse_args()

    spec = json.load(open(a.spec, encoding="utf8"))
    lines = [s["say"] for s in spec.get("scenes") or spec.get("beats") or spec.get("lines") or [] if s.get("say")]
    script_toks = [t for l in lines for t in tokens(l)]
    line_end_idx = set(np.cumsum([len(tokens(l)) for l in lines]) - 1)
    engine = a.engine
    if not engine and a.post and os.path.exists(a.post):
        engine = json.load(open(a.post, encoding="utf8")).get("voice")
    mixed = bool(a.audio) and a.audio.lower().endswith((".mp4", ".mov", ".m4v")) or "reel" in os.path.basename(a.audio or "").lower()

    fails, warns, info = [], [], {}

    # ---- engine
    if engine and re.search(r"edge|neural|fallback|madhur|swara", engine, re.I):
        fails.append(f"engine: made with the free fallback voice ({engine}). It is the robotic voice; re-voice with ElevenLabs.")

    # ---- script lint
    roman = []
    for n, l in enumerate(lines, 1):
        for t in tokens(l):
            w = re.sub(r"[^A-Za-z]", "", t).lower()
            if w in ROMAN_HINDI:
                roman.append(f"line {n}: {t}")
        if re.search(r"\.\.\.|…", l):
            warns.append(f"script line {n}: '...' makes the voice stop dead; use a comma or a full stop where a person would breathe.")
        run = 0
        for t in tokens(l):
            run = 0 if (PUNCT_END.search(t) or PUNCT_SOFT.search(t)) else run + 1
            if run >= 14:
                warns.append(f"script line {n}: 14+ words without a comma; the voice has nowhere natural to breathe.")
                break
        if re.search(r"\d", l):
            warns.append(f"script line {n}: digits in `say`; spell numbers out as spoken.")
    # Words the owner heard said wrong: each correction is a rule, so the same mistake never comes back.
    if a.pronunciations and os.path.exists(a.pronunciations):
        rules = json.load(open(a.pronunciations, encoding="utf8")).get("rules", [])
        bare = lambda t: re.sub(r"[^\w\u0900-\u097F]|[\u0964\u0965]", "", t).lower()
        for n, l in enumerate(lines, 1):
            for t in tokens(l):
                for r in rules:
                    if bare(t) in {bare(w) for w in r.get("wrong", [])}:
                        use = r.get("use")
                        fails.append(f"pronunciation: line {n} spells '{r['word']}' as '{t}', which the owner heard said wrong ({r.get('when', '')})."
                                     + (f" Write it as '{use}'." if use else " No approved spelling yet: ask the owner, or leave the word out."))
    latin = [t for l in lines for t in tokens(l) if LAT.search(t) and re.sub(r"[^A-Za-z]", "", t).lower() not in ROMAN_HINDI]
    if len(latin) >= 3:
        warns.append(f"script: {len(latin)} English words in Roman letters inside `say` ({', '.join(latin[:6])}). A Hindi voice switches accent on them; write them in Devanagari as they sound (wish → विश).")
    if len(roman) >= 2:
        fails.append("script: Hindi typed in Roman letters inside `say` (read with an English accent): " + ", ".join(roman[:8]))
    elif roman:
        warns.append("script: Hindi typed in Roman letters inside `say`: " + roman[0])

    if not a.audio:  # script-only check, before any voice credits are spent
        verdict = "FAIL" if fails else "PASS"
        rep = {"verdict": verdict, "failed": fails, "warnings": warns, "measured": {"script_words": len(script_toks)},
               "spec": a.spec, "note": "Script only, before voicing. Run again on the voice after rendering."}
        json.dump(rep, open(a.out, "w", encoding="utf8"), ensure_ascii=False, indent=1)
        print(json.dumps({"verdict": verdict, "failed": fails, "warnings": warns}, ensure_ascii=False, indent=1))
        sys.exit(0 if verdict == "PASS" else 1)

    # ---- audio
    try:
        x = load(a.audio, a.skip)
    except Exception as e:
        rep = {"verdict": "FAIL", "error": f"could not read audio: {e}"}
        json.dump(rep, open(a.out, "w", encoding="utf8"), ensure_ascii=False, indent=1)
        print(json.dumps(rep))
        sys.exit(2)
    db, _ = frames_db(x)
    mask, thr = speech_mask(db, mixed)
    sp = runs(mask, True)
    if not sp:
        fails.append("audio: no speech found")
        first = last = 0
    else:
        first, last = sp[0][0], sp[-1][1]
    pauses = [(i * HOP, (j - i) * HOP) for i, j in runs(mask[first:last], False)]
    pauses = [(s + first * HOP, d) for s, d in pauses if d >= 0.12]
    speech_time = max(0.1, (last - first) * HOP - sum(d for _, d in pauses if d >= 0.3))
    info["speech_seconds"] = round((last - first) * HOP, 2)
    info["pauses"] = [{"at": round(s, 2), "len": round(d, 2)} for s, d in pauses]
    if mixed:
        warns.append("audio: checked on the mixed reel (music under the voice), so pause lengths are approximate; pass the voice-only track for exact numbers.")

    # word timeline: from TTS meta (exact for our own voice) or the transcript
    timeline = None
    if a.meta and os.path.exists(a.meta):
        meta = json.load(open(a.meta, encoding="utf8"))
        timeline = [(w, l["start"] + s, l["start"] + e) for l in meta.get("lines", []) for w, s, e in l.get("words", [])]
        if meta.get("engine") and not engine:
            engine = meta["engine"]

    # ---- transcript
    if a.transcript:
        asr_engine, heard = "given transcript", [tuple(w) for w in json.load(open(a.transcript, encoding="utf8"))]
    else:
        asr_engine, heard = (None, "switched off") if a.asr == "none" else transcribe(a.audio, a.skip, a.asr)
    if asr_engine:
        ops, wer = align(script_toks, heard)
        info["transcript_engine"] = asr_engine
        info["transcript"] = " ".join(w for w, *_ in heard)
        info["word_error_rate"] = round(wer, 3)
        info["differences"] = ops[:40]
        reps = transcript_repeats(script_toks, heard)
        info["repeats_heard"] = reps
        if reps:
            fails.append("repeats: the voice says words twice that the script has once: " + "; ".join(f"'{r['words']}' at {r['at']}s" for r in reps[:5]))
        extra = [o for o in ops if o["type"] == "extra"]
        if extra:
            warns.append("transcript: heard words that are not in the script (a slurred or added word); listen at " + ", ".join(f"{o['at']}s ('{o['heard']}')" for o in extra[:5]))
        if wer > 0.30:
            fails.append(f"transcript: {round(wer * 100)}% of the script is missing, swapped or not understood ({asr_engine}). See differences.")
        elif wer > 0.18:
            warns.append(f"transcript: {round(wer * 100)}% word differences ({asr_engine}); check the listed words for wrong pronunciation.")
        if timeline is None:
            timeline = list(heard)
    else:
        info["transcript_engine"] = None
        info["transcript_note"] = heard
        msg = f"transcript: could not run ({heard}); repeats and mispronunciations were not checked by ear-model."
        (fails if a.require_transcript else warns).append(msg)

    # ---- audio repeats (identical-sounding stretches); only meaningful on the voice-only track
    if not mixed:
        ar = audio_repeats(x, mask)
        intended = sum(skeleton(script_toks[i]) == skeleton(script_toks[i + 1]) for i in range(len(script_toks) - 1))
        info["identical_stretches"] = [{"at": round(h[0], 2), "again_at": round(h[1], 2), "similarity": round(h[3], 3)} for h in ar]
        # Copy-exact audio (0.97+) is a loop or splice, never a person. Merely very similar (0.92+) stretches
        # are allowed up to the number of words the script itself repeats on purpose ("गोड गोड").
        exact = [h for h in ar if h[3] >= 0.97]
        similar = sorted([h for h in ar if 0.92 <= h[3] < 0.97], key=lambda h: -h[3])[intended:]
        bad = sorted(exact + similar)
        if bad:
            fails.append("repeats: the same sound plays twice in a row (looped or doubled word) at " + ", ".join(f"{h[0]:.2f}s" for h in bad[:4]))
        elif intended and any(h[3] >= 0.92 for h in ar):
            warns.append("repeats: a repeated stretch matches the word the script repeats on purpose; listen once at " + ", ".join(f"{h[0]:.2f}s" for h in ar if h[3] >= 0.92))

    # ---- pauses against punctuation
    if timeline:
        # Each pause belongs to the gap between two words whose middle is nearest the pause's middle
        # (a quiet word ending makes the measured pause start a little early).
        gap_mid = np.array([(timeline[i][2] + timeline[i + 1][1]) / 2 for i in range(len(timeline) - 1)] + [timeline[-1][2] + 0.2])
        n_tok = len(script_toks)
        sentence_gaps, line_gaps, misplaced, dead = [], [], [], []
        for s, d in pauses:
            k = int(np.argmin(np.abs(gap_mid - (s + d / 2))))
            if abs(gap_mid[k] - (s + d / 2)) > 0.45:
                continue
            # map timeline word k to a script token (same index when the timeline is our TTS)
            ti = min(n_tok - 1, round(k * n_tok / max(1, len(timeline))))
            tok = script_toks[ti]
            if ti in line_end_idx:
                line_gaps.append(d)
                sentence_gaps.append(d)
            elif PUNCT_END.search(tok):
                sentence_gaps.append(d)
            elif PUNCT_SOFT.search(tok):
                pass
            elif d >= 0.35:
                misplaced.append((s, d, tok))
            if d > 1.3:
                dead.append((s, d))
        info["pause_at_sentence_ends"] = [round(g, 2) for g in sentence_gaps]
        info["pauses_without_punctuation"] = [{"at": round(s, 2), "len": round(d, 2), "after": t} for s, d, t in misplaced]
        if len(misplaced) >= 2 or any(d >= 0.7 for _, d, _ in misplaced):
            fails.append("pauses: the voice stops where the script has no comma or full stop: " + ", ".join(f"after '{t}' ({d:.2f}s at {s:.2f}s)" for s, d, t in misplaced[:5]))
        if dead:
            fails.append("pauses: dead air " + ", ".join(f"{d:.2f}s at {s:.2f}s" for s, d in dead[:4]))
        info["pause_between_lines"] = [round(g, 2) for g in line_gaps]
        for name, gaps in (("sentence", sentence_gaps), ("line", line_gaps)):
            if len(gaps) < 4:
                continue
            g = np.array(gaps)
            cv = float(g.std() / (g.mean() + 1e-6))
            info[f"{name}_pause_variation"] = round(cv, 3)
            # A person's pauses between thoughts vary by a third or more; lines glued with a fixed gap do not.
            if cv < 0.15 and np.ptp(g) < 0.25:
                fails.append(f"pauses: the breaks between {name}s are all about {g.mean():.2f}s (variation {cv:.2f}). That is lines joined with a fixed gap, not a person; re-voice the script in one take.")
                break
        # rate per line
        per_line, k0 = [], 0
        for l in lines:
            n = len(tokens(l))
            seg = timeline[k0:k0 + n] if len(timeline) >= k0 + n else []
            if seg and seg[-1][2] > seg[0][1]:
                per_line.append(round(60 * n / (seg[-1][2] - seg[0][1]), 0))
            k0 += n
        info["words_per_minute_by_line"] = per_line
    else:
        dead = [(s, d) for s, d in pauses if d > 1.3]
        if dead:
            fails.append("pauses: dead air " + ", ".join(f"{d:.2f}s at {s:.2f}s" for s, d in dead[:4]))

    wpm = 60 * len(script_toks) / speech_time
    info["words_per_minute"] = round(wpm)
    if wpm > 205:
        fails.append(f"rate: {round(wpm)} words a minute, rushed (a calm Hinglish voice is about 130 to 180).")
    elif wpm < 95:
        fails.append(f"rate: {round(wpm)} words a minute, dragging.")

    # ---- hard words, one at a time (needs the voice-only track and the word timings)
    if timeline and not mixed:
        picks = hard_words(spec, lines)
        hw_wav = re.sub(r"\.json$", "", a.out) + "-hard-words.wav"
        spans = isolate(x, timeline, picks, hw_wav) if picks else []
        info["hard_words_file"] = hw_wav if spans else None
        hw_engine, hw_heard = None, "speech-to-text switched off" if a.asr == "none" else "no speech-to-text reachable"
        if spans and a.hard_words_transcript:
            hw_engine, hw_heard = "given transcript", [tuple(w) for w in json.load(open(a.hard_words_transcript, encoding="utf8"))]
        elif spans and a.asr != "none":
            hw_engine, hw_heard = transcribe(hw_wav, 0, a.asr)
        rows, bad = [], []
        info["hard_words_cuts"] = [[round(sa, 3), round(sb, 3), round(s0, 3), round(s1, 3), w] for _, w, s0, s1, _, sa, sb in spans]
        for k, word, s0, s1, syl, _, _ in spans:
            got = " ".join(w for w, ws, we in (hw_heard if hw_engine else []) if ws < s1 + 0.15 and we > s0 - 0.15) if hw_engine else None
            row = {"word": word, "at": round(timeline[k][1], 2), "heard_alone": got, "syllables_heard": syl, "syllables_expected": expected_syllables(word)}
            if hw_engine:
                pe, pg = loose(phonetic(word)), loose(phonetic(got or ""))
                score = difflib.SequenceMatcher(None, pe, pg).ratio() if pg else 0.0
                row["match"] = round(score, 2)
                syl_off = abs(syl - row["syllables_expected"]) >= 1
                if score < 0.8 or (score < 0.95 and syl_off):
                    bad.append(row)
            rows.append(row)
        info["hard_words"] = rows
        info["listen_list"] = [f"{r['at']}s {r['word']}" for r in rows]
        if hw_engine:
            if bad:
                # Speech-to-text guesses names from habit, so this is a lead to listen to, not proof.
                warns.append("pronunciation: hard words that sounded different when heard alone: " + "; ".join(
                    f"'{r['word']}' at {r['at']}s sounded like '{r['heard_alone'] or 'nothing clear'}' ({r['syllables_heard']} syllables, expected {r['syllables_expected']})" for r in bad[:6]))
        elif spans:
            warns.append(f"pronunciation: {len(spans)} hard words were not checked one at a time ({hw_heard}).")

    # ---- pitch movement
    f0 = pitch_track(x, mask)
    if len(f0) > 40:
        st = 12 * np.log2(f0 / np.median(f0))
        rng = float(np.percentile(st, 90) - np.percentile(st, 10))
        info["pitch_median_hz"] = round(float(np.median(f0)))
        info["pitch_range_semitones"] = round(rng, 1)
        if rng < 3.0:
            fails.append(f"pitch: the voice barely moves ({rng:.1f} semitones between low and high); it sounds flat and robotic.")
        elif rng < 4.5:
            warns.append(f"pitch: narrow movement ({rng:.1f} semitones); a lively voice moves 5 or more.")
        if mixed:
            warns.append("pitch: measured with music underneath; treat as approximate.")

    verdict = "FAIL" if fails else "PASS"
    rep = {"verdict": verdict, "failed": fails, "warnings": warns, "measured": info,
           "engine": engine, "audio": a.audio, "spec": a.spec,
           "note": "Measured by voice_check.py. Nobody listened: a person should still hear the reel once."}
    json.dump(rep, open(a.out, "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print(json.dumps({"verdict": verdict, "failed": fails, "warnings": warns[:6]}, ensure_ascii=False, indent=1))
    sys.exit(0 if verdict == "PASS" else 1)


if __name__ == "__main__":
    main()
