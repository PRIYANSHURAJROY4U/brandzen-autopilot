// "Duo" reel: two recurring cartoon characters talk it out (a sceptical shop owner, Seth ji, and Kabir from
// BrandZen) while a board in the middle animates the point. Two voices, a speaker tag and a highlighted
// subtitle at the top, a series tag. Built by scripts/make-duo.mjs; see docs/reel-duo.md.
// Layout keeps everything inside Instagram's safe zones (key content between y 215 and 1600, x 60..960).
import React from "react";
import { AbsoluteFill, CalculateMetadataFunction, Composition, Easing, cancelRender, continueRender, delayRender, interpolate, random, staticFile, useCurrentFrame } from "remotion";
import { Audio } from "@remotion/media";

const fontWait = delayRender("Loading duo fonts");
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
const ease = (t: number, a: number, d = 0.3) => interpolate(t - a, [0, d], [0, 1], { ...clamp, easing: out });
const pop = (t: number, a: number) => interpolate(t - a, [0, 0.18, 0.32], [0, 1.12, 1], clamp);

const ink = "#1d1a24";
const cream = "#F5F1E8";
const paper = "#fffdf8";
const mute = "#7a7486";
const line = "#e6dfd2";
const red = "#e5484d";
const green = "#2f9e5b";
const orange = "#FF7A2F";
const SPK: Record<string, { name: string; color: string }> = {
  seth: { name: "SETH JI", color: "#8a3b2a" },
  kabir: { name: "KABIR · BRANDZEN", color: "#E8601A" },
};

type Word = { t: string; at: number; end: number; em: boolean };
type Item = { [k: string]: unknown; at: number };
type Scene = { type: string; [k: string]: unknown };
type Beat = { kind: "line" | "cta" | "end"; who?: "seth" | "kabir"; mood?: string; scene?: Scene; word?: string; note?: string; words: Word[]; seconds: number; start: number; sceneStart: number };
type Props = { brand: { slug: string; name?: string; handle: string; logo: string }; series: string; beats: Beat[]; audio: string; total: number };

const S = (s: Scene | undefined, k: string) => (s?.[k] as string) ?? "";
const L = (s: Scene | undefined, k: string) => (s?.[k] as Item[]) ?? [];

// ---------- characters ----------
const talking = (b: Beat | undefined, who: string, t: number) => {
  if (!b || b.who !== who) return 0;
  const w = b.words.find((w) => t >= w.at - 0.02 && t <= w.end + 0.02);
  return w ? 0.35 + 0.65 * Math.abs(Math.sin((t - w.at) * 17)) : 0;
};
const blink = (T: number, seed: string) => {
  const period = 2.6 + random(seed) * 1.6;
  const ph = (T + random(seed + "o") * period) % period;
  return ph < 0.12 ? 0.1 : 1;
};

type CharProps = { T: number; open: number; mood: string; speaking: boolean; point: number };

