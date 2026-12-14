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
type Beat = { kind: "hook" | "scene" | "cta" | "end"; label?: string; shot?: Shot; word?: string; note?: string; words: Word[]; seconds: number; start: number };
type Props = { brand: { slug: string; name?: string; handle: string; logo: string; endLine?: string }; url: string; beats: Beat[]; audio: string; tint: string; total: number };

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

const PW = 640;
const PH = 1280;
const Phone: React.FC<{ s: Shot; t: number; T: number; tint: string }> = ({ s, t, T, tint }) => (
  <div style={{ padding: 16, borderRadius: 86, background: "linear-gradient(145deg, #3a3646, #15131c 45%, #2b2835)", boxShadow: `0 60px 140px #000d, 0 0 0 2px #4a4558, 0 0 120px ${tint}22`, transform: `perspective(2400px) rotateY(${Math.sin(T * 0.9) * 4}deg) rotateX(${2 + Math.sin(T * 0.6) * 1.5}deg)` }}>
    <div style={{ position: "relative", borderRadius: 70, overflow: "hidden" }}>
      <Screen s={s} t={t} tint={tint} w={PW} h={PH} />
      <div style={{ position: "absolute", top: 16, left: PW / 2 - 70, width: 140, height: 38, borderRadius: 38, backgroundColor: "#000" }} />
    </div>
  </div>
);

const DW = 960;
const DH = 600;
const Desktop: React.FC<{ s: Shot; t: number; T: number; tint: string; url: string }> = ({ s, t, T, tint, url }) => (
  <div style={{ borderRadius: 26, overflow: "hidden", border: "2px solid #3a3646", backgroundColor: "#16141d", boxShadow: `0 60px 140px #000d, 0 0 120px ${tint}22`, transform: `perspective(2400px) rotateX(${4 + Math.sin(T * 0.7) * 1.5}deg)` }}>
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
const Captions: React.FC<{ b: Beat; t: number; tint: string; size?: number }> = ({ b, t, tint, size = 72 }) => {
  const groups = chunks(b.words);
  const g = [...groups].reverse().find((c) => t >= c[0].at - 0.05) ?? groups[0];
  if (!g) return null;
  const cur = [...g].reverse().find((w) => t >= w.at - 0.05);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "4px 20px", padding: "0 70px" }}>
      {g.map((w, i) => {
        const on = t >= w.at - 0.05;
        const k = ease(t, w.at - 0.05, 0.15);
        return (
          <span key={i} style={{ display: "inline-block", opacity: on ? 1 : 0, transform: `translateY(${(1 - k) * 18}px) scale(${w === cur ? 1.07 : 1})`, fontFamily: head, fontWeight: 900, fontSize: size, lineHeight: 1.08, letterSpacing: "-0.02em", color: w === cur || w.em ? tint : cream, textShadow: "0 6px 0 #000, 0 0 30px #000c", WebkitTextStroke: "2px #000" }}>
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
      <div style={{ opacity: ease(t, 0, 0.4), transform: `translateY(${(1 - ease(t, 0, 0.4)) * 30}px)`, padding: "22px 44px", borderRadius: 60, border: `3px solid ${p.tint}`, fontFamily: mono, fontWeight: 800, fontSize: 52, color: cream }}>
        {p.url} <span style={{ color: p.tint }}>· link in bio</span>
      </div>
      <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 44, color: mute, letterSpacing: 3, marginTop: 30 }}>{"> comment karo"}</div>
      <div style={{ minHeight: 230, fontFamily: head, fontWeight: 900, fontSize: Math.min(220, 1150 / word.length), letterSpacing: "-0.02em", color: p.tint }}>
        {word.slice(0, n)}
        <span style={{ opacity: Math.floor(t * 3) % 2 ? 1 : 0 }}>_</span>
      </div>
      {b.note ? <div style={{ fontFamily: body, fontWeight: 700, fontSize: 46, color: cream, textAlign: "center", padding: "0 110px" }}>{b.note}</div> : null}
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
  // Device enters with a lift when it changes (or on the first beat); same device just swipes to the new section.
  const fresh = !prev?.shot || prev.shot.device !== b.shot?.device;
  const k = ease(t, 0, fresh ? 0.6 : 0.3);
  const lift = fresh ? (1 - k) * 260 : (1 - k) * 40;
  const label = b.label ? b.label.toUpperCase() : "";
  return (
    <AbsoluteFill style={{ backgroundColor: ink, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 900px at 50% 48%, ${b.kind === "end" ? "#2a1d3a" : "#2a160e"}, transparent 70%)` }} />
      <AbsoluteFill style={{ backgroundImage: "linear-gradient(#ffffff08 2px, transparent 2px), linear-gradient(90deg, #ffffff08 2px, transparent 2px)", backgroundSize: "90px 90px", backgroundPosition: `0 ${-T * 30}px`, opacity: 0.6 }} />
      {b.shot ? (
        <>
          <div style={{ position: "absolute", left: 0, right: 0, top: b.shot.device === "phone" ? 250 : 480, display: "flex", justifyContent: "center", opacity: fresh ? k : 0.4 + 0.6 * k, transform: `translateY(${lift}px) scale(${fresh ? 0.92 + 0.08 * k : 1})` }}>
            {b.shot.device === "phone" ? <Phone s={b.shot} t={t} T={T} tint={p.tint} /> : <Desktop s={b.shot} t={t} T={T} tint={p.tint} url={p.url} />}
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, top: b.shot.device === "phone" ? 1610 : b.kind === "hook" ? 1220 : 1230 }}>
            <Captions b={b} t={t} tint={p.tint} size={b.shot.device === "phone" ? 70 : 92} />
          </div>
        </>
      ) : null}
      {b.kind === "cta" ? <Cta p={p} b={b} t={t} /> : null}
      {b.kind === "end" ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 46 }}>
          <div style={{ opacity: ease(t, 0.05, 0.45) }}>
            <Logo p={p} size={190} />
          </div>
          <div style={{ opacity: ease(t, 0.35, 0.45), fontFamily: head, fontWeight: 900, fontSize: 60, color: cream }}>{p.brand.endLine}</div>
          <div style={{ opacity: ease(t, 0.6, 0.45), fontFamily: body, fontWeight: 800, fontSize: 64, color: p.tint }}>{p.url}</div>
        </AbsoluteFill>
      ) : null}
      {b.kind !== "end" ? (
        <div style={{ position: "absolute", top: 70, left: 0, right: 0, display: "grid", justifyItems: "center", gap: 18 }}>
          <Logo p={p} size={56} />
          {label ? (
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
