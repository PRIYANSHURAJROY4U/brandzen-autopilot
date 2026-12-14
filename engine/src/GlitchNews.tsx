// "Glitch news" reel: a breaking tech/platform story told as an incident log. The screen itself glitches,
// a status board flips red, dashboards fail, and the story turns on one insight. Built by
// scripts/make-glitch.mjs; see docs/reel-glitch.md.
import React from "react";
import { AbsoluteFill, CalculateMetadataFunction, Composition, Easing, cancelRender, continueRender, delayRender, interpolate, random, staticFile, useCurrentFrame } from "remotion";
import { Audio } from "@remotion/media";
import { loadFont as loadMono } from "@remotion/google-fonts/JetBrainsMono";

const mono = loadMono("normal", { weights: ["500", "800"], subsets: ["latin"] }).fontFamily;
const fontWait = delayRender("Loading glitch fonts");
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
const ink = "#08070d";
const cream = "#F5F1E8";
const mute = "#8f8a9c";
const red = "#ff3b3b";
const green = "#27d17f";
const panel = "#121019";
const line = "#2a2634";

type Word = { t: string; at: number; em: boolean };
type Item = { name?: string; label?: string; state?: string; at: number };
type Scene = { type: string; [k: string]: unknown };
type Beat = { kind: "hook" | "scene" | "cta" | "end"; scene?: Scene; word?: string; note?: string; words: Word[]; seconds: number; start: number };
type Props = { brand: { slug: string; name?: string; handle: string; logo: string; endLine?: string }; tag: string; beats: Beat[]; audio: string; tint: string; total: number };

const str = (s: Scene | undefined, k: string) => (s?.[k] as string) ?? "";
const items = (s: Scene | undefined, k: string) => (s?.[k] as Item[]) ?? [];
const ease = (t: number, a: number, d = 0.3) => interpolate(t - a, [0, d], [0, 1], { ...clamp, easing: out });

// RGB-split text: the glitch look, strongest right after `at`.
const Split: React.FC<{ t: number; at?: number; amp?: number; style?: React.CSSProperties; children: React.ReactNode }> = ({ t, at = 0, amp = 1, style, children }) => {
  const d = t - at;
  const k = d >= 0 && d < 0.35 ? (1 - d / 0.35) * amp : 0;
  const j = k ? (random(`s${Math.floor(t * 30)}`) - 0.5) * 30 * k : 0;
  return (
    <div style={{ position: "relative", ...style }}>
      {k ? <div style={{ position: "absolute", inset: 0, color: "#ff2e63", transform: `translate(${j - 8 * k}px, 0)`, mixBlendMode: "screen", opacity: 0.85 }}>{children}</div> : null}
      {k ? <div style={{ position: "absolute", inset: 0, color: "#2ee6ff", transform: `translate(${-j + 8 * k}px, 0)`, mixBlendMode: "screen", opacity: 0.85 }}>{children}</div> : null}
      <div style={{ position: "relative", transform: `translateX(${j * 0.3}px)` }}>{children}</div>
    </div>
  );
};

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

const Dot: React.FC<{ c: string; t: number }> = ({ c, t }) => <span style={{ display: "inline-block", width: 26, height: 26, borderRadius: 26, backgroundColor: c, boxShadow: `0 0 ${16 + 8 * Math.sin(t * 8)}px ${c}` }} />;

const Panel: React.FC<{ title: string; t: number; children: React.ReactNode; tone?: string }> = ({ title, t, children, tone }) => (
  <div style={{ width: 880, backgroundColor: panel, border: `2px solid ${tone ?? line}`, borderRadius: 34, overflow: "hidden", boxShadow: `0 40px 120px #000c${tone ? `, 0 0 80px ${tone}33` : ""}` }}>
    <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "22px 30px", borderBottom: `2px solid ${line}`, fontFamily: mono, fontWeight: 800, fontSize: 28, color: mute, letterSpacing: 1 }}>
      <span style={{ display: "flex", gap: 10 }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <span key={c} style={{ width: 18, height: 18, borderRadius: 18, backgroundColor: c, opacity: 0.8 }} />
        ))}
      </span>
      <span style={{ marginLeft: 12 }}>{title}</span>
      <span style={{ marginLeft: "auto", opacity: Math.floor(t * 2) % 2 ? 1 : 0.3 }}>● LIVE</span>
    </div>
    <div style={{ padding: 34 }}>{children}</div>
  </div>
);