const Seth: React.FC<CharProps> = ({ T, open, mood, speaking, point }) => {
  const skin = "#e3a77c";
  const sk2 = "#c98c62";
  const bob = Math.sin(T * 2.2) * 3 + (speaking ? Math.sin(T * 6) * 2 : 0);
  const brow = mood === "angry" ? 14 : mood === "worried" || mood === "shock" ? -10 : mood === "happy" ? -4 : 0;
  const eyeH = blink(T, "seth") * (mood === "shock" ? 1.4 : 1);
  const smile = mood === "happy" ? 1 : mood === "worried" || mood === "angry" ? -1 : 0;
  const arm = -point * 125;
  return (
    <svg width={420} height={560} viewBox="0 0 420 560" style={{ overflow: "visible" }}>
      <ellipse cx={210} cy={548} rx={150} ry={14} fill="#00000022" />
      {/* legs */}
      <path d="M150 420 L146 530 L186 530 L196 420 Z" fill="#f4efe6" stroke={ink} strokeWidth={5} strokeLinejoin="round" />
      <path d="M224 420 L234 530 L274 530 L270 420 Z" fill="#f4efe6" stroke={ink} strokeWidth={5} strokeLinejoin="round" />
      <path d="M132 528 h60 q8 0 8 10 v6 h-76 z" fill="#7a4a2a" stroke={ink} strokeWidth={5} />
      <path d="M228 528 h60 q8 0 8 10 v6 h-76 z" fill="#7a4a2a" stroke={ink} strokeWidth={5} />
      <g transform={`translate(0 ${bob})`}>
        {/* kurta + belly */}
        <path d="M112 250 Q100 330 118 440 L302 440 Q320 330 308 250 Q260 222 210 222 Q160 222 112 250 Z" fill="#f7f1e6" stroke={ink} strokeWidth={5} />
        {/* nehru jacket */}
        <path d="M122 252 Q112 330 128 432 L196 432 L200 246 Q160 236 122 252 Z" fill="#8a3b2a" stroke={ink} strokeWidth={5} strokeLinejoin="round" />
        <path d="M298 252 Q308 330 292 432 L224 432 L220 246 Q260 236 298 252 Z" fill="#8a3b2a" stroke={ink} strokeWidth={5} strokeLinejoin="round" />
        {[290, 330, 370].map((y) => (
          <circle key={y} cx={208} cy={y} r={5} fill="#d9b25a" stroke={ink} strokeWidth={2} />
        ))}
        {/* left arm (down) */}
        <path d="M120 262 Q92 330 102 400" fill="none" stroke={ink} strokeWidth={42} strokeLinecap="round" />
        <path d="M120 262 Q92 330 102 400" fill="none" stroke="#f7f1e6" strokeWidth={32} strokeLinecap="round" />
        <circle cx={103} cy={410} r={18} fill={skin} stroke={ink} strokeWidth={5} />
        {/* right arm: raises to point */}
        <g transform={`rotate(${arm} 300 262)`}>
          <path d="M300 262 Q328 330 318 400" fill="none" stroke={ink} strokeWidth={42} strokeLinecap="round" />
          <path d="M300 262 Q328 330 318 400" fill="none" stroke="#f7f1e6" strokeWidth={32} strokeLinecap="round" />
          <circle cx={317} cy={410} r={18} fill={skin} stroke={ink} strokeWidth={5} />
          {point > 0.5 ? <rect x={311} y={414} width={12} height={30} rx={6} fill={skin} stroke={ink} strokeWidth={4} /> : null}
        </g>
        {/* head */}
        <g transform={`rotate(${speaking ? Math.sin(T * 3) * 2 : -2} 210 150)`}>
          <rect x={186} y={196} width={48} height={34} rx={10} fill={sk2} stroke={ink} strokeWidth={5} />
          <ellipse cx={128} cy={140} rx={16} ry={22} fill={skin} stroke={ink} strokeWidth={5} />
          <ellipse cx={292} cy={140} rx={16} ry={22} fill={skin} stroke={ink} strokeWidth={5} />
          <path d="M132 120 Q130 40 210 38 Q290 40 288 120 Q292 200 210 214 Q128 200 132 120 Z" fill={skin} stroke={ink} strokeWidth={5} />
          {/* side hair */}
          <path d="M134 128 Q126 92 146 76 Q140 104 150 130 Z" fill="#d8d4cc" stroke={ink} strokeWidth={4} />
          <path d="M286 128 Q294 92 274 76 Q280 104 270 130 Z" fill="#d8d4cc" stroke={ink} strokeWidth={4} />
          <path d="M175 52 Q210 44 245 52" fill="none" stroke="#ffffff66" strokeWidth={6} strokeLinecap="round" />
          {/* brows */}
          <path d={`M160 ${104 + brow * 0.4} L196 ${104 - brow * 0.6}`} stroke="#bdb8ae" strokeWidth={10} strokeLinecap="round" />
          <path d={`M224 ${104 - brow * 0.6} L260 ${104 + brow * 0.4}`} stroke="#bdb8ae" strokeWidth={10} strokeLinecap="round" />
          {/* glasses + eyes */}
          <circle cx={178} cy={128} r={22} fill="#ffffff55" stroke={ink} strokeWidth={5} />
          <circle cx={242} cy={128} r={22} fill="#ffffff55" stroke={ink} strokeWidth={5} />
          <path d="M200 128 h20" stroke={ink} strokeWidth={5} />
          <ellipse cx={178} cy={130} rx={6} ry={8 * eyeH} fill={ink} />
          <ellipse cx={242} cy={130} rx={6} ry={8 * eyeH} fill={ink} />
          {/* nose */}
          <path d="M210 138 Q222 160 208 166" fill="none" stroke={sk2} strokeWidth={6} strokeLinecap="round" />
          {/* mouth (under the mustache) */}
          <ellipse cx={210} cy={184 + smile * -2} rx={14 + open * 4} ry={2 + open * 12} fill="#5b1f1f" stroke={ink} strokeWidth={3} />
          {smile && !open ? <path d={`M194 ${186} Q210 ${186 + smile * 10} 226 186`} fill="none" stroke={ink} strokeWidth={4} strokeLinecap="round" /> : null}
          {/* big mustache */}
          <path d={`M210 168 Q182 158 160 172 Q150 184 164 ${186 - open * 4} Q186 ${176 - open * 3} 210 176 Q234 ${176 - open * 3} 256 ${186 - open * 4} Q270 184 260 172 Q238 158 210 168 Z`} fill="#e9e6df" stroke={ink} strokeWidth={4} strokeLinejoin="round" />
        </g>
      </g>
    </svg>
  );
};

