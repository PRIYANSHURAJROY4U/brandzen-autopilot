// "Site tour" reel: real screen footage of a website, captured frame by frame while a headless browser
// scrolls, taps and switches theme, shown inside a phone (or a desktop browser window) with a voiceover,
// karaoke captions and a section label. Built by scripts/make-sitetour.mjs; see docs/reel-sitetour.md.
import React from "react";
import { AbsoluteFill, CalculateMetadataFunction, Composition, Easing, Img, cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Audio } from "@remotion/media";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

const mono = loadMono("normal", { weights: ["500", "800"], subsets: ["latin"] }).fontFamily;
const fontWait = delayRender("Loading tour fonts");
Promise.all(
  [
    ["Archivo", "archivo", "400 900"],
    ["Manrope", "manrope", "400 700"],
  ].map(async ([family, file, weight]) => {
    const font = new FontFace(family, `url(${staticFile(`fonts/${file}.woff2`)})`, { weight });
    document.fonts.add(await font.load());
  }),
).then(() => continueRender(fontWait), cancelRender);
const head = "Archivo, sans-serif";
const body = "Manrope, sans-serif";

const FPS = 30;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const ink = "#0B0A12";
const cream = "#F5F1E8";
const mute = "#9a94a8";

type Word = { t: string; at: number; em: boolean };
type Tap = { at: number; x: number; y: number };
type Shot = { device: "phone" | "desktop"; dir: string; count: number; taps: Tap[] };
type Note = { app: string; text: string; at: number };
type UI = { type: "lock" | "search"; time?: string; date?: string; notes?: Note[]; query?: string; result?: { title: string; url: string; desc: string }; tapAt?: number };
type Beat = { kind: "hook" | "scene" | "statement" | "cta" | "end"; label?: string; clock?: string; shot?: Shot; ui?: UI; word?: string; note?: string; words: Word[]; seconds: number; start: number };
type Props = { brand: { slug: string; name?: string; handle: string; logo: string; endLine?: string }; url: string; endLine?: string; night?: boolean; beats: Beat[]; audio: string; tint: string; total: number };

const ease = (t: number, a: number, d = 0.3) => interpolate(t - a, [0, d], [0, 1], { ...clamp, easing: out });

const Logo: React.FC<{ p: Props; size: number }> = ({ p, size }) => {
  const url = `url(${staticFile(`brands/${p.brand.slug}/${p.brand.logo}`)})`;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.28 }}>
      <div style={{ width: size, height: size, backgroundColor: cream, maskImage: url, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }} />
      <div style={{ fontFamily: head, fontWeight: 900, fontSize: size * 0.72, letterSpacing: "-0.03em", color: cream }}>
        {(p.brand.name ?? "").replace(/Zen$/, "")}
        <span style={{ color: p.tint }}>{p.brand.name?.endsWith("Zen") ? "Zen" : ""}</span>
      </div>
    </div>
  );
};

// The captured frames of one beat, with tap ripples on top.
const Screen: React.FC<{ s: Shot; t: number; tint: string; w: number; h: number }> = ({ s, t, tint, w, h }) => {
  const i = Math.max(0, Math.min(s.count - 1, Math.floor(t * FPS)));
  return (
    <div style={{ position: "relative", width: w, height: h, overflow: "hidden", backgroundColor: ink }}>
      <Img src={staticFile(`${s.dir}/f${String(i).padStart(4, "0")}.jpg`)} style={{ width: w, height: h, display: "block" }} />
      {s.taps.map((tp, k) => {
        const d = t - tp.at;
        if (d < -0.25 || d > 0.7) return null;
        const press = d < 0 ? 1 - Math.abs(d) / 0.25 : Math.max(0, 1 - d / 0.25);
        const ring = d < 0 ? 0 : ease(d, 0, 0.6);
        return (
          <React.Fragment key={k}>
            <div style={{ position: "absolute", left: tp.x * w - 46, top: tp.y * h - 46, width: 92, height: 92, borderRadius: 92, backgroundColor: "#ffffff", opacity: 0.45 * press, transform: `scale(${0.8 + 0.2 * press})`, boxShadow: "0 6px 30px #0008" }} />
            <div style={{ position: "absolute", left: tp.x * w - 46, top: tp.y * h - 46, width: 92, height: 92, borderRadius: 92, border: `5px solid ${tint}`, opacity: 1 - ring, transform: `scale(${1 + ring * 1.6})` }} />
          </React.Fragment>
        );
      })}
    </div>
  );
};

