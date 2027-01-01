"""Usage: python3 scripts/make-zoom.py reels/<name>.json [--preview] [--reuse-voice take.mp3 words.json]

Zoom reel ("photo inside a photo" infinite zoom). Format rules: docs/reel-zoom.md. Worked example:
reels/brandzen-new-year-raasta.json.

Edit: one continuous infinite zoom. Each era is a world with a 9:16 portal (door, story tile, phone screen,
polaroid) that holds the next world; the last world's polaroid holds the first, so the reel loops.
Trends it rides (read 1 Jan 2027): "Hitting quarter life" 2007/2017/2027 (India, socialketchup 31 Dec 2026),
"photo inside a photo" infinite-zoom recap (newengen, Jan 2027), big centred captions for muted viewing.

Usage: python3 reel_ny.py words.json out.mp4 [--preview]
words.json: [[word, start, end], ...] for the voice take (tags removed), 101 words.
"""
import json, math, os, subprocess, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pyreel as PR  # noqa: E402

W, H, FPS = 1080, 1920, 30
S = 2  # world art is drawn at 2x for the zoom
INK, SAFF, CREAM, MUTE = (11, 10, 18), (255, 122, 47), (245, 241, 232), (156, 151, 168)
_FMAP = {"inter_black": "black", "inter_xb": "xb", "inter_bold": "bold", "inter_semi": "semi", "inter_med": "med",
         "inter_reg": "reg", "serif_b": "serif_b", "serif_bi": "serif_bi", "serif_i": "serif_i", "brico": "brico", "instr": "instr"}


def font(name, size):
    return PR.font(_FMAP[name], size)


class Pen:
    """Draws in 1080x1920 design units onto a canvas scaled by k."""

    def __init__(self, img, k=S):
        self.img, self.k = img, k
        self.d = ImageDraw.Draw(img, "RGBA")

    def s(self, v):
        return [int(round(x * self.k)) for x in v]

    def rect(self, box, fill=None, outline=None, width=0, r=0):
        b = self.s(box)
        if r:
            self.d.rounded_rectangle(b, radius=int(r * self.k), fill=fill, outline=outline, width=int(width * self.k))
        else:
            self.d.rectangle(b, fill=fill, outline=outline, width=int(width * self.k))

    def ellipse(self, box, fill=None, outline=None, width=0):
        self.d.ellipse(self.s(box), fill=fill, outline=outline, width=int(width * self.k))

    def line(self, pts, fill, width):
        self.d.line(self.s([c for p in pts for c in p]), fill=fill, width=int(width * self.k), joint="curve")

    def poly(self, pts, fill=None, outline=None):
        self.d.polygon(self.s([c for p in pts for c in p]), fill=fill, outline=outline)

    def text(self, xy, txt, fnt, size, fill, anchor="la", stroke=0, stroke_fill=None, spacing=0):
        f = font(fnt, size * self.k)
        self.d.text(self.s(xy), txt, font=f, fill=fill, anchor=anchor, stroke_width=int(stroke * self.k),
                    stroke_fill=stroke_fill)

    def tw(self, txt, fnt, size):
        return font(fnt, size * self.k).getlength(txt) / self.k


def radial_glow(size, center, radius, color, strength=1.0):
    w, h = size
    y, x = np.ogrid[:h, :w]
    d = np.sqrt((x - center[0]) ** 2 + (y - center[1]) ** 2) / radius
    a = np.clip(1 - d, 0, 1) ** 2 * strength
    arr = np.zeros((h, w, 4), np.uint8)
    arr[..., 0], arr[..., 1], arr[..., 2] = color
    arr[..., 3] = (a * 255).astype(np.uint8)
    return Image.fromarray(arr, "RGBA")