const Kabir: React.FC<CharProps> = ({ T, open, mood, speaking, point }) => {
  const skin = "#c98a5f";
  const sk2 = "#a86f48";
  const bob = Math.sin(T * 2.4 + 1) * 3 + (speaking ? Math.sin(T * 6.5) * 2 : 0);
  const smile = mood === "serious" ? 0 : 1;
  const eyeH = blink(T, "kabir");
  const brow = mood === "serious" ? 4 : mood === "surprised" ? -10 : -3;
  const arm = point * 120;
  return (
    <svg width={400} height={560} viewBox="0 0 400 560" style={{ overflow: "visible" }}>
      <ellipse cx={200} cy={548} rx={130} ry={14} fill="#00000022" />
      {/* legs */}
      <path d="M148 410 L144 528 L186 528 L198 410 Z" fill="#2c3e66" stroke={ink} strokeWidth={5} strokeLinejoin="round" />
      <path d="M202 410 L214 528 L256 528 L252 410 Z" fill="#2c3e66" stroke={ink} strokeWidth={5} strokeLinejoin="round" />
      <path d="M128 524 h62 q10 0 10 12 v6 h-80 q0 -18 8 -18 z" fill="#fff" stroke={ink} strokeWidth={5} />
      <path d="M210 524 h62 q10 0 10 12 v6 h-80 q0 -18 8 -18 z" fill="#fff" stroke={ink} strokeWidth={5} />
      <g transform={`translate(0 ${bob})`}>
        {/* hoodie */}
        <path d="M118 250 Q104 330 120 420 L280 420 Q296 330 282 250 Q244 226 200 226 Q156 226 118 250 Z" fill={orange} stroke={ink} strokeWidth={5} />
        <path d="M150 238 Q200 280 250 238" fill="none" stroke={ink} strokeWidth={5} />
        <path d="M184 262 v40 M216 262 v40" stroke="#fff" strokeWidth={4} strokeLinecap="round" />
        <path d="M150 380 h100" stroke="#e5651d" strokeWidth={6} />
        {/* BrandZen ring on chest */}
        <circle cx={200} cy={330} r={20} fill="none" stroke="#fff" strokeWidth={7} strokeDasharray="100 26" transform="rotate(-60 200 330)" />
        <circle cx={214} cy={312} r={4} fill="#fff" />
        {/* left arm (gesture) */}
        <g transform={`rotate(${arm} 124 262)`}>
          <path d="M124 262 Q96 330 104 396" fill="none" stroke={ink} strokeWidth={42} strokeLinecap="round" />
          <path d="M124 262 Q96 330 104 396" fill="none" stroke={orange} strokeWidth={32} strokeLinecap="round" />
          <circle cx={104} cy={406} r={18} fill={skin} stroke={ink} strokeWidth={5} />
          {point > 0.5 ? <rect x={98} y={410} width={12} height={30} rx={6} fill={skin} stroke={ink} strokeWidth={4} /> : null}
        </g>
        {/* right arm */}
        <path d="M276 262 Q304 330 296 396" fill="none" stroke={ink} strokeWidth={42} strokeLinecap="round" />
        <path d="M276 262 Q304 330 296 396" fill="none" stroke={orange} strokeWidth={32} strokeLinecap="round" />
        <circle cx={296} cy={406} r={18} fill={skin} stroke={ink} strokeWidth={5} />
        {/* head */}
        <g transform={`rotate(${speaking ? Math.sin(T * 3.2) * 2 : 2} 200 150)`}>
          <rect x={178} y={196} width={44} height={36} rx={10} fill={sk2} stroke={ink} strokeWidth={5} />
          <ellipse cx={128} cy={140} rx={14} ry={20} fill={skin} stroke={ink} strokeWidth={5} />
          <ellipse cx={272} cy={140} rx={14} ry={20} fill={skin} stroke={ink} strokeWidth={5} />
          <path d="M132 122 Q132 52 200 50 Q268 52 268 122 Q270 196 200 210 Q130 196 132 122 Z" fill={skin} stroke={ink} strokeWidth={5} />
          {/* beard */}
          <path d="M136 150 Q140 206 200 212 Q260 206 264 150 Q250 186 200 190 Q150 186 136 150 Z" fill="#2a211c" stroke={ink} strokeWidth={4} />
          {/* curly hair */}
          {[
            [140, 88, 24], [166, 62, 26], [200, 54, 28], [234, 62, 26], [260, 88, 24], [150, 74, 20], [250, 74, 20], [184, 50, 18], [218, 50, 18],
          ].map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} fill="#1e1713" stroke={ink} strokeWidth={4} />
          ))}
          {/* brows + eyes */}
          <path d={`M160 ${108 + brow * 0.3} Q174 ${102 + brow} 188 ${108}`} fill="none" stroke="#1e1713" strokeWidth={8} strokeLinecap="round" />
          <path d={`M212 108 Q226 ${102 + brow} 240 ${108 + brow * 0.3}`} fill="none" stroke="#1e1713" strokeWidth={8} strokeLinecap="round" />
          <ellipse cx={174} cy={128} rx={9} ry={11 * eyeH} fill="#fff" stroke={ink} strokeWidth={3} />
          <ellipse cx={226} cy={128} rx={9} ry={11 * eyeH} fill="#fff" stroke={ink} strokeWidth={3} />
          <ellipse cx={176} cy={130} rx={4.5} ry={6 * eyeH} fill={ink} />
          <ellipse cx={228} cy={130} rx={4.5} ry={6 * eyeH} fill={ink} />
          <path d="M200 136 Q210 152 198 158" fill="none" stroke={sk2} strokeWidth={6} strokeLinecap="round" />
          {/* mouth */}
          {open > 0.05 ? (
            <ellipse cx={200} cy={176} rx={13 + open * 3} ry={3 + open * 11} fill="#5b1f1f" stroke={ink} strokeWidth={3} />
          ) : (
            <path d={`M182 174 Q200 ${174 + smile * 12} 218 174`} fill="none" stroke={ink} strokeWidth={5} strokeLinecap="round" />
          )}
        </g>
      </g>
    </svg>
  );
};