const PW = 680;
const PH = 1360;
// Built-in phone screens (no capture): a lock screen with notifications, and a plain search page.
const Lock: React.FC<{ u: UI; t: number }> = ({ u, t }) => (
  <div style={{ width: PW, height: PH, background: "radial-gradient(700px 900px at 50% 20%, #1d2240, #07080f 70%)", display: "flex", flexDirection: "column", alignItems: "center", paddingTop: 150 }}>
    <div style={{ fontFamily: body, fontWeight: 600, fontSize: 30, color: "#c9cbe0" }}>{u.date}</div>
    <div style={{ fontFamily: head, fontWeight: 700, fontSize: 190, lineHeight: 1, color: "#eef0ff", letterSpacing: "-0.03em" }}>{u.time}</div>
    <div style={{ marginTop: 120, display: "grid", gap: 18, width: PW - 60 }}>
      {(u.notes ?? []).map((n, i) => {
        const k = ease(t, n.at - 0.1, 0.4);
        return (
          <div key={i} style={{ opacity: k, transform: `translateY(${(1 - k) * -40}px) scale(${0.96 + 0.04 * k})`, padding: "22px 26px", borderRadius: 34, backgroundColor: "#ffffff1f", backdropFilter: "blur(20px)", border: "1px solid #ffffff22" }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontFamily: body, fontWeight: 700, fontSize: 24, color: "#c9cbe0", textTransform: "uppercase", letterSpacing: 1 }}>
              <span>{n.app}</span>
              <span>now</span>
            </div>
            <div style={{ marginTop: 8, fontFamily: body, fontWeight: 700, fontSize: 32, color: "#fff" }}>{n.text}</div>
          </div>
        );
      })}
    </div>
  </div>
);
const Search: React.FC<{ u: UI; t: number; tint: string }> = ({ u, t, tint }) => {
  const q = u.query ?? "";
  const typed = q.slice(0, Math.max(0, Math.floor((t - 0.15) * 30)));
  const doneAt = 0.15 + q.length / 30;
  const k = ease(t, doneAt + 0.15, 0.35);
  const tap = u.tapAt ?? 99;
  const d = t - tap;
  return (
    <div style={{ width: PW, height: PH, backgroundColor: "#0f0f14", padding: "110px 34px 0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 18, padding: "22px 28px", borderRadius: 50, backgroundColor: "#1f1f28", border: "2px solid #34343f", fontFamily: body, fontWeight: 600, fontSize: 31, color: "#f2f2f7", minHeight: 88 }}>
        <span style={{ fontSize: 30, opacity: 0.7 }}>⌕</span>
        <span>
          {typed}
          <span style={{ opacity: t < doneAt + 0.2 && Math.floor(t * 3) % 2 ? 1 : 0, color: tint }}>|</span>
        </span>
      </div>
      <div style={{ marginTop: 50, opacity: k, transform: `translateY(${(1 - k) * 30}px)` }}>
        <div style={{ position: "relative", padding: "26px 26px", borderRadius: 28, backgroundColor: d > 0 && d < 0.5 ? "#2a2018" : "#17171e", border: `2px solid ${d > 0 ? tint : "#26262f"}` }}>
          <div style={{ fontFamily: body, fontWeight: 600, fontSize: 24, color: "#9ea0b4" }}>{u.result?.url}</div>
          <div style={{ marginTop: 8, fontFamily: head, fontWeight: 800, fontSize: 38, color: "#ffb48a" }}>{u.result?.title}</div>
          <div style={{ marginTop: 10, fontFamily: body, fontWeight: 500, fontSize: 26, lineHeight: 1.35, color: "#c4c5d4" }}>{u.result?.desc}</div>
          {d > -0.25 && d < 0.7 ? (
            <div style={{ position: "absolute", left: 160 - 46, top: 90 - 46, width: 92, height: 92, borderRadius: 92, border: `5px solid ${tint}`, opacity: d < 0 ? 0.6 : 1 - ease(d, 0, 0.6), transform: `scale(${d < 0 ? 0.9 : 1 + ease(d, 0, 0.6) * 1.6})`, backgroundColor: d < 0.15 ? "#ffffff55" : "transparent" }} />
          ) : null}
        </div>
        {[0, 1].map((i) => (
          <div key={i} style={{ marginTop: 26, padding: 26, borderRadius: 28, backgroundColor: "#15151b", opacity: 0.5 }}>
            <div style={{ width: 220, height: 20, borderRadius: 10, backgroundColor: "#2a2a34" }} />
            <div style={{ marginTop: 16, width: 470, height: 30, borderRadius: 12, backgroundColor: "#2a2a34" }} />
            <div style={{ marginTop: 14, width: 540, height: 20, borderRadius: 10, backgroundColor: "#22222b" }} />
          </div>
        ))}
      </div>
    </div>
  );
};

const Phone: React.FC<{ b: Beat; t: number; tint: string }> = ({ b, t, tint }) => (
  <div style={{ padding: 16, borderRadius: 86, background: "linear-gradient(145deg, #3a3646, #15131c 45%, #2b2835)", boxShadow: `0 60px 140px #000d, 0 0 0 2px #4a4558, 0 0 120px ${tint}22` }}>
    <div style={{ position: "relative", borderRadius: 70, overflow: "hidden" }}>
      {b.shot ? <Screen s={b.shot} t={t} tint={tint} w={PW} h={PH} /> : b.ui?.type === "lock" ? <Lock u={b.ui} t={t} /> : b.ui ? <Search u={b.ui} t={t} tint={tint} /> : null}
      <div style={{ position: "absolute", top: 16, left: PW / 2 - 70, width: 140, height: 38, borderRadius: 38, backgroundColor: "#000" }} />
    </div>
  </div>
);

const DW = 960;
const DH = 600;
const Desktop: React.FC<{ s: Shot; t: number; tint: string; url: string }> = ({ s, t, tint, url }) => (
  <div style={{ borderRadius: 26, overflow: "hidden", border: "2px solid #3a3646", backgroundColor: "#16141d", boxShadow: `0 60px 140px #000d, 0 0 120px ${tint}22` }}>
    <div style={{ display: "flex", alignItems: "center", gap: 22, padding: "16px 22px", borderBottom: "2px solid #2a2634" }}>
      <span style={{ display: "flex", gap: 10 }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} style={{ width: 16, height: 16, borderRadius: 16, backgroundColor: c }} />
        ))}
      </span>
      <div style={{ flex: 1, padding: "10px 22px", borderRadius: 30, backgroundColor: "#0d0c12", fontFamily: mono, fontWeight: 500, fontSize: 24, color: cream }}>
        <span style={{ color: "#27d17f" }}>{"🔒 "}</span>
        {url}
      </div>
    </div>
    <Screen s={s} t={t} tint={tint} w={DW} h={DH} />
  </div>
);