def paper_texture(size, base, seed, amount=10):
    rng = np.random.default_rng(seed)
    w, h = size
    n = rng.normal(0, 1, (h // 4 + 1, w // 4 + 1)).astype(np.float32)
    n = np.array(Image.fromarray(((n * 20) + 128).clip(0, 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) - 128
    arr = np.zeros((h, w, 3), np.float32) + np.array(base, np.float32)
    arr += n[..., None] * (amount / 20)
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8))


# ------------------------------------------------------------------ worlds
class World:
    portal = (0, 0, 1080, 1920)  # 9:16 rect in design units holding the next world
    caption_y = 1560
    era = "2027"

    def __init__(self):
        self.states = [0.0]  # state i starts at states[i] (reel seconds)
        self._cache = {}

    def state_at(self, t):
        if getattr(self, "until", None) is not None and t > self.until:
            return 0
        i = 0
        for n, st in enumerate(self.states):
            if t >= st:
                i = n
        return i

    def image(self, t):
        i = self.state_at(t)
        if i not in self._cache:
            self._cache[i] = self.draw(i)
        return self._cache[i]

    def draw(self, i):
        raise NotImplementedError


def portal_rect_9_16(x, y, w):
    return (x, y, x + w, y + w * 16 / 9)


class WShop(World):
    """theme "print": an old shop front; the portal is the shop door."""
    era = "print"
    caption_y = 1560

    def __init__(self, tw, c, leave):
        super().__init__()
        self.c = c
        self.portal = portal_rect_9_16(626, 1000, 270)  # the shop door
        note = c.get("note")
        self.states = [0.0] + ([tw(note["on"], 0)] if note else [])
        self.until = leave + 0.2  # back to the first look for the loop

    def draw(self, i):
        img = paper_texture((W * S, H * S), (231, 214, 184), 7, 16).convert("RGBA")
        p = Pen(img)
        brown, dark, red, ochre = (92, 58, 30), (52, 34, 20), (140, 46, 30), (196, 150, 82)
        # halftone sky dots
        for yy in range(60, 900, 34):
            for xx in range(30, 1080, 34):
                r = 3.2 * (1 - yy / 900) + 0.6
                p.ellipse((xx - r, yy - r, xx + r, yy + r), fill=(160, 120, 80, 60))
        p.text((540, 330), self.c["title"], "serif_b", 300, dark, "mm")
        p.line([(250, 470), (830, 470)], brown, 4)
        p.text((540, 515), self.c.get("subtitle", ""), "serif_i", 44, brown, "mm")
        # shop
        p.rect((120, 590, 960, 1520), fill=ochre)
        p.rect((100, 580, 980, 770), fill=red, r=8)
        p.rect((116, 596, 964, 754), outline=(236, 214, 170), width=4, r=6)
        sign = self.c.get("sign", "")
        p.text((540, 650), sign, "serif_b", min(92, 92 * 15 / max(len(sign), 1)), (246, 229, 196), "mm")
        p.text((540, 722), self.c.get("signSub", ""), "serif_b", 34, (236, 200, 140), "mm")
        # awning
        stripes = 12
        sw = 880 / stripes
        for n in range(stripes):
            c = (186, 52, 36) if n % 2 == 0 else (240, 224, 196)
            x0 = 100 + n * sw
            p.rect((x0, 770, x0 + sw, 850), fill=c)
            p.ellipse((x0, 826, x0 + sw, 876), fill=c)
        # counter with laddoos
        p.rect((170, 1110, 580, 1500), fill=(120, 78, 40))
        p.rect((186, 1126, 564, 1300), fill=(214, 228, 222), outline=(90, 60, 30), width=4)
        for row, (n, y) in enumerate([(5, 1250), (4, 1205), (3, 1160), (2, 1115), (1, 1070)]):
            for j in range(n):
                cx = 375 - (n - 1) * 24 + j * 48
                p.ellipse((cx - 24, y - 24, cx + 24, y + 24), fill=(232, 150, 40), outline=(170, 96, 20), width=2)
        for j in range(3):  # jalebi tray
            cx = 250 + j * 120
            for rr in (34, 24, 14):
                p.ellipse((cx - rr, 1380 - rr * 0.6, cx + rr, 1380 + rr * 0.6), outline=(214, 120, 20), width=7)
        # door (portal) with frame
        x0, y0, x1, y1 = self.portal
        p.rect((x0 - 22, y0 - 22, x1 + 22, y1 + 4), fill=(76, 46, 22))
        p.rect((x0, y0, x1, y1), fill=(110, 66, 30))
        p.rect((x0 + 30, y0 + 36, x1 - 30, y0 + 250), fill=(190, 214, 206), outline=(70, 42, 20), width=5)
        p.rect((x0 + 30, y0 + 290, x1 - 30, y1 - 40), outline=(80, 48, 22), width=5)
        p.ellipse((x1 - 56, y0 + 250, x1 - 36, y0 + 270), fill=(230, 190, 90))
        p.text(((x0 + x1) / 2, y0 + 143), self.c.get("door", "KHULA HAI"), "serif_b", 30, (70, 42, 20), "mm")
        # street
        p.rect((0, 1520, 1080, 1920), fill=(200, 178, 142))
        for n in range(9):
            y = 1560 + n * 44
            p.line([(0, y), (1080, y + 10)], (176, 150, 112), 3)
        if i >= 1:
            # neighbour's word of mouth bubble
            p.rect((110, 880, 590, 1040), fill=(250, 242, 224), outline=dark, width=5, r=40)
            p.poly([(230, 1036), (200, 1090), (290, 1036)], fill=(250, 242, 224))
            p.line([(228, 1040), (200, 1090), (292, 1040)], dark, 5)
            l1, l2 = (self.c["note"]["lines"] + [""])[:2]
            p.text((350, 940), l1, "serif_bi", 46, dark, "mm")
            p.text((350, 995), l2, "serif_bi", 46, dark, "mm")
            if self.c["note"].get("by"):
                p.text((580, 1070), "- " + self.c["note"]["by"], "serif_i", 34, brown, "ra")
        img = img.convert("RGB")
        # vintage grade + vignette (baked)
        arr = np.asarray(img).astype(np.float32)
        h, w = arr.shape[:2]
        y, x = np.ogrid[:h, :w]
        v = 1 - 0.35 * (((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2) / 2
        arr *= v[..., None]
        return Image.fromarray(arr.clip(0, 255).astype(np.uint8))


class WPage(World):
    """theme "flat": an early-smartphone business page; the portal is a story tile."""
    era = "flat"
    caption_y = 1600

    def __init__(self, tw, c, leave):
        super().__init__()
        self.c = c
        self.portal = portal_rect_9_16(433, 930, 112)  # second story tile
        self.states = [0.0] + [tw(x["on"], 0) for x in c.get("toasts", [])[:2]]

    def draw(self, i):
        img = Image.new("RGB", (W * S, H * S), (236, 242, 250))
        g = radial_glow((W * S, H * S), (W * S * 0.8, H * S * 0.15), W * S, (255, 255, 255), 0.9)
        img.paste(g, (0, 0), g)
        p = Pen(img)
        blue, navy = (61, 111, 217), (28, 40, 72)
        # floating icons
        for (cx, cy, r, c) in [(120, 520, 38, (255, 90, 110)), (960, 640, 30, (61, 111, 217)), (110, 1420, 34, (43, 182, 115)),
                               (970, 1500, 40, (255, 180, 40)), (930, 300, 24, (255, 90, 110)), (150, 860, 22, (255, 180, 40))]:
            p.ellipse((cx - r, cy - r, cx + r, cy + r), fill=c + (70,))
        p.text((540, 230), self.c["title"], "inter_black", 250, navy, "mm")
        p.text((540, 380), self.c.get("subtitle", ""), "inter_semi", 44, (90, 104, 140), "mm")
        # phone (flat, upright)
        px0, py0, px1, py1 = 250, 450, 830, 1640
        p.rect((px0, py0, px1, py1), fill=(24, 24, 30), r=70)
        sx0, sy0, sx1, sy1 = px0 + 22, py0 + 80, px1 - 22, py1 - 90
        p.rect((sx0, sy0, sx1, sy1), fill=(250, 251, 253), r=10)
        p.ellipse((525, py1 - 70, 555, py1 - 40), outline=(80, 80, 90), width=3)
        p.rect((490, py0 + 36, 590, py0 + 46), fill=(60, 60, 70), r=5)
        # page header bar
        p.rect((sx0, sy0, sx1, sy0 + 80), fill=blue, r=10)
        p.rect((sx0, sy0 + 40, sx1, sy0 + 80), fill=blue)
        p.text((sx0 + 28, sy0 + 40), self.c.get("page", ""), "inter_bold", 34, (255, 255, 255), "lm")
        p.text((sx1 - 28, sy0 + 40), "Page", "inter_med", 26, (210, 225, 255), "rm")
        # cover
        p.rect((sx0, sy0 + 80, sx1, sy0 + 260), fill=(232, 160, 60))
        for j in range(7):
            cx = sx0 + 60 + j * 76
            p.ellipse((cx - 26, sy0 + 190 - 26, cx + 26, sy0 + 190 + 26), fill=(246, 196, 90), outline=(190, 110, 30), width=3)
        p.ellipse((sx0 + 30, sy0 + 210, sx0 + 150, sy0 + 330), fill=(140, 46, 30), outline=(255, 255, 255), width=6)
        initials = "".join(w[0] for w in self.c.get("page", "B").split()[:2]).upper()
        p.text((sx0 + 90, sy0 + 270), initials, "serif_b", 44, (246, 229, 196), "mm")
        p.text((sx0 + 170, sy0 + 300), self.c.get("page", ""), "inter_bold", 32, navy, "lm")
        p.text((sx0 + 170, sy0 + 338), self.c.get("pageSub", ""), "inter_reg", 24, (110, 120, 140), "lm")
        for n, lab in enumerate(["Like", "Message"]):
            bx = sx0 + 30 + n * 260
            p.rect((bx, sy0 + 370, bx + 240, sy0 + 420), fill=(228, 234, 246) if n else blue, r=10)
            p.text((bx + 120, sy0 + 395), lab, "inter_semi", 26, navy if n else (255, 255, 255), "mm")
        # stories row (portal is tile 2)
        p.text((sx0 + 30, 905), "Stories", "inter_bold", 24, navy, "lm")
        tiles = [(304, (232, 150, 40)), (433, None), (562, (140, 46, 30)), (691, (61, 111, 217))]
        for x, c in tiles:
            x0, y0, x1, y1 = portal_rect_9_16(x, 930, 112)
            if c is None:
                p.rect((x0 - 6, y0 - 6, x1 + 6, y1 + 6), outline=(255, 122, 47), width=5, r=12)
                p.rect((x0, y0, x1, y1), fill=(11, 10, 18), r=8)
                p.text(((x0 + x1) / 2, y0 + 90), self.c.get("tile", "?"), "brico", 34, (255, 122, 47), "mm")
                p.text(((x0 + x1) / 2, y0 + 130), "?", "brico", 34, (245, 241, 232), "mm")
            else:
                p.rect((x0 - 6, y0 - 6, x1 + 6, y1 + 6), outline=blue, width=4, r=12)
                p.rect((x0, y0, x1, y1), fill=c, r=8)
                p.ellipse((x0 + 30, y0 + 70, x1 - 30, y0 + 122), fill=(255, 255, 255, 90))
        # post
        p.rect((sx0 + 24, 1160, sx1 - 24, 1520), fill=(255, 255, 255), outline=(225, 230, 240), width=2, r=14)
        p.text((sx0 + 50, 1195), self.c.get("post", ""), "inter_semi", 24, navy, "lm")
        p.rect((sx0 + 50, 1225, sx1 - 50, 1470), fill=(246, 232, 200), r=10)
        for j in range(5):
            cx = sx0 + 110 + j * 88
            p.poly([(cx, 1300), (cx + 36, 1345), (cx, 1390), (cx - 36, 1345)], fill=(232, 222, 200), outline=(200, 180, 140))
        # WhatsApp-style order toasts (generic green, no logo)
        green = (43, 182, 115)
        toasts = [x["text"] for x in self.c.get("toasts", [])]
        for n in range(min(i, 2, len(toasts))):
            y = 560 + n * 130
            p.rect((170, y, 910, y + 112), fill=(255, 255, 255), outline=(220, 226, 236), width=2, r=24)
            p.ellipse((196, y + 26, 256, y + 86), fill=green)
            p.rect((214, y + 44, 238, y + 68), fill=(255, 255, 255), r=6)
            p.text((280, y + 36), self.c.get("toastLabel", "Naya message"), "inter_bold", 24, green, "lm")
            p.text((280, y + 76), toasts[n], "inter_semi", 30, navy, "lm")
        return img


class WAsk(World):
    """theme "dark": a modern phone assistant; the question types in, answers appear, one name is missing.
    The portal is the phone screen."""
    era = "dark"
    caption_y = 1600

    def __init__(self, tw, c, leave):
        super().__init__()
        self.c = c
        self.QUERY = c["query"]["text"]
        sx0, sx1 = 258, 822
        self.portal = portal_rect_9_16(sx0, 640, sx1 - sx0)  # inner phone screen area
        t0, t1 = tw(c["query"]["from"], 0), tw(c["query"]["to"], 1)
        n = 14
        self.type_times = [t0 + (t1 - t0) * k / n for k in range(n + 1)]
        big = leave + 100
        m = c.get("missing", {})
        self.states = [0.0] + self.type_times + [tw(c["answers"]["on"], 0), tw(m["on"], 0) if m else big,
                                                 tw(m["stampOn"], 0) if m.get("stampOn") is not None else big]
        self.n_type = n

    def draw(self, i):
        img = Image.new("RGB", (W * S, H * S), INK)
        for c, r, st in [((255, 122, 47), (540, 760), 0.5), ((42, 29, 58), (200, 1500), 0.9)]:
            g = radial_glow((W * S, H * S), (r[0] * S, r[1] * S), 900 * S, c, st * 0.6)
            img.paste(g, (0, 0), g)
        p = Pen(img)
        for x in range(0, 1081, 90):
            p.line([(x, 0), (x, 1920)], (255, 255, 255, 10), 1)
        for y in range(0, 1921, 90):
            p.line([(0, y), (1080, y)], (255, 255, 255, 10), 1)
        p.text((540, 240), self.c["title"], "brico", 270, (0, 0, 0, 0), "mm", stroke=3, stroke_fill=SAFF)
        p.text((540, 410), self.c.get("subtitle", ""), "inter_semi", 42, MUTE, "mm")
        # phone
        px0, py0, px1, py1 = 236, 480, 844, 1700
        p.rect((px0, py0, px1, py1), fill=(30, 28, 38), outline=(70, 66, 84), width=3, r=80)
        sx0, sy0, sx1, sy1 = 258, 502, 822, 1678
        p.rect((sx0, sy0, sx1, sy1), fill=(18, 16, 26), r=62)
        p.rect((470, 522, 610, 556), fill=(0, 0, 0), r=17)
        # assistant header
        p.text((sx0 + 44, 640), self.c.get("appTitle", "Poochho kuch bhi"), "inter_bold", 40, CREAM, "lm")
        p.text((sx0 + 44, 690), self.c.get("appSub", ""), "inter_reg", 26, MUTE, "lm")
        # query pill
        k = max(0, min(i - 1, self.n_type)) if i <= self.n_type + 1 else self.n_type
        q = self.QUERY[: int(round(len(self.QUERY) * k / self.n_type))]
        p.rect((sx0 + 30, 740, sx1 - 30, 900), fill=(36, 33, 48), outline=SAFF if 0 < i <= self.n_type + 1 else (60, 56, 74), width=3, r=40)
        p.ellipse((sx1 - 118, 772, sx1 - 54, 836), fill=SAFF)
        p.rect((sx1 - 94, 786, sx1 - 78, 814), fill=INK, r=8)
        p.line([(sx1 - 100, 808), (sx1 - 86, 824), (sx1 - 72, 808)], INK, 3)
        words = q.split(" ")
        lines, cur = [], ""
        for wd in words:
            test = (cur + " " + wd).strip()
            if p.tw(test, "inter_semi", 34) > 390 and cur:
                lines.append(cur)
                cur = wd
            else:
                cur = test
        if cur or not lines:
            lines.append(cur)
        if not q:
            p.text((sx0 + 64, 820), "Bolo ya likho...", "inter_reg", 32, (110, 104, 126), "lm")
        for n, ln in enumerate(lines[:2]):
            p.text((sx0 + 64, 790 + n * 48), ln, "inter_semi", 34, CREAM, "lm")
        if 0 < i <= self.n_type + 1 and q:
            lx = sx0 + 64 + p.tw(lines[min(len(lines), 2) - 1], "inter_semi", 34) + 6
            ly = 790 + (min(len(lines), 2) - 1) * 48
            p.rect((lx, ly - 20, lx + 4, ly + 20), fill=SAFF)
        ans = self.n_type + 2
        if i >= ans:
            p.text((sx0 + 44, 950), self.c["answers"].get("title", ""), "inter_bold", 32, CREAM, "lm")
            rows = self.c["answers"]["items"][:3]
            for n, name in enumerate(rows):
                y = 995 + n * 120
                p.rect((sx0 + 30, y, sx1 - 30, y + 105), fill=(32, 30, 44), r=28)
                p.ellipse((sx0 + 56, y + 20, sx0 + 121, y + 85), fill=(60, 56, 74))
                p.text((sx0 + 88, y + 52), str(n + 1), "inter_bold", 30, CREAM, "mm")
                p.text((sx0 + 150, y + 38), name, "inter_bold", 32, CREAM, "lm")
                p.text((sx0 + 150, y + 76), self.c["answers"].get("sub", ""), "inter_reg", 24, MUTE, "lm")
        if i >= ans + 1:
            y = 995 + 3 * 120
            dash = 18
            x = sx0 + 30
            while x < sx1 - 30:
                p.line([(x, y), (min(x + dash, sx1 - 30), y)], (255, 90, 80), 3)
                p.line([(x, y + 105), (min(x + dash, sx1 - 30), y + 105)], (255, 90, 80), 3)
                x += dash * 2
            p.line([(sx0 + 30, y), (sx0 + 30, y + 105)], (255, 90, 80), 3)
            p.line([(sx1 - 30, y), (sx1 - 30, y + 105)], (255, 90, 80), 3)
            p.text((sx0 + 56, y + 52), self.c["missing"]["text"], "inter_bold", 30, (150, 140, 160), "lm")
        if i >= ans + 2:
            y = 995 + 3 * 120
            p.rect((sx1 - 236, y + 20, sx1 - 50, y + 84), fill=(230, 60, 50), r=14)
            p.text((sx1 - 143, y + 52), self.c["missing"].get("stamp", "NAHI MILA"), "inter_black", 28, (255, 255, 255), "mm")
        return img


class WLesson(World):
    """theme "cream": the lesson. A big two-line title over a phone; each step changes the title and the screen.
    Screens: box (a product box with a label), map (a customer walks past the shop to others), rows (the answers
    again, with the shop now first and glowing). The portal is the phone screen."""
    era = "cream"
    caption_y = 1620

    def __init__(self, tw, c, leave):
        super().__init__()
        self.c = c
        self.portal = portal_rect_9_16(300, 600, 480)
        self.steps = c["steps"]
        self.states = [0.0] + [tw(st["on"], 0) for st in self.steps[1:]]
        if c.get("glowOn") is not None:
            self.states.append(tw(c["glowOn"], 0))

    def draw(self, i):
        img = paper_texture((W * S, H * S), CREAM, 11, 6)
        p = Pen(img)
        st = self.steps[min(i, len(self.steps) - 1)]
        glow = i >= len(self.steps)
        a, b = (st["title"] + [""])[:2]
        p.text((540, 250), a, "brico", 116, INK, "mm")
        p.text((540, 390), b, "brico", 116, SAFF if st.get("accent") else INK, "mm")
        if glow:
            p.rect((300, 470, 780, 480), fill=SAFF, r=5)
        x0, y0, x1, y1 = self.portal
        p.rect((x0 - 20, y0 - 60, x1 + 20, y1 + 60), fill=INK, r=60)
        p.rect((x0, y0, x1, y1), fill=(250, 248, 243), r=8)
        cx = (x0 + x1) / 2
        sc = st["screen"]
        if sc["kind"] == "box":
            p.rect((x0 + 50, y0 + 220, x1 - 50, y0 + 560), fill=(140, 46, 30), r=20)
            p.rect((x0 + 70, y0 + 240, x1 - 70, y0 + 540), fill=(236, 214, 170), r=14)
            for n, yy in [(4, y0 + 470), (3, y0 + 405), (2, y0 + 340), (1, y0 + 275)]:
                for j in range(n):
                    lx = cx - (n - 1) * 34 + j * 68
                    p.ellipse((lx - 33, yy - 33, lx + 33, yy + 33), fill=(232, 150, 40), outline=(170, 96, 20), width=3)
            p.text((cx, y0 + 640), sc.get("label", ""), "serif_b", 50, (92, 58, 30), "mm")
            p.text((cx, y0 + 700), sc.get("sub", ""), "serif_i", 34, (120, 90, 60), "mm")
        elif sc["kind"] == "map":
            p.rect((x0, y0, x1, y1), fill=(232, 236, 228), r=8)
            for yy in range(int(y0) + 60, int(y1), 140):
                p.line([(x0, yy), (x1, yy + 40)], (255, 255, 255), 16)
            for xx in range(int(x0) + 80, int(x1), 160):
                p.line([(xx, y0), (xx + 30, y1)], (255, 255, 255), 14)
            shop = (cx - 90, y0 + 560)
            others = [(x1 - 90, y0 + 170), (x0 + 110, y0 + 260), (x1 - 70, y0 + 420)]
            cust = (cx + 40, y1 - 120)
            pts = [cust, (cx - 40, y1 - 260), shop, (cx + 20, y0 + 380), others[0]]
            for a_, b_ in zip(pts[:-1], pts[1:]):
                for k in range(12):
                    u = k / 12
                    px, py = a_[0] + (b_[0] - a_[0]) * u, a_[1] + (b_[1] - a_[1]) * u
                    p.ellipse((px - 6, py - 6, px + 6, py + 6), fill=SAFF)
            for o in others:
                p.ellipse((o[0] - 26, o[1] - 26, o[0] + 26, o[1] + 26), fill=(61, 111, 217), outline=(255, 255, 255), width=5)
            p.ellipse((shop[0] - 34, shop[1] - 34, shop[0] + 34, shop[1] + 34), fill=(160, 156, 168), outline=(255, 255, 255), width=5)
            p.rect((shop[0] - 120, shop[1] + 44, shop[0] + 120, shop[1] + 96), fill=(255, 255, 255), r=14)
            p.text((shop[0], shop[1] + 70), sc.get("shop", ""), "inter_bold", 24, (120, 116, 130), "mm")
            p.ellipse((cust[0] - 24, cust[1] - 24, cust[0] + 24, cust[1] + 24), fill=INK, outline=SAFF, width=6)
            p.text((cust[0] + 40, cust[1]), sc.get("customer", "grahak"), "inter_bold", 26, INK, "lm")
        else:
            p.rect((x0, y0, x1, y1), fill=(18, 16, 26), r=8)
            p.rect((x0 + 24, y0 + 60, x1 - 24, y0 + 150), fill=(36, 33, 48), r=40)
            p.text((x0 + 60, y0 + 105), sc.get("query", ""), "inter_semi", 24, CREAM, "lm")
            p.text((x0 + 30, y0 + 210), sc.get("title", ""), "inter_bold", 26, CREAM, "lm")
            for n, name in enumerate(sc["items"][:3]):
                y = y0 + 250 + n * 130
                top = n == 0
                if top and glow:
                    g = radial_glow((W * S, H * S), (cx * S, (y + 55) * S), 360 * S, SAFF, 0.7)
                    img.paste(g, (0, 0), g)
                    p = Pen(img)
                p.rect((x0 + 24, y, x1 - 24, y + 110), fill=(60, 30, 14) if top else (32, 30, 44),
                       outline=SAFF if top else None, width=4 if top else 0, r=24)
                p.ellipse((x0 + 44, y + 25, x0 + 104, y + 85), fill=SAFF if top else (60, 56, 74))
                p.text((x0 + 74, y + 55), str(n + 1), "inter_bold", 26, INK if top else CREAM, "mm")
                p.text((x0 + 124, y + 42), name, "inter_bold", 28, CREAM, "lm")
                p.text((x0 + 124, y + 78), sc.get("sub", ""), "inter_reg", 20, MUTE, "lm")
            for k, ln in enumerate(sc.get("note", [])[:2]):
                p.text((cx, y0 + 700 + k * 45), ln, "inter_bold", 30, SAFF if k else CREAM, "mm")
        return img


class WEnd(World):
    """The end card: brand, greeting, CTA, and a polaroid that holds the first world, so the reel loops."""
    era = "end"
    caption_y = None

    def __init__(self, tw, c, first, brand):
        super().__init__()
        self.c, self.first, self.brand = c, first, brand
        self.portal = portal_rect_9_16(400, 760, 280)
        self.states = [0.0, tw(c["offerOn"], 0), tw(c["wordOn"], 0)]

    def draw(self, i):
        img = Image.new("RGB", (W * S, H * S), INK)
        g = radial_glow((W * S, H * S), (540 * S, 1000 * S), 800 * S, SAFF, 0.35)
        img.paste(g, (0, 0), g)
        p = Pen(img)
        logo = Image.open(self.brand["logoPath"]).convert("RGBA").resize((130 * S, 130 * S), Image.LANCZOS)
        img.paste(logo, (130 * S, 140 * S), logo)
        p.text((270, 205), self.brand.get("name", ""), "brico", 64, CREAM, "lm")
        p.text((540, 390), self.c.get("title", ""), "instr", 118, CREAM, "mm")
        p.text((540, 580), self.c.get("big", ""), "brico", 230, SAFF, "mm")
        x0, y0, x1, y1 = self.portal
        p.rect((x0 - 26, y0 - 26, x1 + 26, y1 + 110), fill=(250, 247, 240), r=6)
        thumb = self.first.image(0.0).resize((int((x1 - x0) * S), int((y1 - y0) * S)), Image.LANCZOS)
        img.paste(thumb, (int(x0 * S), int(y0 * S)))
        p = Pen(img)
        p.text((540, y1 + 56), self.c.get("polaroid", ""), "inter_bold", 38, (92, 58, 30), "mm")
        if i >= 1:
            p.rect((170, 1430, 910, 1540), fill=(32, 29, 42), outline=(80, 72, 96), width=2, r=55)
            p.text((540, 1485), self.c.get("offer", "Free brand audit"), "inter_xb", 52, CREAM, "mm")
        if i >= 2:
            p.rect((230, 1575, 850, 1685), fill=SAFF, r=55)
            p.text((540, 1630), "Comment " + self.c["word"], "inter_black", 54, INK, "mm")
        p.text((540, 1770), f"{self.brand.get('handle', '')}  ·  {self.brand.get('website', '')}", "inter_semi", 34, MUTE, "mm")
        return img


WORLD_KINDS = {"shop": WShop, "page": WPage, "ask": WAsk, "lesson": WLesson}


# ------------------------------------------------------------------ timeline
class Reel:
    def __init__(self, spec, brand, words):
        self.spec, self.words = spec, words

        def tw(idx, which=0):
            return words[max(0, min(int(idx), len(words) - 1))][1 + which]

        self.tw = tw
        ws = spec["worlds"]
        self.worlds, self.trans = [], []
        for k, c in enumerate(ws[:-1]):
            leave = tw(c["leave"], 0)
            self.worlds.append(WORLD_KINDS[c["kind"]](tw, c, leave))
            d = 0.45 if k == 0 else 0.5
            self.trans.append((leave - d, leave + 0.12))
        self.worlds.append(WEnd(tw, ws[-1], self.worlds[0], brand))
        last = words[-1][2]
        self.trans.append((last + 0.55, last + 1.35))
        self.duration = self.trans[-1][1]
        self.ranges = PR.line_word_ranges(spec)
        self.hook_end = tw(self.ranges[0][1], 1) + 0.35 if spec.get("hook") else 0
        self.chunks = []
        for li, (line, (a_, b_)) in enumerate(zip(spec["lines"], self.ranges)):
            if (li == 0 and spec.get("hook")) or line.get("nocap") or b_ < a_:
                continue
            tokens, chunk, start = line["text"].split(), [], a_
            for k, tk in enumerate(tokens):
                if tk == "-":  # a word with no caption (e.g. a year the picture already shows)
                    start = a_ + k + 1
                    continue
                chunk.append(tk)
                if (len(chunk) >= 5 or tk.rstrip("*")[-1:] in ",.?!:" or k == len(tokens) - 1) and (len(chunk) >= 2 or k == len(tokens) - 1):
                    self.chunks.append((start, a_ + k, " ".join(chunk)))
                    chunk, start = [], a_ + k + 1

    def locate(self, t):
        """-> (world index, zoom progress u in [0,1], transition weight 0/1)."""
        start = 0.0
        for k, (a, b) in enumerate(self.trans):
            if t < a:
                dwell = (t - start) / max(a - start, 0.01)
                return k, 0.07 * ease_out(dwell), False
            if t < b:
                x = (t - a) / (b - a)
                return k, 0.07 + 0.93 * ease_in_out(x), True
            start = b
        return 0, 0.0, False


def ease_in_out(x):
    return 4 * x ** 3 if x < 0.5 else 1 - (-2 * x + 2) ** 3 / 2


def ease_out(x):
    return 1 - (1 - min(max(x, 0), 1)) ** 2


def view_rect(portal, u):
    px0, py0, px1, py1 = portal
    s = (px1 - px0) / W
    m = s ** u
    fx, fy = px0 / (1 - s), py0 / (1 - s)
    return fx * (1 - m), fy * (1 - m), W * m, H * m, (fx, fy)


def render_world_view(world, t, u, next_world=None, next_alpha=0.0, depth=0):
    img = world.image(t)
    x, y, w, h, fpt = view_rect(world.portal, u)
    crop = img.crop((int(x * S), int(y * S), int((x + w) * S), int((y + h) * S))).resize((W, H), Image.BILINEAR)
    if next_world is not None and next_alpha > 0:
        px0, py0, px1, py1 = world.portal
        sx0, sy0 = (px0 - x) * W / w, (py0 - y) * H / h
        sx1, sy1 = (px1 - x) * W / w, (py1 - y) * H / h
        pw, ph = int(round(sx1 - sx0)), int(round(sy1 - sy0))
        if pw > 2 and ph > 2:
            src = next_world.image(t)
            inner = src.resize((pw, ph), Image.BILINEAR if pw < W else Image.LANCZOS)
            if next_alpha < 1:
                base = crop.crop((int(sx0), int(sy0), int(sx0) + pw, int(sy0) + ph))
                inner = Image.blend(base.resize(inner.size), inner, next_alpha)
            crop.paste(inner, (int(round(sx0)), int(round(sy0))))
    return crop, fpt


def zoom_blur(img, center, amount):
    if amount < 0.004:
        return img
    out = np.asarray(img, np.float32)
    acc, n = out.copy(), 1
    for k in (1, 2, 3):
        f = 1 + amount * k / 3
        w2, h2 = int(W * f), int(H * f)
        big = img.resize((w2, h2), Image.BILINEAR)
        cx, cy = center
        ox, oy = int(cx * f - cx), int(cy * f - cy)
        part = big.crop((ox, oy, ox + W, oy + H))
        acc += np.asarray(part, np.float32)
        n += 1
    return Image.fromarray((acc / n).clip(0, 255).astype(np.uint8))


_grain = [np.random.default_rng(s).normal(0, 1, (H // 3, W // 3)).astype(np.float32) for s in range(3)]


def grain(img, amount, frame):
    if amount <= 0:
        return img
    g = _grain[(frame // 2) % 3]
    g = np.repeat(np.repeat(g, 3, 0), 3, 1)
    arr = np.asarray(img, np.float32) + g[..., None] * amount
    return Image.fromarray(arr.clip(0, 255).astype(np.uint8))


def draw_caption(img, text, y, pop):
    d = ImageDraw.Draw(img)
    size = 76
    f = font("inter_black", size)
    tokens = text.split(" ")
    # wrap to two lines at most
    lines, cur = [], []
    for tk in tokens:
        test = " ".join(x.strip("*") for x in cur + [tk])
        if f.getlength(test) > 900 and cur:
            lines.append(cur)
            cur = [tk]
        else:
            cur.append(tk)
    lines.append(cur)
    scale = 0.86 + 0.14 * pop
    if scale < 0.999:
        layer = Image.new("RGBA", (W, 260), (0, 0, 0, 0))
        _draw_lines(ImageDraw.Draw(layer), lines, f, 110 - (len(lines) - 1) * 44, 48)
        lw, lh = int(W * scale), int(260 * scale)
        layer = layer.resize((lw, lh), Image.BILINEAR)
        img.paste(layer, ((W - lw) // 2, int(y - lh / 2)), layer)
    else:
        _draw_lines(d, lines, f, y - (len(lines) - 1) * 44, 0)


def _draw_lines(d, lines, f, y, _):
    for n, ln in enumerate(lines):
        words = [(tk.strip("*"), tk.startswith("*")) for tk in ln]
        gap = f.getlength(" ") + 24
        total = sum(f.getlength(w_) for w_, _h in words) + gap * (len(words) - 1)
        x = (W - total) / 2
        yy = y + n * 88
        for w_, hl in words:
            d.text((x, yy), w_, font=f, fill=SAFF if hl else (255, 255, 255), anchor="lm", stroke_width=8,
                   stroke_fill=INK)
            x += f.getlength(w_) + gap


def draw_timeline(img, progress, alpha):
    if alpha <= 0:
        return
    layer = Image.new("RGBA", (W, 140), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    x0, x1, y = 170, 910, 70
    d.rounded_rectangle((x0 - 30, y - 40, x1 + 30, y + 40), radius=40, fill=(11, 10, 18, int(170 * alpha)))
    d.line((x0, y, x1, y), fill=(255, 255, 255, int(90 * alpha)), width=4)
    px = x0 + (x1 - x0) * progress
    d.line((x0, y, px, y), fill=SAFF + (int(255 * alpha),), width=6)
    f = font("inter_bold", 26)
    for n, lab in enumerate(["2007", "2017", "2027"]):
        tx = x0 + (x1 - x0) * n / 2
        on = progress >= n / 2 - 0.001
        d.ellipse((tx - 9, y - 9, tx + 9, y + 9), fill=(SAFF if on else (120, 116, 130)) + (int(255 * alpha),))
        d.text((tx, y + 14 if False else y - 22), lab, font=f, anchor="ms", fill=(255, 255, 255, int(230 * alpha)))
    d.ellipse((px - 14, y - 14, px + 14, y + 14), fill=(255, 255, 255, int(255 * alpha)), outline=SAFF + (int(255 * alpha),), width=5)
    img.paste(layer, (0, 96), layer)


def draw_hook_title(img, alpha, lines):
    if alpha <= 0:
        return
    layer = Image.new("RGBA", (W, 420), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    d.rounded_rectangle((60, 20, 1020, 400), radius=40, fill=(36, 20, 10, int(240 * alpha)))
    f1 = font("inter_black", 92 if len(lines) <= 3 else 76)
    ys = {1: [210], 2: [150, 270], 3: [135, 240, 330]}.get(len(lines), [110, 190, 270, 350])
    for n, (ln, y) in enumerate(zip(lines, ys)):
        d.text((540, y), ln, font=f1, anchor="mm", fill=((255, 255, 255) if n == 0 else SAFF) + (int(255 * alpha),))
    img.paste(layer, (0, 120), layer)


class Confetti:
    def __init__(self, t0, n=140, seed=3):
        rng = np.random.default_rng(seed)
        self.t0 = t0
        self.p = []
        for _ in range(n):
            ang = rng.uniform(-math.pi * 0.95, -math.pi * 0.05)
            sp = rng.uniform(900, 2100)
            self.p.append(dict(x=540 + rng.uniform(-60, 60), y=600, vx=math.cos(ang) * sp, vy=math.sin(ang) * sp,
                               c=[SAFF, CREAM, (255, 200, 80), (255, 90, 110), (120, 200, 255)][rng.integers(5)],
                               w=rng.uniform(10, 22), h=rng.uniform(18, 36), rot=rng.uniform(0, 6), vr=rng.uniform(-8, 8)))

    def draw(self, img, t):
        dt = t - self.t0
        if dt < 0 or dt > 3.2:
            return
        d = ImageDraw.Draw(img, "RGBA")
        for q in self.p:
            drag = 1.6
            x = q["x"] + q["vx"] * (1 - math.exp(-drag * dt)) / drag
            y = q["y"] + q["vy"] * (1 - math.exp(-drag * dt)) / drag + 520 * dt * dt
            a = max(0, 1 - dt / 3.2)
            r = q["rot"] + q["vr"] * dt
            cw, sw_ = math.cos(r), abs(math.sin(r * 1.7))
            hw, hh = q["w"] / 2, q["h"] / 2 * (0.3 + 0.7 * sw_)
            pts = [(x + dx * cw - dy * math.sin(r), y + dx * math.sin(r) + dy * cw) for dx, dy in
                   [(-hw, -hh), (hw, -hh), (hw, hh), (-hw, hh)]]
            d.polygon(pts, fill=q["c"] + (int(255 * a),))


GRAIN = {"print": 6}


def render_frame(reel, t, fi):
    k, u, in_trans = reel.locate(t)
    worlds = reel.worlds
    wk = worlds[k]
    nxt = worlds[(k + 1) % len(worlds)]
    a = 0.0
    if in_trans:
        ts, te = reel.trans[k]
        x = (t - ts) / (te - ts)
        a = min(1.0, x / 0.28)
    frame, fpt = render_world_view(wk, t, u, nxt, a)
    if in_trans:
        ts, te = reel.trans[k]
        x = (t - ts) / (te - ts)
        speed = math.sin(math.pi * x)  # 0 at ends
        frame = zoom_blur(frame, fpt, 0.10 * speed)
    # era grain
    era = wk.era
    g_amt = GRAIN.get(era, 0)
    if in_trans and nxt.era != era:
        ts, te = reel.trans[k]
        x = (t - ts) / (te - ts)
        g_amt = g_amt * (1 - x) + GRAIN.get(nxt.era, 0) * x
    frame = grain(frame, g_amt, fi)
    # hook title: first 3.5 s, and fading back in during the loop zoom so the last frame matches the first
    hook_end = reel.hook_end
    hook = reel.spec.get("hook")
    if hook and t < hook_end:
        draw_hook_title(frame, 1.0 if t < hook_end - 0.2 else (hook_end - t) / 0.2, hook)
    if hook and k == len(reel.worlds) - 1 and in_trans:
        ts, te = reel.trans[k]
        draw_hook_title(frame, max(0, ((t - ts) / (te - ts) - 0.55) / 0.45), hook)
    # captions
    cap_y = wk.caption_y
    if cap_y and not in_trans:
        for (a_, b_, txt) in reel.chunks:
            s0 = reel.tw(a_, 0) - 0.06
            e0 = reel.tw(b_, 1) + 0.12
            if s0 <= t < e0:
                pop = min(1.0, (t - s0) / 0.12)
                draw_caption(frame, txt, cap_y, pop)
                break
    if k == len(reel.worlds) - 1 and reel.confetti:
        reel.confetti.draw(frame, t)
    return frame


def sound_fx(reel):
    fx = [(PR.whoosh(b - a + 0.25, k, 0.45 if k in (0, len(reel.trans) - 1) else 0.35), a - 0.1) for k, (a, b) in enumerate(reel.trans)]
    if reel.confetti:
        fx.append((PR.pop(9), reel.confetti.t0))
    return fx


def main():
    spec_path, preview, reuse = PR.parse_args()
    spec = json.load(open(spec_path, encoding="utf8"))
    brand = PR.load_brand(spec.get("brand", "brandzen"))
    name, tmp, out_dir = PR.out_paths(spec_path)
    mp3, words, engine = PR.voice_take(spec, brand, tmp, *(reuse or (None, None)))
    reel = Reel(spec, brand, [tuple(w) for w in words])
    end = spec["worlds"][-1]
    reel.confetti = Confetti(reel.tw(end["confettiOn"]) - 0.05) if end.get("confettiOn") is not None else None
    times = [0.0, reel.hook_end + 0.3]
    for a, b in reel.trans:
        times += [a - 1.0, (a + b) / 2]
    times += [reel.duration - 1.5, reel.duration - 0.05]
    frame = lambda t: render_frame(reel, t, int(t * FPS))
    PR.check_sheet(frame, sorted(set(round(max(0, x), 2) for x in times)), os.path.join(tmp, "check.png"))
    print(f"Length: {reel.duration:.1f}s  Check sheet: {os.path.join(tmp, 'check.png')}")
    if preview:
        return
    music, msrc = PR.music_bed(spec, reel.duration, tmp, name)
    PR.write_voice_meta(tmp, words, engine, spec)
    wav = os.path.join(tmp, "mix.wav")
    PR.mix(mp3, music, reel.duration, sound_fx(reel), wav, os.path.join(tmp, "voice.wav"))
    silent = os.path.join(tmp, "video.mp4")
    PR.render_video(frame, reel.duration, silent)
    out = os.path.join(out_dir, f"{name}.mp4")
    PR.encode_final(silent, wav, out, seconds=reel.duration)
    json.dump({"voice": engine, "music": msrc}, open(os.path.join(tmp, "audio-meta.json"), "w"))
    print(f"Video: {out} ({os.path.getsize(out) / 1e6:.1f} MB), voice: {engine}, music: {msrc}")


if __name__ == "__main__":
    main()