// ---------- boards ----------
const Card: React.FC<{ title?: string; right?: string; children: React.ReactNode; k: number }> = ({ title, right, children, k }) => (
  <div style={{ width: 940, minHeight: 470, maxHeight: 520, overflow: "hidden", backgroundColor: paper, borderRadius: 40, border: `3px solid ${line}`, boxShadow: "0 30px 80px #0000001f", padding: "28px 40px", transform: `scale(${0.96 + 0.04 * k})`, opacity: k, display: "flex", flexDirection: "column" }}>
    {title ? (
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 22 }}>
        <div style={{ fontFamily: head, fontWeight: 900, fontSize: 46, color: ink }}>{title}</div>
        {right ? <div style={{ fontFamily: body, fontWeight: 700, fontSize: 28, color: mute }}>{right}</div> : null}
      </div>
    ) : null}
    {children}
  </div>
);

// Learning bar that fills and gets reset by edits.
const Learning: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => {
  const resets = L(s, "resets");
  const last = [...resets].reverse().find((r) => t >= r.at);
  const since = last ? t - last.at : t;
  const fill = Math.min(1, (since * (Number(s?.speed) || 0.32)) % 1.0001);
  const shake = last && t - last.at < 0.3 ? Math.sin(t * 90) * 8 * (1 - (t - last.at) / 0.3) : 0;
  return (
    <Card title={S(s, "title")} right={S(s, "right")} k={1}>
      <div style={{ fontFamily: body, fontWeight: 800, fontSize: 30, color: mute, letterSpacing: 3 }}>LEARNING</div>
      <div style={{ marginTop: 14, height: 70, borderRadius: 40, backgroundColor: "#efe8dc", overflow: "hidden", transform: `translateX(${shake}px)`, border: `3px solid ${line}` }}>
        <div style={{ width: `${fill * 100}%`, height: "100%", borderRadius: 40, background: `linear-gradient(90deg, ${orange}, #ffb37a)` }} />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, marginTop: 34 }}>
        {resets.map((r, i) => {
          const k = pop(t, r.at);
          return k > 0 ? (
            <div key={i} style={{ transform: `scale(${k})`, display: "flex", alignItems: "center", gap: 12, padding: "14px 22px", borderRadius: 22, backgroundColor: "#fde8e8", border: `3px solid ${red}`, fontFamily: body, fontWeight: 800, fontSize: 32, color: red }}>
              <span>✕</span>
              {String(r.label)}
            </div>
          ) : null;
        })}
      </div>
      {S(s, "note") ? <div style={{ marginTop: "auto", fontFamily: body, fontWeight: 700, fontSize: 32, color: mute }}>{S(s, "note")}</div> : null}
    </Card>
  );
};