// ---------- captions ----------
const chunks = (words: Word[]) => {
  const res: Word[][] = [[]];
  for (const w of words) {
    const cur = res[res.length - 1];
    cur.push(w);
    if (cur.length >= 4 || /[,.?!:]$/.test(w.t)) res.push([]);
  }
  return res.filter((c) => c.length);
};
const Captions: React.FC<{ b: Beat; t: number; tint: string; size?: number; all?: boolean }> = ({ b, t, tint, size = 72, all }) => {
  const groups = all ? [b.words] : chunks(b.words);
  const g = [...groups].reverse().find((c) => t >= c[0].at - 0.05) ?? groups[0];
  if (!g) return null;
  const cur = [...g].reverse().find((w) => t >= w.at - 0.05);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: `4px ${Math.round(size * 0.3)}px`, padding: "0 150px" }}>
      {g.map((w, i) => {
        const on = t >= w.at - 0.05;
        const k = ease(t, w.at - 0.05, 0.15);
        return (
          <span key={i} style={{ display: "inline-block", opacity: on ? 1 : all ? 0.13 : 0, transform: `translateY(${(1 - k) * 18}px) scale(${w === cur ? 1.07 : 1})`, fontFamily: head, fontWeight: 900, fontSize: size, lineHeight: 1.08, letterSpacing: "-0.02em", color: w === cur || w.em ? tint : cream, textShadow: "0 6px 0 #000, 0 0 30px #000c", WebkitTextStroke: "2px #000" }}>
            {w.t.replace(/\*/g, "")}
          </span>
        );
      })}
    </div>
  );
};

