"""Usage: python3 scripts/make-desk.py reels/<name>.json [--preview] [--reuse-voice take.mp3 words.json]

Desk reel: a top-down paper desk on a green cutting mat. Paper objects (a printed receipt, a phone chat, a note card,
stickers, stamps, a taped CTA card) slide in as stop motion (12 steps a second with a little paper jitter), in time
with a one-take voice. Sticker captions. Format rules: docs/reel-desk.md. Worked example: reels/brandzen-nye-bill.json.
"""
import json, math, os, sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pyreel as P  # noqa: E402

W, H = P.W, P.H
INK, SAFF, CREAM = (11, 10, 18), (255, 122, 47), (245, 241, 232)
MAT, MATL = (28, 84, 66), (48, 112, 90)
COLORS = {"red": (214, 48, 40), "green": (30, 140, 80), "saffron": SAFF, "ink": INK, "blue": (50, 100, 210)}
font = P.font


def shadowed(sprite, off=(10, 14), blur=14, alpha=110):
    pad = blur * 2 + max(off)
    out = Image.new("RGBA", (sprite.width + pad * 2, sprite.height + pad * 2), (0, 0, 0, 0))
    sh = Image.new("RGBA", out.size, (0, 0, 0, 0))
    a = sprite.split()[3].point(lambda v: v * alpha // 255)
    sh.paste(Image.new("RGBA", sprite.size, (0, 0, 0, 255)), (pad + off[0], pad + off[1]), a)
    out.alpha_composite(sh.filter(ImageFilter.GaussianBlur(blur)))
    out.alpha_composite(sprite, (pad, pad))
    return out


def paper(w, h, base=(252, 250, 244), seed=1):
    rng = np.random.default_rng(seed)
    arr = np.clip(np.array(base, np.float32) + rng.normal(0, 4, (h, w, 1)), 0, 255).astype(np.uint8)
    return Image.fromarray(np.dstack([arr, np.full((h, w, 1), 255, np.uint8)]), "RGBA")


def mat_background():
    rng = np.random.default_rng(4)
    arr = np.full((H, W, 3), MAT, np.float32) + rng.normal(0, 3, (H, W, 1))
    img = Image.fromarray(arr.clip(0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img, "RGBA")
    for x in range(0, W + 1, 60):
        d.line((x, 0, x, H), fill=MATL + (140 if x % 300 == 0 else 70,), width=3 if x % 300 == 0 else 1)
    for y in range(0, H + 1, 60):
        d.line((0, y, W, y), fill=MATL + (140 if y % 300 == 0 else 70,), width=3 if y % 300 == 0 else 1)
    yy, xx = np.ogrid[:H, :W]
    g = 1 - 0.28 * (((xx - W / 2) / W) ** 2 + ((yy - H / 2) / H) ** 2) * 2
    return Image.fromarray((np.asarray(img, np.float32) * g[..., None]).clip(0, 255).astype(np.uint8)).convert("RGBA")


def ease(x):
    x = min(max(x, 0), 1)
    return 1 - (1 - x) ** 3


def back(x):
    x = min(max(x, 0), 1)
    return 1 + 2.70158 * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2


def q(t):
    return math.floor(t * 12) / 12


def jitter(t, seed, amp=0.3):
    r = np.random.default_rng(seed * 1000 + math.floor(t * 12))
    return r.uniform(-amp, amp), r.uniform(-2, 2), r.uniform(-2, 2)


def place(frame, sprite, cx, cy, rot=0.0, scale=1.0):
    sp = sprite
    if scale != 1.0:
        sp = sp.resize((max(1, int(sp.width * scale)), max(1, int(sp.height * scale))), Image.BILINEAR)
    if abs(rot) > 0.05:
        sp = sp.rotate(rot, resample=Image.BICUBIC, expand=True)
    frame.alpha_composite(sp, (int(cx - sp.width / 2), int(cy - sp.height / 2)))


def stamp_img(text, color, w=None):
    f = font("black", 48)
    w = w or int(f.getlength(text) + 70)
    im = Image.new("RGBA", (w, 116), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w, 116), radius=16, outline=color + (235,), width=9)
    d.text((w / 2, 58), text, font=f, fill=color + (235,), anchor="mm")
    return im


# ------------------------------------------------------------------ paper objects
def receipt_sprite(b):
    w, h = 600, 1180
    im = paper(w, h, (250, 249, 243), 2)
    d = ImageDraw.Draw(im)
    m = font("mono", 30)
    y = 60
    d.text((w / 2, y), b.get("title", "BILL"), font=font("monob", 38), fill=INK, anchor="mm"); y += 50
    if b.get("subtitle"):
        d.text((w / 2, y), b["subtitle"], font=m, fill=INK, anchor="mm"); y += 46
    d.text((w / 2, y), "- " * 17, font=m, fill=(90, 90, 90), anchor="mm"); y += 40
    cuts, ys = [y], []
    for r in b["rows"]:
        y += 40
        ys.append(y)
        d.text((40, y), r["label"].upper(), font=font("monob", 30), fill=INK, anchor="lm")
        d.text((w - 40, y), r["value"], font=font("monob", 40), fill=INK, anchor="rm")
        if r.get("sub"):
            d.text((40, y + 40), r["sub"], font=font("mono", 24), fill=(100, 100, 100), anchor="lm")
        y += 100
        cuts.append(y - 30)
    d.text((w / 2, y), "- " * 17, font=m, fill=(90, 90, 90), anchor="mm"); y += 50
    if b.get("question"):
        d.text((w / 2, y), b["question"], font=font("monob", 32), fill=INK, anchor="mm"); y += 60
        d.text((w / 2, y), "? ? ?", font=font("monob", 40), fill=COLORS["red"], anchor="mm"); y += 70
    for ln in b.get("footer", []):
        d.text((w / 2, y), ln, font=font("mono", 20), fill=(110, 110, 110), anchor="mm"); y += 28
    y += 12
    for k in range(38):
        x = 110 + k * 10
        d.rectangle((x, y, x + [3, 5, 2, 7][k % 4], y + 70), fill=INK)
    y += 90
    im = im.crop((0, 0, w, y))
    d = ImageDraw.Draw(im)
    for x in range(0, w, 24):
        d.polygon([(x, y), (x + 12, y - 14), (x + 24, y)], fill=(0, 0, 0, 0))
    cuts.append(y)
    return im, cuts, ys


def circle_mark(w=230, h=110):
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for o in (0, 6):
        d.ellipse((8 + o, 8, w - 8, h - 8 - o), outline=COLORS["red"] + (230,), width=7)
    return im


def chat_sprite(b, n_msgs):
    w, h = 560, 1000
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w, h), radius=70, fill=(22, 22, 28))
    d.rounded_rectangle((18, 18, w - 18, h - 18), radius=56, fill=(236, 229, 218))
    d.rounded_rectangle((18, 18, w - 18, 150), radius=56, fill=(34, 120, 90))
    d.rectangle((18, 100, w - 18, 150), fill=(34, 120, 90))
    d.ellipse((50, 62, 110, 122), fill=(250, 220, 180))
    d.text((130, 80), b.get("title", "Customer"), font=font("bold", 30), fill=(255, 255, 255), anchor="lm")
    d.text((130, 114), "online", font=font("med", 22), fill=(200, 235, 220), anchor="lm")
    y = 200
    for k, m in enumerate(b["messages"][:n_msgs]):
        f = font("semi", 33)
        text = m["text"]
        bw = min(f.getlength(text) + 70, w - 90)
        mine = m.get("from") == "us"
        x0 = w - 40 - bw if mine else 40
        if mine and k > 0 and b["messages"][k - 1].get("from") != "us" and m.get("gap"):
            d.text((w / 2, y + 10), "...", font=font("black", 60), fill=(150, 150, 150), anchor="mm")
            y += 70
        d.rounded_rectangle((x0, y, x0 + bw, y + 96), radius=26, fill=(214, 246, 200) if mine else (255, 255, 255))
        d.text((x0 + 28, y + 38), text, font=f, fill=INK, anchor="lm")
        if m.get("time"):
            d.text((x0 + bw - 24, y + 76), m["time"], font=font("med", 20), fill=(110, 110, 110), anchor="rm")
        y += 130
    return im


