"""Original music bed + sound effects. make_bed.py spec.json out_music.wav out_sfx.wav"""
import json, math, random, struct, sys, wave
from array import array

spec = json.load(open(sys.argv[1]))
SR, dur, cuts, ticks = 44100, spec["dur"], spec["cuts"], spec["ticks"]
rnd = random.Random(spec["seed"])
N = int(SR * dur)
TAU = 2 * math.pi
beat = 60 / rnd.choice([100, 104, 108, 112])
key = rnd.choice([0, 2, 3, 5, -2])
prog = rnd.choice([
    [(0, 3, 7, 10), (-4, 0, 3, 7), (3, 7, 10, 14), (-2, 2, 5, 9)],
    [(0, 3, 7, 10), (5, 8, 12, 15), (-4, 0, 3, 7), (-2, 2, 5, 9)],
    [(-4, 0, 3, 7), (-2, 2, 5, 9), (0, 3, 7, 10), (0, 3, 7, 14)]])


def hz(s):
    return 220 * 2 ** ((s + key) / 12)


def put(buf, t, length, fn):
    s = int(t * SR)
    for i in range(max(0, -s), min(int(length * SR), N - s)):
        buf[s + i] += fn(i / SR)


def wav(path, buf, peak):
    m = max(max(buf), -min(buf), 1e-6)
    with wave.open(path, "wb") as w:
        w.setparams((1, 2, SR, 0, "NONE", ""))
        w.writeframes(struct.pack(f"<{N}h", *[int(32767 * peak * x / m) for x in buf]))


mu = array("d", bytes(8 * N))
bar = 4 * beat
for b in range(int(dur / bar) + 1):
    ch = prog[b % 4]

    def pad(t, ch=ch):
        e = min(1, t / .25) * min(1, max(0, (bar - t) / .25))
        return .045 * e * sum(math.sin(TAU * hz(s) * t) + .5 * math.sin(TAU * hz(s) * 1.004 * t) for s in ch)
    put(mu, b * bar, bar, pad)
    for k in (0, 1.5, 2.5, 3.5):
        f = hz(ch[0]) / 4
        put(mu, b * bar + k * beat, .4, lambda t, f=f: .3 * math.exp(-6 * t) * (math.sin(TAU * f * t) + .3 * math.sin(2 * TAU * f * t)))
    for j in range(8):
        f = 2 * hz(ch[[0, 2, 1, 3, 2, 1, 3, 2][j]])
        put(mu, b * bar + j * beat / 2, .5, lambda t, f=f: .05 * math.exp(-9 * t) * (math.sin(TAU * f * t) + .3 * math.sin(3 * TAU * f * t)))
for i in range(int(dur / beat)):
    t = i * beat
    if cuts[1] <= t < dur - 2:
        put(mu, t, .35, lambda x: .42 * math.exp(-9 * x) * math.sin(TAU * (46 * x + 3 * (1 - math.exp(-30 * x)))))
        if i % 2:
            put(mu, t, .14, lambda x: .12 * rnd.uniform(-1, 1) * math.exp(-30 * x))
        put(mu, t + beat / 2, .05, lambda x: .06 * rnd.uniform(-1, 1) * math.exp(-80 * x))
fade = int(SR * 1.2)
for i in range(fade):
    mu[N - 1 - i] *= i / fade
wav(sys.argv[2], mu, .7)

fx = array("d", bytes(8 * N))
for c in cuts[1:]:  # whoosh into each scene
    st = [0.0]

    def whoosh(t, st=st):
        st[0] += (.03 + .35 * t / .4) * (rnd.uniform(-1, 1) - st[0])
        return .5 * st[0] * math.sin(math.pi * t / .4) ** 2
    put(fx, c - .25, .4, whoosh)
for t in ticks:  # soft pop as each card lands
    f = rnd.choice([660, 740, 830])
    put(fx, t, .09, lambda x, f=f: .22 * math.exp(-55 * x) * math.sin(TAU * f * x))
put(fx, 0, .9, lambda x: .8 * math.exp(-5 * x) * math.sin(TAU * (40 * x + 4 * (1 - math.exp(-18 * x)))))
put(fx, cuts[-1], 1.2, lambda x: .25 * math.exp(-3.5 * x) * (math.sin(TAU * 880 * x) + .6 * math.sin(TAU * 1318.5 * x)))
wav(sys.argv[3], fx, .6)