const Cta: React.FC<{ p: Props; b: Beat; t: number }> = ({ p, b, t }) => {
  const word = b.word ?? "GROW";
  const n = Math.max(0, Math.min(word.length, Math.floor((t - 0.6) * 9)));
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 40 }}>
      <div style={{ opacity: ease(t, 0, 0.4), transform: `translateY(${(1 - ease(t, 0, 0.4)) * 30}px)`, padding: "22px 44px", borderRadius: 60, border: `3px solid ${p.tint}`, fontFamily: mono, fontWeight: 800, fontSize: 40, color: cream }}>
        {p.url} <span style={{ color: p.tint }}>· link in bio</span>
      </div>
      <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 44, color: mute, letterSpacing: 3, marginTop: 30 }}>{"> comment karo"}</div>
      <div style={{ minHeight: 230, fontFamily: head, fontWeight: 900, fontSize: Math.min(200, 760 / word.length), letterSpacing: "-0.02em", color: p.tint }}>
        {word.slice(0, n)}
        <span style={{ opacity: Math.floor(t * 3) % 2 ? 1 : 0 }}>_</span>
      </div>
      {b.note ? <div style={{ fontFamily: body, fontWeight: 700, fontSize: 42, color: cream, textAlign: "center", padding: "0 150px" }}>{b.note}</div> : null}
    </AbsoluteFill>
  );
};