// ---------- scenes ----------
const ErrorCard: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Split t={t} at={0} amp={1.4}>
    <div style={{ width: 760, padding: "60px 50px", borderRadius: 40, backgroundColor: panel, border: `3px solid ${red}`, display: "grid", justifyItems: "center", gap: 26, boxShadow: `0 0 120px ${red}44` }}>
      <svg width={130} height={130} viewBox="0 0 24 24" fill="none" stroke={red} strokeWidth={1.8} strokeLinecap="round">
        <path d="M12 3 2 20h20ZM12 10v4M12 17h.01" />
      </svg>
      <div style={{ fontFamily: head, fontWeight: 900, fontSize: 62, color: cream, textAlign: "center" }}>{str(s, "label") || "Something went wrong"}</div>
      <div style={{ padding: "18px 60px", borderRadius: 60, border: `2px solid ${line}`, fontFamily: mono, fontWeight: 800, fontSize: 32, color: mute }}>Try again</div>
    </div>
  </Split>
);

const Clock: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <div style={{ display: "grid", justifyItems: "center", gap: 44 }}>
    <Split t={t} at={0.05}>
      <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 200, color: cream, letterSpacing: -6, lineHeight: 1 }}>{str(s, "time")}</div>
    </Split>
    <div style={{ fontFamily: mono, fontWeight: 500, fontSize: 36, color: mute, letterSpacing: 2 }}>{str(s, "note")}</div>
    <div style={{ display: "flex", gap: 26, marginTop: 20 }}>
      {items(s, "apps").map((a, i) => {
        const down = t >= a.at;
        const k = ease(t, a.at, 0.2);
        return (
          <Split key={i} t={t} at={a.at} amp={0.8}>
            <div style={{ width: 250, height: 250, borderRadius: 50, backgroundColor: down ? `${red}1f` : panel, border: `3px solid ${down ? red : line}`, display: "grid", placeItems: "center", alignContent: "center", gap: 16, transform: `scale(${1 - 0.06 * Math.sin(k * Math.PI)})` }}>
              <div style={{ fontFamily: head, fontWeight: 900, fontSize: 96, color: down ? red : cream, opacity: down ? 0.6 + 0.4 * (Math.floor(t * 6) % 2) : 1 }}>{(a.name ?? "?").slice(0, 1)}</div>
              <div style={{ fontFamily: body, fontWeight: 800, fontSize: 30, color: down ? red : mute }}>{a.name}</div>
            </div>
          </Split>
        );
      })}
    </div>
  </div>
);

const StatusRows: React.FC<{ s?: Scene; t: number; restore?: boolean }> = ({ s, t, restore }) => (
  <Panel title={str(s, "title") || "status"} t={t} tone={restore ? green : red}>
    <div style={{ display: "grid", gap: 26 }}>
      {items(s, "rows").map((r, i) => {
        const flipped = t >= r.at;
        const c = restore ? (flipped ? green : red) : flipped ? red : green;
        const label = restore ? (flipped ? r.state ?? "Resolved" : "High disruption") : flipped ? r.state ?? "High disruption" : "Operational";
        return (
          <Split key={i} t={t} at={r.at} amp={0.7}>
            <div style={{ display: "flex", alignItems: "center", gap: 24, padding: "26px 28px", borderRadius: 22, backgroundColor: flipped ? `${c}14` : "transparent", border: `2px solid ${flipped ? `${c}66` : line}` }}>
              <Dot c={c} t={t} />
              <div style={{ flex: 1, fontFamily: head, fontWeight: 800, fontSize: 40, color: cream, whiteSpace: "nowrap" }}>{r.name}</div>
              <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 28, color: c, textTransform: "uppercase" }}>{label}</div>
            </div>
          </Split>
        );
      })}
    </div>
  </Panel>
);