// Counter towards a goal with seven day dots.
const Counter: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => {
  const to = Number(s?.to) || 50;
  const resetAt = L(s, "resets").map((r) => r.at);
  const lastReset = [...resetAt].reverse().find((a) => t >= a);
  const base = lastReset ?? 0.3;
  const dur = Number(s?.dur) || 2.2;
  const v = Math.round(to * interpolate(t - base, [0, dur], [0, Number(s?.reach) || 1], { ...clamp, easing: Easing.out(Easing.cubic) }));
  const reached = v >= to;
  return (
    <Card title={S(s, "title")} right={S(s, "right")} k={1}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 18, marginTop: 10 }}>
        <div style={{ fontFamily: head, fontWeight: 900, fontSize: 160, lineHeight: 1, color: reached ? green : ink }}>{v}</div>
        <div style={{ fontFamily: head, fontWeight: 900, fontSize: 64, color: mute, paddingBottom: 18 }}>/ {to}</div>
      </div>
      <div style={{ textAlign: "center", fontFamily: body, fontWeight: 700, fontSize: 32, color: mute }}>{S(s, "unit")}</div>
      <div style={{ display: "flex", justifyContent: "center", gap: 16, marginTop: 20 }}>
        {Array.from({ length: 7 }, (_, i) => {
          const on = t - base > (i / 7) * dur;
          return (
            <div key={i} style={{ width: 82, height: 74, borderRadius: 20, display: "grid", placeItems: "center", backgroundColor: on ? "#e4f4ea" : "#f3eee5", border: `3px solid ${on ? green : line}`, fontFamily: body, fontWeight: 800, fontSize: 26, color: on ? green : mute }}>
              D{i + 1}
            </div>
          );
        })}
      </div>
      {S(s, "note") ? <div style={{ marginTop: 18, textAlign: "center", fontFamily: body, fontWeight: 800, fontSize: 30, color: ink }}>{S(s, "note")}</div> : null}
    </Card>
  );
};

// Week plan: days light up, padlocks on the hands-off days, one change at the end.
const Week: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => {
  const days = (s?.days as string[]) ?? [];
  return (
    <Card title={S(s, "title")} right={S(s, "right")} k={1}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 18 }}>
        {days.map((d, i) => {
          const k = pop(t, 0.25 + i * 0.22);
          const change = i === days.length - 1;
          return (
            <div key={i} style={{ transform: `scale(${k})`, height: 128, borderRadius: 26, display: "grid", placeItems: "center", alignContent: "center", gap: 6, backgroundColor: change ? "#fff1e6" : "#f4f6f3", border: `3px solid ${change ? orange : line}` }}>
              <div style={{ fontFamily: body, fontWeight: 800, fontSize: 26, color: mute }}>{d}</div>
              <div style={{ fontSize: 46 }}>{change ? "✎" : "🔒"}</div>
            </div>
          );
        })}
      </div>
      {S(s, "note") ? <div style={{ marginTop: 28, fontFamily: body, fontWeight: 800, fontSize: 34, color: ink, opacity: ease(t, 0.25 + days.length * 0.22) }}>{S(s, "note")}</div> : null}
    </Card>
  );
};

// Ad dashboard card with numbers.
const Stats: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Card title={S(s, "title")} right={S(s, "right")} k={1}>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 22 }}>
      {L(s, "items").map((it, i) => {
        const k = pop(t, it.at);
        const tone = it.tone === "bad" ? red : it.tone === "good" ? green : ink;
        return (
          <div key={i} style={{ transform: `scale(${k})`, borderRadius: 28, backgroundColor: "#f6f1e8", padding: "28px 24px", textAlign: "center" }}>
            <div style={{ fontFamily: body, fontWeight: 700, fontSize: 30, color: mute }}>{String(it.label)}</div>
            <div style={{ marginTop: 8, fontFamily: head, fontWeight: 900, fontSize: 92, color: tone }}>{String(it.value)}</div>
          </div>
        );
      })}
    </div>
    {S(s, "note") ? <div style={{ marginTop: 28, textAlign: "center", fontFamily: body, fontWeight: 800, fontSize: 32, color: mute }}>{S(s, "note")}</div> : null}
  </Card>
);

// Big statement card.
const Big: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Card k={1}>
    <div style={{ flex: 1, display: "grid", placeItems: "center", textAlign: "center", gap: 18 }}>
      <div style={{ transform: `scale(${pop(t, 0.15)})`, fontFamily: head, fontWeight: 900, fontSize: Number(s?.size) || 120, lineHeight: 1, color: S(s, "tone") === "bad" ? red : S(s, "tone") === "good" ? green : orange }}>{S(s, "big")}</div>
      <div style={{ opacity: ease(t, 0.4), fontFamily: head, fontWeight: 800, fontSize: 46, color: ink, padding: "0 30px" }}>{S(s, "text")}</div>
    </div>
  </Card>
);