// ---------- the reel ----------
const Reel: React.FC<Props> = (p) => {
  const T = useCurrentFrame() / FPS;
  const bi = Math.max(0, p.beats.findIndex((b) => T < b.start + b.seconds));
  const b = p.beats[bi] ?? p.beats[p.beats.length - 1];
  const t = T - b.start;
  const prev = p.beats[bi - 1];
  const dev = (x?: Beat) => (x?.shot ? x.shot.device : x?.ui ? "phone" : null);
  const device = dev(b);
  // The device rises in when it first appears; after that it stays put and only the screen changes.
  const fresh = !device || dev(prev) !== device;
  const k = ease(t, 0, fresh ? 0.6 : 0.25);
  const lift = fresh ? (1 - k) * 260 : 0;
  const label = b.label ? b.label.toUpperCase() : "";
  const bg = p.night ? "#0a0d1c" : b.kind === "end" ? "#2a1d3a" : "#2a160e";
  return (
    <AbsoluteFill style={{ backgroundColor: p.night ? "#06070e" : ink, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 900px at 50% 48%, ${bg}, transparent 70%)` }} />
      <AbsoluteFill style={{ backgroundImage: "linear-gradient(#ffffff08 2px, transparent 2px), linear-gradient(90deg, #ffffff08 2px, transparent 2px)", backgroundSize: "90px 90px", backgroundPosition: `0 ${-T * 30}px`, opacity: 0.5 }} />
      {device ? (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: device === "phone" ? 350 : 480, display: "flex", justifyContent: "center", opacity: fresh ? k : 1, transformOrigin: "50% 0", transform: `translateY(${lift}px) scale(${(device === "phone" ? 0.72 : 0.9) * (fresh ? 0.94 + 0.06 * k : 1)})` }}>
            {device === "phone" ? <Phone b={b} t={t} tint={p.tint} /> : <Desktop s={b.shot!} t={t} tint={p.tint} url={p.url} />}
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: device === "phone" ? 1375 : 1230 }}>
            <Captions b={b} t={t} tint={p.tint} size={device === "phone" ? 62 : 84} />
          </div>
        </>
      ) : null}
      {b.kind === "statement" ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
          <Captions b={b} t={t} tint={p.tint} size={100} all />
        </AbsoluteFill>
      ) : null}
      {b.kind === "cta" ? <Cta p={p} b={b} t={t} /> : null}
      {b.kind === "end" ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 46 }}>
          <div style={{ opacity: ease(t, 0.05, 0.45) }}>
            <Logo p={p} size={150} />
          </div>
          <div style={{ opacity: ease(t, 0.35, 0.45), fontFamily: head, fontWeight: 900, fontSize: 52, color: cream, maxWidth: 760, textAlign: "center", lineHeight: 1.2 }}>{p.endLine ?? p.brand.endLine}</div>
          <div style={{ opacity: ease(t, 0.6, 0.45), fontFamily: body, fontWeight: 800, fontSize: 64, color: p.tint }}>{p.url}</div>
        </AbsoluteFill>
      ) : null}
      {b.kind !== "end" ? (
        <div style={{ position: "absolute", top: 222, left: 0, right: 0, display: "grid", justifyItems: "center", gap: 14 }}>
          <Logo p={p} size={48} />
          {b.clock ? (
            <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 26px", borderRadius: 40, backgroundColor: "#ffffff10", border: "2px solid #ffffff1c", fontFamily: mono, fontWeight: 800, fontSize: 32, letterSpacing: 2, color: "#cfd3ff" }}>
              <span style={{ width: 24, height: 24, borderRadius: 24, boxShadow: "inset -8px -3px 0 0 #cfd3ff", transform: "rotate(-20deg)" }} />
              {b.clock}
            </div>
          ) : label ? (
            <div key={bi} style={{ opacity: ease(t, 0.05, 0.3), transform: `translateY(${(1 - ease(t, 0.05, 0.3)) * 16}px)`, display: "flex", alignItems: "center", gap: 14, fontFamily: mono, fontWeight: 800, fontSize: 28, letterSpacing: 4, color: p.tint }}>
              <span style={{ width: 12, height: 12, borderRadius: 12, backgroundColor: p.tint }} />
              {label}
            </div>
          ) : null}
        </div>
      ) : null}
      <div style={{ position: "absolute", top: 0, left: 0, height: 10, width: `${(100 * T) / p.total}%`, backgroundColor: p.tint }} />
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
    </AbsoluteFill>
  );
};

const meta: CalculateMetadataFunction<Props> = ({ props }) => ({ durationInFrames: Math.max(30, Math.round(props.total * FPS)) });
const placeholder: Props = { brand: { slug: "brandzen", handle: "@brandzen4u", logo: "logo.png" }, url: "brandzen.in", beats: [{ kind: "end", words: [], seconds: 2, start: 0 }], audio: "", tint: "#FF7A2F", total: 2 };

export const SiteTour = () => <Composition id="SiteTour" component={Reel} durationInFrames={60} fps={FPS} width={1080} height={1920} calculateMetadata={meta} defaultProps={placeholder} />;