const Dashboard: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Panel title={str(s, "title") || "ads dashboard"} t={t}>
    <div style={{ display: "grid", gap: 24 }}>
      {items(s, "tiles").map((r, i) => {
        const failed = t >= r.at;
        const spin = (t * 360) % 360;
        return (
          <Split key={i} t={t} at={r.at} amp={0.8}>
            <div style={{ display: "flex", alignItems: "center", gap: 26, padding: "30px 30px", borderRadius: 24, backgroundColor: failed ? `${red}14` : "#181521", border: `2px solid ${failed ? `${red}77` : line}` }}>
              {failed ? (
                <svg width={56} height={56} viewBox="0 0 24 24" fill="none" stroke={red} strokeWidth={2.6} strokeLinecap="round">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              ) : (
                <svg width={56} height={56} viewBox="0 0 24 24" style={{ transform: `rotate(${spin}deg)` }}>
                  <circle cx={12} cy={12} r={9} fill="none" stroke={mute} strokeWidth={2.6} strokeDasharray="40 20" strokeLinecap="round" />
                </svg>
              )}
              <div style={{ flex: 1, fontFamily: head, fontWeight: 800, fontSize: 46, color: failed ? cream : mute }}>{r.label}</div>
              <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 26, color: failed ? red : mute }}>{failed ? "FAILED" : "LOADING"}</div>
            </div>
          </Split>
        );
      })}
    </div>
  </Panel>
);

const Question: React.FC<{ s?: Scene; t: number; tint: string }> = ({ s, t, tint }) => {
  const k = ease(t, 0.1, 0.45);
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 20 }}>
      <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 40, color: mute, letterSpacing: 3, textTransform: "uppercase" }}>{str(s, "label")}</div>
      <Split t={t} at={0.1} amp={1.3}>
        <div style={{ fontFamily: head, fontWeight: 900, fontSize: 560, lineHeight: 0.9, color: tint, transform: `scale(${0.6 + 0.4 * k}) rotate(${(1 - k) * -14}deg)`, textShadow: `0 0 120px ${tint}66` }}>?</div>
      </Split>
      <div style={{ fontFamily: body, fontWeight: 800, fontSize: 40, color: cream, opacity: ease(t, 0.6) }}>{str(s, "note")}</div>
    </div>
  );
};