def sticker_sprite(text, color):
    f = font("black", 63)
    w = int(f.getlength(text) + 90)
    im = Image.new("RGBA", (w, 150), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, w, 150), radius=28, fill=(255, 255, 255))
    d.rounded_rectangle((10, 10, w - 10, 140), radius=22, fill=color)
    d.text((w / 2, 75), text, font=f, fill=(255, 255, 255), anchor="mm")
    return im


def card_sprite(b, state):
    """state: 0 base, 1 struck lines crossed, 2 keep block shown, 3 reply shown."""
    w, h = 900, 1060
    im = paper(w, h, (252, 250, 244), 7)
    d = ImageDraw.Draw(im)
    d.text((50, 70), b.get("title", ""), font=font("xb", 44), fill=INK, anchor="lm")
    if b.get("sub"):
        d.text((50, 120), b["sub"], font=font("med", 30), fill=(110, 110, 110), anchor="lm")
    st = b.get("struck")
    if st:
        d.rounded_rectangle((50, 180, w - 50, 420), radius=30, fill=(236, 236, 240))
        d.text((80, 215), st.get("label", ""), font=font("bold", 26), fill=(120, 120, 130), anchor="lm")
        for k, ln in enumerate(st["lines"][:2]):
            d.text((80, 285 + k * 56), ln, font=font("semi", 36), fill=(90, 90, 100), anchor="lm")
            if state >= 1:
                d.line((70, 285 + k * 56 + 4, w - 80, 285 + k * 56 - 6), fill=COLORS["red"], width=9)
    kp = b.get("keep")
    if kp and state >= 2:
        d.rounded_rectangle((50, 470, w - 50, 900), radius=30, fill=(255, 240, 226), outline=SAFF, width=6)
        d.text((80, 510), kp.get("label", ""), font=font("bold", 26), fill=SAFF, anchor="lm")
        for k, ln in enumerate(kp["lines"][:3]):
            d.text((80, 585 + k * 64), ln, font=font("xb", 42), fill=INK, anchor="lm")
        if kp.get("button"):
            bw = font("bold", 34).getlength(kp["button"]) + 80
            d.rounded_rectangle((80, 770, 80 + bw, 860), radius=45, fill=(34, 120, 90))
            d.text((80 + bw / 2, 815), kp["button"], font=font("bold", 34), fill=(255, 255, 255), anchor="mm")
    if b.get("reply") and state >= 3:
        t = b["reply"]["text"]
        bw = font("semi", 28).getlength(t) + 60
        d.rounded_rectangle((w - 50 - bw, 930, w - 50, 1030), radius=26, fill=(255, 255, 255), outline=(220, 220, 220), width=2)
        d.text((w - 50 - bw + 30, 980), t, font=font("semi", 28), fill=INK, anchor="lm")
    return im