// Phone search + map with pins; "ghost" pin for the missing shop, which can appear later.
const MapSearch: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => {
  const q = S(s, "query");
  const typed = q.slice(0, Math.max(0, Math.floor((t - 0.2) * 24)));
  const pins = L(s, "pins");
  const mine = (s?.mine as { label: string; at: number; found?: boolean }) ?? null;
  return (
    <Card k={1}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "20px 28px", borderRadius: 50, backgroundColor: "#f2ede4", border: `3px solid ${line}`, fontFamily: body, fontWeight: 700, fontSize: 36, color: ink }}>
        <span style={{ color: mute }}>⌕</span>
        {typed}
        <span style={{ opacity: Math.floor(t * 3) % 2 ? 1 : 0, color: orange }}>|</span>
      </div>
      <div style={{ position: "relative", marginTop: 24, height: 330, borderRadius: 30, overflow: "hidden", backgroundColor: "#e8efe4", border: `3px solid ${line}` }}>
        {/* roads */}
        <div style={{ position: "absolute", left: 0, right: 0, top: 150, height: 34, backgroundColor: "#fff" }} />
        <div style={{ position: "absolute", top: 0, bottom: 0, left: 380, width: 34, backgroundColor: "#fff" }} />
        <div style={{ position: "absolute", top: 0, bottom: 0, left: 640, width: 24, backgroundColor: "#fff", transform: "rotate(18deg)" }} />
        <div style={{ position: "absolute", left: 40, top: 250, width: 200, height: 90, borderRadius: 20, backgroundColor: "#cfe3c5" }} />
        {pins.map((p, i) => {
          const k = pop(t, p.at);
          return (
            <div key={i} style={{ position: "absolute", left: Number(p.x), top: Number(p.y), transform: `translate(-50%, -100%) scale(${k})`, transformOrigin: "50% 100%", display: "grid", justifyItems: "center" }}>
              <div style={{ padding: "6px 14px", borderRadius: 14, backgroundColor: "#fff", fontFamily: body, fontWeight: 800, fontSize: 22, color: ink, boxShadow: "0 4px 12px #0002", whiteSpace: "nowrap" }}>{String(p.label)}</div>
              <div style={{ width: 34, height: 34, borderRadius: "50% 50% 50% 0", transform: "rotate(-45deg)", backgroundColor: red, border: "4px solid #fff", marginTop: 6 }} />
            </div>
          );
        })}
        {mine ? (
          <div style={{ position: "absolute", left: 520, top: 300, transform: `translate(-50%, -100%) scale(${pop(t, mine.at)})`, transformOrigin: "50% 100%", display: "grid", justifyItems: "center", opacity: mine.found ? 1 : 0.55 + 0.3 * Math.sin(t * 6) }}>
            <div style={{ padding: "8px 16px", borderRadius: 14, backgroundColor: mine.found ? orange : "#fff", border: mine.found ? "none" : `3px dashed ${mute}`, fontFamily: body, fontWeight: 900, fontSize: 26, color: mine.found ? "#fff" : mute, whiteSpace: "nowrap" }}>{mine.label}</div>
            <div style={{ width: 40, height: 40, borderRadius: "50% 50% 50% 0", transform: "rotate(-45deg)", backgroundColor: mine.found ? orange : "transparent", border: `4px ${mine.found ? "solid #fff" : `dashed ${mute}`}`, marginTop: 6 }} />
          </div>
        ) : null}
      </div>
      {S(s, "note") ? <div style={{ marginTop: 20, fontFamily: body, fontWeight: 800, fontSize: 32, color: ink }}>{S(s, "note")}</div> : null}
    </Card>
  );
};

// Business profile card whose fields tick on one by one.
const Profile: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Card title={S(s, "title")} right={S(s, "right")} k={1}>
    <div style={{ display: "grid", gap: 16 }}>
      {L(s, "fields").map((f, i) => {
        const on = t >= f.at;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 20, padding: "18px 24px", borderRadius: 24, backgroundColor: on ? "#eef8f1" : "#f6f1e8", border: `3px solid ${on ? green : line}` }}>
            <div style={{ width: 46, height: 46, borderRadius: 46, display: "grid", placeItems: "center", backgroundColor: on ? green : "#e2dacd", color: "#fff", fontWeight: 900, fontSize: 28, transform: `scale(${on ? pop(t, f.at) : 1})` }}>{on ? "✓" : ""}</div>
            <div style={{ fontFamily: body, fontWeight: 800, fontSize: 32, color: mute, width: 190 }}>{String(f.label)}</div>
            <div style={{ fontFamily: body, fontWeight: 800, fontSize: 34, color: ink, opacity: on ? 1 : 0.25 }}>{String(f.value)}</div>
          </div>
        );
      })}
    </div>
  </Card>
);