// The dashboard goes dark, but a pulse keeps running underneath: "the car was moving, the dashboard was blind".
const Blackout: React.FC<{ s?: Scene; t: number; tint: string }> = ({ s, t, tint }) => {
  const dark = ease(t, 0.15, 0.5);
  const W = 880;
  const pts = Array.from({ length: 120 }, (_, i) => {
    const x = (i / 119) * W;
    const ph = (x / W) * 6 - t * 3;
    const beat = Math.abs(((ph % 2) + 2) % 2 - 1) < 0.06 ? -120 * Math.sin(((((ph % 2) + 2) % 2) - 0.94) * 26) : 0;
    return `${x},${170 + beat + 6 * Math.sin(ph * 4)}`;
  });
  return (
    <div style={{ display: "grid", justifyItems: "center", gap: 40 }}>
      <div style={{ position: "relative", width: W, height: 520, borderRadius: 34, border: `2px solid ${line}`, backgroundColor: panel, overflow: "hidden" }}>
        <div style={{ position: "absolute", inset: 0, padding: 40, display: "grid", gap: 26, opacity: 1 - dark }}>
          {[0.8, 0.55, 0.7].map((w, i) => (
            <div key={i} style={{ height: 70, width: `${w * 100}%`, borderRadius: 16, backgroundColor: "#221e2c" }} />
          ))}
        </div>
        <div style={{ position: "absolute", inset: 0, backgroundColor: "#000", opacity: dark * 0.92 }} />
        <svg width={W} height={340} style={{ position: "absolute", left: 0, top: 90, opacity: dark }}>
          <polyline points={pts.join(" ")} fill="none" stroke={tint} strokeWidth={6} strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 14px ${tint})` }} />
        </svg>
        <div style={{ position: "absolute", top: 28, left: 34, fontFamily: mono, fontWeight: 800, fontSize: 28, color: dark > 0.5 ? red : mute }}>{dark > 0.5 ? "NO SIGNAL" : "DASHBOARD"}</div>
      </div>
      <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 38, color: tint, opacity: dark, letterSpacing: 2 }}>{str(s, "label")}</div>
    </div>
  );
};

const scenes: Record<string, React.FC<{ s?: Scene; t: number; tint: string }>> = {
  error: ErrorCard,
  clock: Clock,
  status: StatusRows,
  restore: (x) => <StatusRows {...x} restore />,
  dashboard: Dashboard,
  question: Question,
  blackout: Blackout,
};

// ---------- captions ----------
const chunks = (words: Word[]) => {
  const res: Word[][] = [[]];
  for (const w of words) {
    const cur = res[res.length - 1];
    cur.push(w);
    if (cur.length >= 4 || /[,.?!]$/.test(w.t)) res.push([]);
  }
  return res.filter((c) => c.length);
};
const Captions: React.FC<{ b: Beat; t: number; tint: string; big?: boolean }> = ({ b, t, tint, big }) => {
  const groups = big ? [b.words] : chunks(b.words);
  const g = [...groups].reverse().find((c) => t >= c[0].at - 0.05) ?? groups[0];
  const cur = [...g].reverse().find((w) => t >= w.at - 0.05);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: big ? "4px 30px" : "4px 20px", padding: "0 80px" }}>
      {g.map((w, i) => {
        const on = t >= w.at - 0.05;
        const k = ease(t, w.at - 0.05, 0.15);
        const word = (
          <span style={{ display: "inline-block", opacity: on ? 1 : big ? 0.12 : 0, transform: `translateY(${(1 - k) * 18}px) scale(${w === cur ? 1.07 : 1})`, fontFamily: head, fontWeight: 900, fontSize: big ? 128 : 76, lineHeight: 1.06, letterSpacing: "-0.02em", color: w === cur || w.em ? tint : cream, textShadow: "0 6px 0 #000, 0 0 30px #000c", WebkitTextStroke: big ? undefined : "2px #000" }}>
            {w.t.replace(/\*/g, "")}
          </span>
        );
        return big && w.em ? (
          <Split key={i} t={t} at={w.at} amp={1.2}>
            {word}
          </Split>
        ) : (
          <React.Fragment key={i}>{word}</React.Fragment>
        );
      })}
    </div>
  );
};

const Cta: React.FC<{ b: Beat; t: number; tint: string }> = ({ b, t, tint }) => {
  const word = b.word ?? "GROW";
  const n = Math.max(0, Math.min(word.length, Math.floor((t - 0.9) * 9)));
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 36 }}>
      <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 44, color: mute, letterSpacing: 3 }}>{"> comment karo"}</div>
      <Split t={t} at={0.9 + word.length / 9} amp={1.2}>
        <div style={{ minHeight: 230, fontFamily: head, fontWeight: 900, fontSize: Math.min(220, 1150 / word.length), letterSpacing: "-0.02em", color: tint }}>
          {word.slice(0, n)}
          <span style={{ opacity: Math.floor(t * 3) % 2 ? 1 : 0 }}>_</span>
        </div>
      </Split>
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
  const S = b.scene ? scenes[b.scene.type] : undefined;
  // Cut glitch: a few frames of slices, jitter and RGB split at every beat change.
  const g = bi > 0 && t < 0.2 ? 1 - t / 0.2 : 0;
  const jx = g ? (random(`j${Math.floor(T * 30)}`) - 0.5) * 60 * g : 0;
  const zoom = 1 + 0.03 * ease(t, 0, b.seconds) + (g ? 0.04 * g : 0);
  return (
    <AbsoluteFill style={{ backgroundColor: ink, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(1000px 800px at 50% 35%, ${b.kind === "end" ? "#2a1d3a" : "#1a0d14"}, transparent 70%)` }} />
      <AbsoluteFill style={{ transform: `translateX(${jx}px) scale(${zoom})` }}>
        {b.kind === "hook" ? (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
            <div style={{ position: "absolute", top: 330, opacity: 0.9 }}>
              <ErrorCard s={b.scene} t={t} />
            </div>
            <div style={{ position: "absolute", top: 1040, left: 0, right: 0 }}>
              <Captions b={b} t={t} tint={p.tint} big />
            </div>
          </AbsoluteFill>
        ) : null}
        {b.kind === "scene" ? (
          <>
            {S ? (
              <div style={{ position: "absolute", left: 0, right: 0, top: 300, height: 980, display: "flex", alignItems: "center", justifyContent: "center" }}>
                <S s={b.scene} t={t} tint={p.tint} />
              </div>
            ) : (
              <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
                <Captions b={b} t={t} tint={p.tint} big />
              </AbsoluteFill>
            )}
            {S ? (
              <div style={{ position: "absolute", top: 1340, left: 0, right: 0 }}>
                <Captions b={b} t={t} tint={p.tint} />
              </div>
            ) : null}
          </>
        ) : null}
        {b.kind === "cta" ? <Cta b={b} t={t} tint={p.tint} /> : null}
        {b.kind === "end" ? (
          <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 46 }}>
            <div style={{ opacity: ease(t, 0.05, 0.45) }}>
              <Logo p={p} size={190} />
            </div>
            <div style={{ opacity: ease(t, 0.35, 0.45), fontFamily: head, fontWeight: 900, fontSize: 60, color: cream }}>{p.brand.endLine}</div>
            <div style={{ opacity: ease(t, 0.6, 0.45), fontFamily: body, fontWeight: 800, fontSize: 64, color: p.tint }}>{p.brand.handle}</div>
          </AbsoluteFill>
        ) : null}
      </AbsoluteFill>
      {/* glitch slices on cuts */}
      {g
        ? [0, 1, 2].map((i) => {
            const y = random(`y${i}${Math.floor(T * 30)}`) * 1800;
            return <div key={i} style={{ position: "absolute", left: 0, right: 0, top: y, height: 20 + 60 * random(`h${i}${Math.floor(T * 30)}`), backgroundColor: i % 2 ? "#2ee6ff22" : "#ff2e6322", transform: `translateX(${(random(`x${i}${Math.floor(T * 30)}`) - 0.5) * 200}px)` }} />;
          })
        : null}
      {/* scanlines */}
      <AbsoluteFill style={{ backgroundImage: "repeating-linear-gradient(0deg, #ffffff07 0px, #ffffff07 2px, transparent 2px, transparent 5px)", pointerEvents: "none" }} />
      {b.kind !== "end" ? (
        <div style={{ position: "absolute", top: 90, left: 0, right: 0, display: "grid", justifyItems: "center", gap: 18 }}>
          <Logo p={p} size={60} />
          <div style={{ fontFamily: mono, fontWeight: 800, fontSize: 26, letterSpacing: 4, color: red, display: "flex", gap: 14, alignItems: "center" }}>
            <span style={{ width: 14, height: 14, borderRadius: 14, backgroundColor: red, opacity: Math.floor(T * 2) % 2 ? 1 : 0.25 }} />
            {p.tag}
          </div>
        </div>
      ) : null}
      <div style={{ position: "absolute", top: 0, left: 0, height: 10, width: `${(100 * T) / p.total}%`, backgroundColor: p.tint }} />
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
    </AbsoluteFill>
  );
};

const meta: CalculateMetadataFunction<Props> = ({ props }) => ({ durationInFrames: Math.max(30, Math.round(props.total * FPS)) });
const placeholder: Props = { brand: { slug: "brandzen", handle: "@brandzen4u", logo: "logo.png" }, tag: "INCIDENT LOG", beats: [{ kind: "end", words: [], seconds: 2, start: 0 }], audio: "", tint: "#FF7A2F", total: 2 };

export const GlitchNews = () => <Composition id="GlitchNews" component={Reel} durationInFrames={60} fps={FPS} width={1080} height={1920} calculateMetadata={meta} defaultProps={placeholder} />;