def cta_sprite(b, brand, state):
    w, h = 860, 820
    im = paper(w, h, (252, 250, 244), 9)
    d = ImageDraw.Draw(im)
    logo = Image.open(brand["logoPath"]).convert("RGBA").resize((140, 140), Image.LANCZOS)
    disc = Image.new("RGBA", (180, 180), (0, 0, 0, 0))
    ImageDraw.Draw(disc).ellipse((0, 0, 180, 180), fill=INK)
    disc.alpha_composite(logo, (20, 20))
    im.alpha_composite(disc, (w // 2 - 90, 60))
    d.text((w / 2, 310), brand.get("name", ""), font=font("brico", 70), fill=INK, anchor="mm")
    d.rounded_rectangle((110, 400, w - 110, 510), radius=55, fill=INK)
    d.text((w / 2, 455), b.get("offer", "Free brand audit"), font=font("xb", 52), fill=CREAM, anchor="mm")
    if state >= 1:
        d.rounded_rectangle((150, 545, w - 150, 655), radius=55, fill=SAFF)
        d.text((w / 2, 600), f"Comment {b['word']}", font=font("black", 54), fill=INK, anchor="mm")
    d.text((w / 2, 730), f"{brand.get('handle', '')}  ·  {brand.get('website', '')}", font=font("semi", 32), fill=(110, 110, 110), anchor="mm")
    return im


# ------------------------------------------------------------------ reel
class Desk:
    def __init__(self, spec, brand, words):
        self.spec, self.brand, self.w = spec, brand, words
        self.bg = mat_background()
        self.props = spec["props"]
        self.cache = {}
        self.circle = circle_mark()
        last = len(words) - 1
        self.duration = words[last][2] + 1.6
        self.ranges = P.line_word_ranges(spec)
        self.caps = self.make_captions()
        self.hook_end = words[self.ranges[0][1]][2] + 0.25 if spec.get("hook") else 0

    def tw(self, i, k=0):
        i = max(0, min(int(i), len(self.w) - 1))
        return self.w[i][1 + k]

    def make_captions(self):
        caps = []
        for li, (line, (a, b)) in enumerate(zip(self.spec["lines"], self.ranges)):
            if li == 0 and self.spec.get("hook"):
                continue
            if line.get("nocap") or b < a:
                continue
            tokens = line["text"].split()
            chunk, start = [], a
            for k, tk in enumerate(tokens):
                chunk.append(tk)
                end_here = len(chunk) >= 5 or tk.rstrip("*")[-1:] in ",.?!" or k == len(tokens) - 1
                if end_here and (len(chunk) >= 2 or k == len(tokens) - 1):
                    caps.append((start, a + k, " ".join(chunk)))
                    chunk, start = [], a + k + 1
        return caps

    def sprite(self, key, fn):
        if key not in self.cache:
            self.cache[key] = fn()
        return self.cache[key]

    def beat_times(self):
        ts = [self.tw(b["at"]) - 0.3 if b["at"] > 0 else 0.0 for b in self.props]
        return ts

    def render(self, t):
        fr = self.bg.copy()
        tq = q(t)
        starts = self.beat_times()
        ends = starts[1:] + [self.duration + 1]
        for i, b in enumerate(self.props):
            t0, t1 = starts[i], ends[i]
            kind = b["kind"]
            nxt = self.props[i + 1]["kind"] if i + 1 < len(self.props) else None
            # a receipt stays on the side while a chat plays; a chat stays while stickers play
            if kind == "receipt" and nxt == "chat":
                t1 = ends[i + 1]
            if kind == "chat" and nxt == "stickers":
                t1 = ends[i + 1]
            if tq < t0 or tq >= t1 + 0.6:
                continue
            getattr(self, "draw_" + kind)(fr, b, i, t, tq, t0, t1, starts)
        if self.spec.get("hook") and t < self.hook_end:
            self.draw_hook(fr, t)
        if t >= self.hook_end:
            for a, b_, txt in self.caps:
                s0, e0 = self.tw(a) - 0.05, self.tw(b_, 1) + 0.12
                if s0 <= t < e0:
                    self.caption(fr, txt, 1760, (t - s0) / 0.16)
                    break
        return fr.convert("RGB")

    def exit_shift(self, tq, t1, dx=0, dy=0):
        u = ease((tq - t1) / 0.5) if tq > t1 else 0
        return dx * u, dy * u

    def draw_receipt(self, fr, b, i, t, tq, t0, t1, starts):
        spr, cuts, ys = self.sprite(("r", i), lambda: receipt_sprite(b))
        printed = cuts[0] * min(1, (tq - t0) / 0.6)
        marks = [self.tw(r["on"]) if r.get("on") is not None else t0 + 0.6 + k * 0.8 for k, r in enumerate(b["rows"])]
        marks.append(marks[-1] + 1.2)
        for k, at in enumerate(marks):
            if tq >= at:
                prev = cuts[k]
                printed = prev + (cuts[k + 1] - prev) * min(1, (tq - at) / 0.45)
        key = int(printed // 8) * 8
        rimg = self.sprite(("rc", i, key), lambda: shadowed(spr.crop((0, 0, spr.width, max(2, key))), (8, 10), 10, 90))
        side_at = starts[i + 1] if i + 1 < len(starts) and self.props[i + 1]["kind"] == "chat" else None
        sc0, x, rot, top = 1.32, W / 2, 0.0, 265
        sc = sc0
        if side_at is not None and tq > side_at:
            u = ease((tq - side_at) / 0.5)
            x, top, rot, sc = W / 2 + (300 - W / 2) * u, 265 + 160 * u, 7 * u, sc0 + (0.72 - sc0) * u
        dx, _ = self.exit_shift(tq, t1, -900)
        x += dx
        y = top + rimg.height * sc / 2
        jr, jx, jy = jitter(t, 1)
        place(fr, rimg, x + jx, y + jy, rot + jr, sc)
        if b.get("circle") is not None:
            on = self.tw(b["circleOn"]) if b.get("circleOn") is not None else marks[b["circle"]] + 0.5
            if tq >= on:
                spad = (rimg.width - spr.width) / 2
                cy = top + (spad + ys[b["circle"]]) * sc
                cx = x + (spr.width / 2 - 165) * sc
                place(fr, self.circle, cx + jx, cy + jy, rot, sc)
        # printer
        gone = starts[i + 1] if side_at is not None else t1
        py = 190 if tq < gone else 190 - 500 * ease((tq - gone) / 0.4)
        pr = self.sprite("printer", lambda: self._printer())
        place(fr, pr, W / 2, py)

    def _printer(self):
        pr = Image.new("RGBA", (900, 170), (0, 0, 0, 0))
        pd = ImageDraw.Draw(pr)
        pd.rounded_rectangle((0, 0, 900, 170), radius=40, fill=(40, 40, 46))
        pd.rounded_rectangle((40, 120, 860, 140), radius=10, fill=(12, 12, 14))
        pd.ellipse((800, 40, 840, 80), fill=(60, 220, 120))
        pd.text((60, 60), "BILL PRINTER", font=font("bold", 30), fill=(150, 150, 160), anchor="lm")
        return shadowed(pr)

    def draw_chat(self, fr, b, i, t, tq, t0, t1, starts):
        n = sum(1 for m in b["messages"] if m.get("on") is None or tq >= self.tw(m["on"]) - 0.1)
        spr = self.sprite(("c", i, n), lambda: shadowed(chat_sprite(b, n)))
        u = back((tq - t0) / 0.55)
        side = i > 0 and self.props[i - 1]["kind"] == "receipt"
        x = 1500 + ((660 if side else W / 2) - 1500) * u
        y = 1000
        dx, _ = self.exit_shift(tq, t1, 900)
        x += dx
        jr, jx, jy = jitter(t, 2)
        place(fr, spr, x + jx, y + jy, -4 + 2 * u + jr, 1.02)
        st = b.get("stamp")
        if st and tq >= self.tw(st["on"]):
            s_ = 1.6 - 0.6 * ease((tq - self.tw(st["on"])) / 0.18)
            img = self.sprite(("cs", i), lambda: stamp_img(st["text"], COLORS[st.get("color", "red")]))
            place(fr, img, x + 10, y + 250, 12, s_)

    def draw_stickers(self, fr, b, i, t, tq, t0, t1, starts):
        spots = [(290, 1380, -8), (720, 1520, 6), (540, 700, -4)]
        for k, it in enumerate(b["items"][:3]):
            at = self.tw(it["on"]) if it.get("on") is not None else t0 + 0.2 + k * 0.35
            if tq < at:
                continue
            s_ = 1.5 - 0.5 * ease((tq - at) / 0.2)
            img = self.sprite(("s", i, k), lambda: shadowed(sticker_sprite(it["text"], COLORS[it.get("color", "saffron")])))
            dx, _ = self.exit_shift(tq, t1, -1100)
            x, y, r = spots[k]
            place(fr, img, x + dx, y, r, s_)

    def draw_card(self, fr, b, i, t, tq, t0, t1, starts):
        st = 0
        if b.get("struck") and tq >= self.tw(b["struck"].get("on", b["at"])):
            st = 1
        if b.get("keep") and tq >= self.tw(b["keep"].get("on", b["at"])) - 0.1:
            st = 2
        if b.get("reply") and tq >= self.tw(b["reply"]["on"]):
            st = 3
        spr = self.sprite(("k", i, st), lambda: shadowed(card_sprite(b, st)))
        u = back((tq - t0) / 0.6)
        y = 2600 + (930 - 2600) * u
        _, dy = self.exit_shift(tq, t1, 0, -2000)
        y += dy
        jr, jx, jy = jitter(t, 3)
        place(fr, spr, W / 2 + jx, y + jy, -1.5 + jr)
        sp = b.get("stamp")
        if sp and tq >= self.tw(sp["on"]) + 0.2:
            s_ = 1.5 - 0.5 * ease((tq - self.tw(sp["on"]) - 0.2) / 0.18)
            img = self.sprite(("ks", i), lambda: stamp_img(sp["text"], COLORS[sp.get("color", "green")]))
            place(fr, img, 290, y + 480, -10, s_)

    def draw_cta(self, fr, b, i, t, tq, t0, t1, starts):
        st = 1 if b.get("on") is None or tq >= self.tw(b["on"]) else 0
        spr = self.sprite(("cta", st), lambda: shadowed(cta_sprite(b, self.brand, st)))
        u = back((tq - t0) / 0.6)
        y = -700 + (820 + 700) * u
        jr, jx, jy = jitter(t, 4, 0.25)
        place(fr, spr, W / 2 + jx, y + jy, 1.2 + jr)
        tape = Image.new("RGBA", (200, 60), (255, 240, 180, 150))
        place(fr, tape, W / 2 - 300, y - 400, -28)
        place(fr, tape, W / 2 + 300, y - 400, 24)

    def draw_hook(self, fr, t):
        a = 1.0 if t < self.hook_end - 0.2 else max(0, (self.hook_end - t) / 0.2)
        l1, l2 = self.spec["hook"][0], self.spec["hook"][1]
        lay = Image.new("RGBA", (W, 330), (0, 0, 0, 0))
        d = ImageDraw.Draw(lay)
        d.rectangle((70, 20, 1010, 310), fill=(255, 255, 255, int(255 * a)))
        d.text((540, 95), l1, font=font("black", 88), fill=INK + (int(255 * a),), anchor="mm")
        w2 = font("black", 88).getlength(l2)
        d.rectangle((540 - w2 / 2 - 30, 160, 540 + w2 / 2 + 30, 270), fill=SAFF + (int(255 * a),))
        d.text((540, 215), l2, font=font("black", 88), fill=INK + (int(255 * a),), anchor="mm")
        place(fr, lay, W / 2, 1380, -2)

    def caption(self, fr, text, y, pop):
        f = font("black", 60)
        toks, on = [], False
        for tk in text.split():
            on = on or tk.startswith("*")
            toks.append((tk.replace("*", ""), on))
            if tk.rstrip(".,?!").endswith("*") or tk.endswith("*"):
                on = False
        gap = 18
        lines, cur, wid = [], [], 0
        for w_, hl in toks:
            ww = f.getlength(w_)
            if cur and wid + gap + ww > 900:
                lines.append(cur)
                cur, wid = [], 0
            cur.append((w_, hl, ww))
            wid += (gap if len(cur) > 1 else 0) + ww
        lines.append(cur)
        s = 0.85 + 0.15 * back(pop)
        for n, ln in enumerate(lines):
            total = sum(x[2] for x in ln) + gap * (len(ln) - 1)
            box = Image.new("RGBA", (int(total + 40), 84), (255, 255, 255, 255))
            bd = ImageDraw.Draw(box)
            cx = 20
            for w_, hl, ww in ln:
                if hl:
                    bd.rectangle((cx - 6, 14, cx + ww + 6, 74), fill=SAFF)
                bd.text((cx, 44), w_, font=f, fill=INK, anchor="lm")
                cx += ww + gap
            place(fr, box.resize((int(box.width * s), int(box.height * s))), W / 2, y + n * 92 - (len(lines) - 1) * 46,
                  ((n * 7 + len(text)) % 5 - 2) * 0.6)

    def sound_fx(self):
        fx = []
        starts = self.beat_times()
        for k, (b, t0) in enumerate(zip(self.props, starts)):
            if b["kind"] == "receipt":
                continue
            fx.append((P.whoosh(0.45, k, 0.25), max(0, t0)))
            for key in ("stamp",):
                if b.get(key):
                    fx.append((P.thump(k), self.tw(b[key]["on"]) + (0.2 if b["kind"] == "card" else 0)))
            if b["kind"] == "stickers":
                for j, it in enumerate(b["items"][:3]):
                    fx.append((P.thump(10 + j), self.tw(it["on"]) if it.get("on") is not None else t0 + 0.2 + j * 0.35))
        return fx


def main():
    spec_path, preview, reuse = P.parse_args()
    spec = json.load(open(spec_path, encoding="utf8"))
    brand = P.load_brand(spec.get("brand", "brandzen"))
    name, tmp, out_dir = P.out_paths(spec_path)
    mp3, words, engine = P.voice_take(spec, brand, tmp, *(reuse or (None, None)))
    reel = Desk(spec, brand, words)
    times = [0.2] + [max(0.1, reel.tw(b["at"]) + 1.0) for b in spec["props"]] + [reel.duration - 0.5]
    times += [reel.tw(c[0]) + 0.3 for c in reel.caps[::3]]
    times = sorted(set(round(x, 1) for x in times))[:18]
    P.check_sheet(reel.render, times, os.path.join(tmp, "check.png"))
    print(f"Length: {reel.duration:.1f}s  Check sheet: {os.path.join(tmp, 'check.png')}")
    if preview:
        return
    music, msrc = P.music_bed(spec, reel.duration, tmp, name)
    P.write_voice_meta(tmp, words, engine, spec)
    wav = os.path.join(tmp, "mix.wav")
    P.mix(mp3, music, reel.duration, reel.sound_fx(), wav, os.path.join(tmp, "voice.wav"))
    silent = os.path.join(tmp, "video.mp4")
    P.render_video(reel.render, reel.duration, silent)
    out = os.path.join(out_dir, f"{name}.mp4")
    P.encode_final(silent, wav, out, seconds=reel.duration)
    json.dump({"voice": engine, "music": msrc}, open(os.path.join(tmp, "audio-meta.json"), "w"))
    print(f"Video: {out} ({os.path.getsize(out) / 1e6:.1f} MB), voice: {engine}, music: {msrc}")


if __name__ == "__main__":
    main()