// Reviews with replies popping in.
const Reviews: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Card title={S(s, "title")} right={S(s, "right")} k={1}>
    <div style={{ display: "grid", gap: 12 }}>
      {L(s, "items").map((r, i) => (
        <div key={i} style={{ opacity: ease(t, r.at - 0.4 > 0 ? 0.15 + i * 0.25 : 0.15), transform: `translateY(${(1 - ease(t, 0.15 + i * 0.25)) * 20}px)` }}>
          <div style={{ padding: "12px 22px", borderRadius: 22, backgroundColor: "#f6f1e8" }}>
            <div style={{ fontSize: 26, color: "#f2a900", letterSpacing: 4 }}>{"★".repeat(Number(r.stars) || 5) + "☆".repeat(5 - (Number(r.stars) || 5))}</div>
            <div style={{ fontFamily: body, fontWeight: 700, fontSize: 30, color: ink, marginTop: 2 }}>{String(r.text)}</div>
          </div>
          <div style={{ marginLeft: 60, marginTop: 8, transform: `scale(${pop(t, r.at)})`, transformOrigin: "0 0", padding: "10px 20px", borderRadius: "8px 22px 22px 22px", backgroundColor: "#fff1e6", border: `3px solid ${orange}`, fontFamily: body, fontWeight: 800, fontSize: 28, color: "#a8460f" }}>
            Reply: {String(r.reply)}
          </div>
        </div>
      ))}
    </div>
  </Card>
);

const boards: Record<string, React.FC<{ s?: Scene; t: number }>> = { learning: Learning, counter: Counter, week: Week, stats: Stats, big: Big, map: MapSearch, profile: Profile, reviews: Reviews };

// ---------- subtitle ----------
const chunks = (words: Word[]) => {
  const res: Word[][] = [[]];
  for (const w of words) {
    const cur = res[res.length - 1];
    cur.push(w);
    if (cur.length >= 5 || /[,.?!:]$/.test(w.t)) res.push([]);
  }
  return res.filter((c) => c.length);
};
const Subtitle: React.FC<{ b: Beat; t: number }> = ({ b, t }) => {
  const groups = chunks(b.words);
  const g = [...groups].reverse().find((c) => t >= c[0].at - 0.05) ?? groups[0];
  if (!g) return null;
  const cur = [...g].reverse().find((w) => t >= w.at - 0.05);
  const c = SPK[b.who ?? "kabir"].color;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "6px 18px", padding: "0 110px" }}>
      {g.map((w, i) => {
        const on = t >= w.at - 0.05;
        const hi = w === cur;
        return (
          <span key={i} style={{ display: "inline-block", opacity: on ? 1 : 0.25, padding: "0 10px", borderRadius: 14, backgroundColor: hi ? c : "transparent", color: hi ? "#fff" : w.em ? c : ink, fontFamily: head, fontWeight: 900, fontSize: 66, lineHeight: 1.15, letterSpacing: "-0.01em" }}>
            {w.t.replace(/\*/g, "")}
          </span>
        );
      })}
    </div>
  );
};

// ---------- the reel ----------
const Logo: React.FC<{ p: Props; size: number; color: string }> = ({ p, size, color }) => {
  const url = `url(${staticFile(`brands/${p.brand.slug}/${p.brand.logo}`)})`;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.28 }}>
      <div style={{ width: size, height: size, backgroundColor: color, maskImage: url, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }} />
      <div style={{ fontFamily: head, fontWeight: 900, fontSize: size * 0.72, letterSpacing: "-0.03em", color }}>
        Brand<span style={{ color: "#E8601A" }}>Zen</span>
      </div>
    </div>
  );
};

const Reel: React.FC<Props> = (p) => {
  const T = useCurrentFrame() / FPS;
  const bi = Math.max(0, p.beats.findIndex((b) => T < b.start + b.seconds));
  const b = p.beats[bi] ?? p.beats[p.beats.length - 1];
  const t = T - b.start;
  // The board stays until a beat brings a new one.
  const sb = [...p.beats.slice(0, bi + 1)].reverse().find((x) => x.scene);
  const Board = sb?.scene ? boards[sb.scene.type] : undefined;
  const st = sb ? T - sb.sceneStart : 0;
  const boardIn = sb ? ease(T - sb.sceneStart, 0, 0.35) : 0;
  const line = b.kind === "line";
  const sethMood = (b.who === "seth" ? b.mood : undefined) ?? (b.who === "kabir" ? "listen" : "calm");
  const kabirMood = (b.who === "kabir" ? b.mood : undefined) ?? "calm";
  const point = (who: string) => (b.who === who && (b.mood === "point" || b.mood === "angry") ? ease(t, 0.1, 0.3) * (1 - ease(t, b.seconds - 0.3, 0.25)) : 0);
  return (
    <AbsoluteFill style={{ backgroundColor: cream, overflow: "hidden" }}>
      {/* room */}
      <AbsoluteFill style={{ background: "linear-gradient(#f3ead9, #efe3cf 70%)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 1380, bottom: 0, background: "linear-gradient(#d9c7a8, #cdb894)" }} />
      <div style={{ position: "absolute", left: 0, right: 0, top: 1372, height: 14, backgroundColor: "#b99f78" }} />
      {line ? (
        <>
      <div style={{ position: "absolute", left: 440, top: 1250, width: 150, height: 110, borderRadius: 14, backgroundColor: "#8a5a3a", border: `5px solid ${ink}` }} />
      <div style={{ position: "absolute", left: 452, top: 1220, display: "flex", gap: 8 }}>
        {["#e8601a", "#2f9e5b", "#d9b25a"].map((c, i) => (
          <div key={i} style={{ width: 36, height: 50 - i * 6, borderRadius: 8, backgroundColor: c, border: `4px solid ${ink}`, alignSelf: "flex-end" }} />
        ))}
      </div>
              </>
      ) : null}
      {/* top: series tag + logo */}
      <div style={{ position: "absolute", top: 222, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 22 }}>
        <div style={{ padding: "10px 24px", borderRadius: 30, backgroundColor: ink, color: "#ffd6b8", fontFamily: body, fontWeight: 800, fontSize: 26, letterSpacing: 2 }}>{p.series}</div>
        <Logo p={p} size={40} color={ink} />
      </div>
      {line ? (
        <>
          <div style={{ position: "absolute", top: 292, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
            <div style={{ padding: "6px 18px", borderRadius: 12, backgroundColor: SPK[b.who ?? "kabir"].color, color: "#fff", fontFamily: body, fontWeight: 900, fontSize: 24, letterSpacing: 2 }}>{SPK[b.who ?? "kabir"].name}</div>
          </div>
          <div style={{ position: "absolute", top: 340, left: 0, right: 0, minHeight: 170, display: "flex", alignItems: "flex-start", justifyContent: "center" }}>
            <Subtitle b={b} t={t} />
          </div>
        </>
      ) : null}
      {Board && line ? (
        <div style={{ position: "absolute", top: 520, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: boardIn, transform: `translateY(${(1 - boardIn) * 40}px)` }}>
          <Board s={sb!.scene} t={st} />
        </div>
      ) : null}
      {line ? (
        <>
          <div style={{ position: "absolute", left: 70, top: 1075, transform: `scale(${b.who === "seth" ? 1.02 : 0.98})`, transformOrigin: "50% 100%" }}>
            <Seth T={T} open={talking(b, "seth", t)} mood={sethMood} speaking={b.who === "seth"} point={point("seth")} />
          </div>
          <div style={{ position: "absolute", left: 560, top: 1075, transform: `scale(${b.who === "kabir" ? 1.02 : 0.98})`, transformOrigin: "50% 100%" }}>
            <Kabir T={T} open={talking(b, "kabir", t)} mood={kabirMood} speaking={b.who === "kabir"} point={point("kabir")} />
          </div>
        </>
      ) : null}
      {b.kind === "cta" ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 30, padding: "0 150px", textAlign: "center" }}>
          <div style={{ opacity: ease(t, 0), fontFamily: head, fontWeight: 900, fontSize: 60, color: ink, lineHeight: 1.1 }}>{b.note}</div>
          <div style={{ opacity: ease(t, 0.3), fontFamily: body, fontWeight: 800, fontSize: 40, color: mute, letterSpacing: 2 }}>COMMENT KARO</div>
          <div style={{ transform: `scale(${pop(t, 0.5)})`, padding: "18px 48px", borderRadius: 30, backgroundColor: "#E8601A", color: "#fff", fontFamily: head, fontWeight: 900, fontSize: Math.min(170, 700 / (b.word ?? "GROW").length) }}>{b.word}</div>
        </AbsoluteFill>
      ) : null}
      {b.kind === "end" ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 36 }}>
          <div style={{ opacity: ease(t, 0.05, 0.45) }}>
            <Logo p={p} size={130} color={ink} />
          </div>
          <div style={{ opacity: ease(t, 0.35, 0.45), fontFamily: head, fontWeight: 900, fontSize: 50, color: ink }}>{p.series.split("·")[0].trim()}</div>
          <div style={{ opacity: ease(t, 0.6, 0.45), fontFamily: body, fontWeight: 800, fontSize: 56, color: "#E8601A" }}>{p.brand.handle}</div>
        </AbsoluteFill>
      ) : null}
      <div style={{ position: "absolute", top: 0, left: 0, height: 10, width: `${(100 * T) / p.total}%`, backgroundColor: "#E8601A" }} />
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
    </AbsoluteFill>
  );
};

const meta: CalculateMetadataFunction<Props> = ({ props }) => ({ durationInFrames: Math.max(30, Math.round(props.total * FPS)) });
const placeholder: Props = { brand: { slug: "brandzen", handle: "@brandzen4u", logo: "logo.png" }, series: "SETH JI KI DUKAAN · #01", beats: [{ kind: "end", words: [], seconds: 2, start: 0, sceneStart: 0 }], audio: "", total: 2 };

export const Duo = () => <Composition id="Duo" component={Reel} durationInFrames={60} fps={FPS} width={1080} height={1920} calculateMetadata={meta} defaultProps={placeholder} />;
