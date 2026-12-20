// "Chat story" reel: a POV story played out inside one phone chat, with karaoke captions.
// Built by scripts/make-chatstory.mjs; see docs/reel-formats.md.
import React from "react";
import { AbsoluteFill, CalculateMetadataFunction, Composition, Easing, cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Audio } from "@remotion/media";

const fontWait = delayRender("Loading chat story fonts");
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
const mute = "#9C97A8";
const card = "#1b1824";
const read = "#4fc3f7";

type Word = { t: string; at: number; em: boolean };
type Card = { title: string; sub?: string; button?: string };
type Ev = { type: string; at: number; from?: "me" | "them"; text?: string; time?: string; card?: Card; auto?: boolean; to?: string; tone?: "good" | "bad"; title?: string; index?: number; label?: string; align?: string };
type Beat = { kind: "hook" | "phone" | "cta" | "end"; word?: string; note?: string; words: Word[]; seconds: number; start: number; events: Ev[] };
type Contact = { name: string; sub?: string; color?: string };
type Props = {
  brand: { slug: string; name?: string; handle: string; logo: string; endLine?: string };
  beats: Beat[];
  contacts: Record<string, Contact>;
  start: string;
  clock: string;
  audio: string;
  tint: string;
  total: number;
};
type Msg = Ev & { readAt?: number };

// ---------- state of the phone at time T ----------
const stateAt = (p: Props, T: number) => {
  const lists: Record<string, Msg[]> = Object.fromEntries(Object.keys(p.contacts).map((k) => [k, []]));
  const typing: Record<string, number | null> = {};
  const align: Record<string, string> = {};
  let chat = p.start;
  let prev = p.start;
  let switchAt = -9;
  let clock = p.clock;
  let tip: Ev | null = null;
  let stamp: Ev | null = null;
  let jump: Ev | null = null;
  let compose: Ev | null = null;
  let pulse: Ev | null = null;
  const punches: number[] = [];
  for (const b of p.beats)
    for (const e of b.events) {
      if (e.at > T) continue;
      if (e.type === "msg") {
        lists[chat].push({ ...e, time: e.time ?? clock });
        if (e.time) clock = e.time;
        if (e.from === "them") typing[chat] = null;
        if (e.from === "me") compose = null;
        punches.push(e.at);
      } else if (e.type === "typing") typing[chat] = e.at;
      else if (e.type === "view") align[chat] = e.align ?? "bottom";
      else if (e.type === "read") {
        for (const m of lists[chat]) if (m.from === "me" && m.readAt === undefined) m.readAt = e.at;
      } else if (e.type === "switch" && e.to) [prev, chat, switchAt] = [chat, e.to, e.at];
      else if (e.type === "jump") [jump, clock] = [e, e.to ?? clock];
      else if (e.type === "stamp") [stamp] = [e];
      else if (e.type === "tip") [tip] = [e];
      else if (e.type === "compose") [compose] = [e];
      else if (e.type === "pulse") [pulse] = [e];
    }
  return { lists, typing, align, chat, prev, switchAt, clock, tip, stamp, jump, compose, pulse, punches };
};
type State = ReturnType<typeof stateAt>;

// ---------- pieces ----------
const Logo: React.FC<{ p: Props; size: number; color: string; tint: string }> = ({ p, size, color, tint }) => {
  const url = `url(${staticFile(`brands/${p.brand.slug}/${p.brand.logo}`)})`;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.28 }}>
      <div style={{ width: size, height: size, backgroundColor: color, maskImage: url, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }} />
      {p.brand.name ? (
        <div style={{ fontFamily: head, fontWeight: 900, fontSize: size * 0.72, letterSpacing: "-0.03em", color }}>
          {p.brand.name.replace(/Zen$/, "")}
          <span style={{ color: tint }}>{p.brand.name.endsWith("Zen") ? "Zen" : ""}</span>
        </div>
      ) : null}
    </div>
  );
};

const Ticks: React.FC<{ blue: boolean }> = ({ blue }) => (
  <svg width={34} height={20} viewBox="0 0 34 20" fill="none" stroke={blue ? read : "#ffffff99"} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
    <path d="M2 10.5 7.5 16 18 4M14 14.5l1.6 1.5L26 4" />
  </svg>
);

const Enter: React.FC<{ T: number; at: number; right: boolean; children: React.ReactNode }> = ({ T, at, right, children }) => {
  const k = interpolate(T - at, [0, 0.28], [0, 1], { ...clamp, easing: out });
  return (
    <div style={{ maxHeight: 40 + 560 * k, overflow: "visible", display: "flex", justifyContent: right ? "flex-end" : "flex-start" }}>
      <div style={{ opacity: k, transform: `translateY(${(1 - k) * 40}px) scale(${0.85 + 0.15 * k})`, transformOrigin: right ? "bottom right" : "bottom left", maxWidth: "80%" }}>{children}</div>
    </div>
  );
};

const Bubble: React.FC<{ m: Msg; T: number; tint: string; glow: number }> = ({ m, T, tint, glow }) => {
  const me = m.from === "me";
  const ring = glow > 0 ? `0 0 0 ${6 * glow}px ${tint}, 0 0 ${60 * glow}px ${tint}aa` : "0 6px 18px #0005";
  return (
    <div style={{ backgroundColor: me ? tint : card, color: me ? ink : cream, borderRadius: 30, borderBottomRightRadius: me ? 8 : 30, borderBottomLeftRadius: me ? 30 : 8, padding: m.card ? 14 : "18px 26px 14px", boxShadow: ring }}>
      {m.auto ? <div style={{ fontFamily: body, fontWeight: 800, fontSize: 22, letterSpacing: 1.5, color: tint, marginBottom: 6, textTransform: "uppercase" }}>Auto-reply</div> : null}
      {m.card ? (
        <div style={{ width: 470 }}>
          <div style={{ height: 150, borderRadius: 20, background: `linear-gradient(135deg, ${tint}, #ffb37a)`, display: "grid", placeItems: "center" }}>
            <svg width={84} height={84} viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4M9 15l2 2 4-4" />
            </svg>
          </div>
          <div style={{ padding: "16px 10px 4px", fontFamily: head, fontWeight: 800, fontSize: 36, lineHeight: 1.15 }}>{m.card.title}</div>
          {m.card.sub ? <div style={{ padding: "0 10px", fontFamily: body, fontWeight: 600, fontSize: 28, color: mute }}>{m.card.sub}</div> : null}
          <div style={{ margin: "16px 6px 6px", padding: "16px 0", borderRadius: 18, backgroundColor: `${tint}26`, color: tint, textAlign: "center", fontFamily: head, fontWeight: 800, fontSize: 30 }}>{m.card.button ?? "Book now"}</div>
        </div>
      ) : (
        <div style={{ fontFamily: body, fontWeight: 700, fontSize: 36, lineHeight: 1.3 }}>{m.text}</div>
      )}
      <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 8, marginTop: 4, fontFamily: body, fontWeight: 600, fontSize: 22, color: me ? `${ink}99` : mute }}>
        {m.time}
        {me ? <Ticks blue={m.readAt !== undefined && T >= m.readAt} /> : null}
      </div>
    </div>
  );
};

const Dots: React.FC<{ T: number }> = ({ T }) => (
  <div style={{ display: "flex", gap: 10, backgroundColor: card, borderRadius: 30, borderBottomLeftRadius: 8, padding: "26px 30px", width: "fit-content" }}>
    {[0, 1, 2].map((i) => (
      <div key={i} style={{ width: 16, height: 16, borderRadius: 16, backgroundColor: mute, transform: `translateY(${-8 * Math.max(0, Math.sin((T * 7 - i * 0.9) % (2 * Math.PI)))}px)` }} />
    ))}
  </div>
);

const ChatPanel: React.FC<{ p: Props; s: State; id: string; T: number }> = ({ p, s, id, T }) => {
  const c = p.contacts[id];
  const list = s.lists[id];
  const typing = s.typing[id] !== null && s.typing[id] !== undefined && T >= (s.typing[id] as number);
  const pulseIdx = s.pulse && s.chat === id && T - s.pulse.at < 1.8 ? s.pulse.index : -1;
  const glow = s.pulse ? Math.sin(Math.min(1, (T - s.pulse.at) / 1.8) * Math.PI) : 0;
  const composeText = s.compose && s.chat === id ? (s.compose.text ?? "").slice(0, Math.max(0, Math.floor((T - s.compose.at) * 14))) : "";
  return (
    <AbsoluteFill style={{ backgroundColor: "#100e17", display: "flex", flexDirection: "column" }}>
      {/* header */}
      <div style={{ display: "flex", alignItems: "center", gap: 22, padding: "18px 26px", backgroundColor: "#16131f", borderBottom: "1px solid #2c2736" }}>
        <svg width={30} height={30} viewBox="0 0 24 24" fill="none" stroke={cream} strokeWidth={2.4} strokeLinecap="round">
          <path d="M15 5l-7 7 7 7" />
        </svg>
        <div style={{ width: 84, height: 84, borderRadius: 84, backgroundColor: c.color ?? "#5b4b8a", display: "grid", placeItems: "center", fontFamily: head, fontWeight: 900, fontSize: 40, color: cream }}>{c.name.slice(0, 1)}</div>
        <div>
          <div style={{ fontFamily: head, fontWeight: 800, fontSize: 38, color: cream }}>{c.name}</div>
          <div style={{ fontFamily: body, fontWeight: 600, fontSize: 26, color: typing ? p.tint : mute }}>{typing ? "typing..." : c.sub ?? ""}</div>
        </div>
      </div>
      {/* messages, newest at the bottom */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: s.align[id] === "top" ? "flex-start" : "flex-end", gap: 18, padding: "20px 26px", overflow: "hidden", backgroundImage: "radial-gradient(#ffffff08 2px, transparent 2px)", backgroundSize: "34px 34px" }}>
        {list.map((m, i) => (
          <Enter key={i} T={T} at={m.at} right={m.from === "me"}>
            <Bubble m={m} T={T} tint={p.tint} glow={i === pulseIdx ? glow : 0} />
          </Enter>
        ))}
        {typing ? <Dots T={T} /> : null}
      </div>
      {/* input bar */}
      <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "16px 22px 26px" }}>
        <div style={{ flex: 1, borderRadius: 50, backgroundColor: "#1f1b29", padding: "22px 30px", fontFamily: body, fontWeight: 700, fontSize: 32, color: composeText ? cream : "#6b6577" }}>
          {composeText || "Message"}
          {composeText ? <span style={{ opacity: Math.floor(T * 3) % 2 ? 1 : 0, color: p.tint }}>|</span> : null}
        </div>
        <div style={{ width: 84, height: 84, borderRadius: 84, backgroundColor: p.tint, display: "grid", placeItems: "center" }}>
          <svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke={ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 3 3 10l7 3 3 7ZM10 13l5-5" />
          </svg>
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Phone: React.FC<{ p: Props; s: State; T: number }> = ({ p, s, T }) => {
  const k = interpolate(T - s.switchAt, [0, 0.4], [0, 1], { ...clamp, easing: out });
  return (
    <div style={{ position: "absolute", left: 150, top: 300, width: 780, height: 1000, borderRadius: 70, border: "14px solid #24202e", backgroundColor: "#100e17", overflow: "hidden", boxShadow: `0 50px 120px #000c, 0 0 0 2px #3a3446, 0 0 160px ${p.tint}22` }}>
      {/* status bar */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 56, zIndex: 3, display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 36px", backgroundColor: "#16131f", fontFamily: head, fontWeight: 800, fontSize: 26, color: cream }}>
        <span>{s.clock}</span>
        <span style={{ display: "flex", gap: 6, alignItems: "flex-end" }}>
          {[10, 15, 20, 25].map((h) => (
            <span key={h} style={{ width: 7, height: h, backgroundColor: cream, borderRadius: 2 }} />
          ))}
          <span style={{ marginLeft: 12, width: 44, height: 22, border: `3px solid ${cream}`, borderRadius: 6, padding: 2 }}>
            <span style={{ display: "block", width: "70%", height: "100%", backgroundColor: cream, borderRadius: 2 }} />
          </span>
        </span>
      </div>
      <div style={{ position: "absolute", top: 56, left: 0, right: 0, bottom: 0 }}>
        {k < 1 && s.prev !== s.chat ? (
          <AbsoluteFill style={{ transform: `translateX(${-30 * k}%)`, filter: `brightness(${1 - 0.5 * k})` }}>
            <ChatPanel p={p} s={s} id={s.prev} T={T} />
          </AbsoluteFill>
        ) : null}
        <AbsoluteFill style={{ transform: `translateX(${s.prev !== s.chat ? 100 * (1 - k) : 0}%)`, boxShadow: "-30px 0 60px #0008" }}>
          <ChatPanel p={p} s={s} id={s.chat} T={T} />
        </AbsoluteFill>
      </div>
    </div>
  );
};

const Tip: React.FC<{ e: Ev; T: number; tint: string }> = ({ e, T, tint }) => {
  const k = interpolate(T - e.at, [0, 0.35], [0, 1], { ...clamp, easing: out });
  return (
    <div style={{ position: "absolute", top: 196, left: 0, right: 0, display: "flex", justifyContent: "center", zIndex: 5 }}>
      <div style={{ opacity: k, transform: `translateY(${(1 - k) * -40}px) scale(${0.8 + 0.2 * k})`, display: "flex", alignItems: "center", gap: 20, padding: "16px 40px 16px 16px", borderRadius: 80, backgroundColor: cream, boxShadow: "0 20px 60px #000a" }}>
        <div style={{ width: 70, height: 70, borderRadius: 70, backgroundColor: tint, display: "grid", placeItems: "center", fontFamily: head, fontWeight: 900, fontSize: 40, color: ink }}>{e.label ?? ""}</div>
        <div style={{ fontFamily: head, fontWeight: 900, fontSize: 46, color: ink, letterSpacing: "-0.01em" }}>{e.title}</div>
      </div>
    </div>
  );
};

const Stamp: React.FC<{ e: Ev; T: number }> = ({ e, T }) => {
  const d = T - e.at;
  if (d > 2.6) return null;
  const k = interpolate(d, [0, 0.18], [0, 1], { ...clamp, easing: Easing.out(Easing.back(2)) });
  const fade = interpolate(d, [2.2, 2.6], [1, 0], clamp);
  const col = e.tone === "good" ? "#2ecc71" : "#ff4d4d";
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", zIndex: 6, opacity: fade }}>
      <div style={{ transform: `rotate(-9deg) scale(${2.2 - 1.2 * k})`, opacity: Math.min(1, k * 2), padding: "18px 44px", border: `10px solid ${col}`, borderRadius: 26, backgroundColor: `${ink}d9`, fontFamily: head, fontWeight: 900, fontSize: 92, whiteSpace: "nowrap", letterSpacing: "0.02em", color: col, textShadow: `0 0 40px ${col}88` }}>{e.text}</div>
    </AbsoluteFill>
  );
};

const toMinutes = (t: string) => {
  const m = t.match(/(\d+):(\d+)\s*(AM|PM)?/i);
  if (!m) return 0;
  let h = +m[1] % 12;
  if ((m[3] ?? "").toUpperCase() === "PM") h += 12;
  return h * 60 + +m[2];
};
const fmt = (mins: number) => {
  const h = Math.floor(mins / 60) % 24;
  const mm = String(Math.floor(mins % 60)).padStart(2, "0");
  return `${h % 12 || 12}:${mm} ${h >= 12 ? "PM" : "AM"}`;
};
const Jump: React.FC<{ e: Ev; T: number; tint: string }> = ({ e, T, tint }) => {
  const d = T - e.at;
  if (d > 1.7) return null;
  const a = toMinutes(e.from ?? ""), b = toMinutes(e.to ?? "");
  const roll = interpolate(d, [0.15, 1.15], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const vis = interpolate(d, [0, 0.15, 1.45, 1.7], [0, 1, 1, 0], clamp);
  const diff = b - a;
  return (
    <AbsoluteFill style={{ zIndex: 7, opacity: vis, backgroundColor: `${ink}ee`, backdropFilter: "blur(18px)", alignItems: "center", justifyContent: "center", gap: 30 }}>
      <svg width={260} height={260} viewBox="0 0 100 100">
        <circle cx={50} cy={50} r={44} fill="none" stroke={cream} strokeWidth={4} />
        <line x1={50} y1={50} x2={50} y2={22} stroke={tint} strokeWidth={5} strokeLinecap="round" transform={`rotate(${roll * diff * 6} 50 50)`} />
        <line x1={50} y1={50} x2={50} y2={32} stroke={cream} strokeWidth={6} strokeLinecap="round" transform={`rotate(${(a + roll * diff) * 0.5} 50 50)`} />
        <circle cx={50} cy={50} r={4} fill={cream} />
      </svg>
      <div style={{ fontFamily: head, fontWeight: 900, fontSize: 170, color: cream, letterSpacing: "-0.03em", fontVariantNumeric: "tabular-nums" }}>{fmt(a + roll * diff)}</div>
      {e.label ? <div style={{ fontFamily: body, fontWeight: 800, fontSize: 54, color: tint, opacity: roll }}>{e.label}</div> : null}
    </AbsoluteFill>
  );
};

// Karaoke captions: the phrase being spoken, word by word, the current word in the brand colour.
const chunks = (words: Word[]) => {
  const res: Word[][] = [[]];
  for (const w of words) {
    const cur = res[res.length - 1];
    cur.push(w);
    if (cur.length >= 4 || /[,.?!]$/.test(w.t)) res.push([]);
  }
  return res.filter((c) => c.length);
};
const Captions: React.FC<{ b: Beat; T: number; tint: string; big?: boolean }> = ({ b, T, tint, big }) => {
  const t = T - b.start;
  const groups = big ? [b.words] : chunks(b.words);
  const g = [...groups].reverse().find((c) => t >= c[0].at - 0.05) ?? groups[0];
  const cur = [...g].reverse().find((w) => t >= w.at - 0.05);
  return (
    <div style={{ position: big ? "relative" : "absolute", left: 0, right: 0, top: big ? undefined : 1350, padding: "0 80px", display: "flex", flexWrap: "wrap", justifyContent: "center", gap: big ? "6px 28px" : "4px 20px", zIndex: 8 }}>
      {g.map((w, i) => {
        const on = t >= w.at - 0.05;
        const k = interpolate(t - w.at, [-0.05, 0.12], [0, 1], { ...clamp, easing: out });
        return (
          <span
            key={i}
            style={{
              opacity: on ? 1 : big ? 0.14 : 0,
              transform: `translateY(${(1 - k) * 18}px) scale(${w === cur ? 1.08 : 1})`,
              fontFamily: head,
              fontWeight: 900,
              fontSize: big ? 118 : 76,
              lineHeight: 1.08,
              letterSpacing: "-0.02em",
              color: w === cur || w.em ? tint : cream,
              textShadow: "0 6px 0 #000, 0 0 30px #000c",
              WebkitTextStroke: big ? undefined : "2px #000",
            }}
          >
            {w.t.replace(/\*/g, "")}
          </span>
        );
      })}
    </div>
  );
};

const Cta: React.FC<{ b: Beat; T: number; tint: string }> = ({ b, T, tint }) => {
  const t = T - b.start;
  const word = b.word ?? "GROW";
  const typedN = Math.max(0, Math.min(word.length, Math.floor((t - 0.9) * 9)));
  const press = interpolate(t, [0.9 + word.length / 9, 1.2 + word.length / 9], [0, 1], clamp);
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 40 }}>
      <div style={{ fontFamily: body, fontWeight: 800, fontSize: 56, color: mute }}>Comment karo</div>
      <div style={{ minHeight: 230, fontFamily: head, fontWeight: 900, fontSize: Math.min(220, 1150 / word.length), letterSpacing: "-0.02em", color: tint }}>
        {word.slice(0, typedN)}
        <span style={{ opacity: Math.floor(t * 3) % 2 ? 1 : 0 }}>|</span>
      </div>
      <div style={{ transform: `scale(${0.9 + 0.1 * press})`, opacity: 0.4 + 0.6 * press, padding: "30px 80px", borderRadius: 80, backgroundColor: tint, fontFamily: head, fontWeight: 900, fontSize: 54, color: ink }}>Post</div>
      {b.note ? <div style={{ fontFamily: body, fontWeight: 700, fontSize: 60, color: cream, textAlign: "center", padding: "0 100px" }}>{b.note}</div> : null}
    </AbsoluteFill>
  );
};

const End: React.FC<{ p: Props; t: number }> = ({ p, t }) => {
  const k = (d: number) => interpolate(t - d, [0, 0.45], [0, 1], { ...clamp, easing: out });
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 46 }}>
      <div style={{ opacity: k(0.05), transform: `scale(${0.8 + 0.2 * k(0.05)})` }}>
        <Logo p={p} size={190} color={cream} tint={p.tint} />
      </div>
      <div style={{ opacity: k(0.35), fontFamily: head, fontWeight: 900, fontSize: 60, color: cream }}>{p.brand.endLine ?? "Brand. Sell. Grow."}</div>
      <div style={{ opacity: k(0.6), fontFamily: body, fontWeight: 800, fontSize: 64, color: p.tint }}>{p.brand.handle}</div>
    </AbsoluteFill>
  );
};

// ---------- the reel ----------
const Reel: React.FC<Props> = (p) => {
  const T = useCurrentFrame() / FPS;
  const bi = Math.max(0, p.beats.findIndex((b) => T < b.start + b.seconds));
  const b = p.beats[bi] ?? p.beats[p.beats.length - 1];
  const s = stateAt(p, T);
  const hook = p.beats[0];
  const hookEnd = hook.start + hook.seconds;
  const ctaStart = p.beats.find((x) => x.kind === "cta")?.start ?? p.total;
  const focus = interpolate(T, [hookEnd - 0.25, hookEnd + 0.2], [0, 1], { ...clamp, easing: out });
  const leave = interpolate(T, [ctaStart - 0.05, ctaStart + 0.35], [0, 1], { ...clamp, easing: out });
  const punch = s.punches.reduce((a, at) => a + 0.035 * Math.exp(-(T - at) * 5), 0);
  const sd = s.stamp ? T - s.stamp.at : 9;
  const shake = sd < 0.35 ? Math.sin(sd * 90) * 18 * (1 - sd / 0.35) : 0;
  const scale = (0.86 + 0.14 * focus) * (1 + punch + 0.012 * Math.sin(T * 0.8)) * (1 - 0.15 * leave);
  return (
    <AbsoluteFill style={{ backgroundColor: ink, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 700px at ${30 + 8 * Math.sin(T * 0.3)}% 20%, #2a1d3a, transparent 70%), radial-gradient(800px 700px at 80% ${85 + 5 * Math.cos(T * 0.4)}%, ${p.tint}2e, transparent 70%)` }} />
      {leave < 1 ? (
        <AbsoluteFill style={{ opacity: (0.35 + 0.65 * focus) * (1 - leave), filter: `blur(${(1 - focus) * 7 + leave * 10}px)`, transform: `translate(${shake}px, ${shake * 0.4}px) scale(${scale})`, transformOrigin: "50% 45%" }}>
          <Phone p={p} s={s} T={T} />
        </AbsoluteFill>
      ) : null}
      {T >= hookEnd && T < ctaStart && s.tip ? <Tip e={s.tip} T={T} tint={p.tint} /> : null}
      {s.stamp ? <Stamp e={s.stamp} T={T} /> : null}
      {s.jump ? <Jump e={s.jump} T={T} tint={p.tint} /> : null}
      {b.kind === "hook" ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", zIndex: 8, opacity: 1 - focus }}>
          <Captions b={b} T={T} tint={p.tint} big />
        </AbsoluteFill>
      ) : null}
      {b.kind === "phone" ? <Captions b={b} T={T} tint={p.tint} /> : null}
      {b.kind === "cta" ? <Cta b={b} T={T} tint={p.tint} /> : null}
      {b.kind === "end" ? <End p={p} t={T - b.start} /> : null}
      {b.kind !== "end" ? (
        <div style={{ position: "absolute", top: 96, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: 0.9 }}>
          <Logo p={p} size={64} color={cream} tint={p.tint} />
        </div>
      ) : null}
      <div style={{ position: "absolute", top: 0, left: 0, height: 10, width: `${(100 * T) / p.total}%`, backgroundColor: p.tint }} />
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
    </AbsoluteFill>
  );
};

const meta: CalculateMetadataFunction<Props> = ({ props }) => ({ durationInFrames: Math.max(30, Math.round(props.total * FPS)) });
const placeholder: Props = {
  brand: { slug: "brandzen", handle: "@brandzen4u", logo: "logo.png" },
  beats: [{ kind: "hook", words: [{ t: "Chat", at: 0, em: false }], seconds: 2, start: 0, events: [] }],
  contacts: { a: { name: "Cafe" } },
  start: "a",
  clock: "7:02 PM",
  audio: "",
  tint: "#FF7A2F",
  total: 2,
};

export const ChatStory = () => <Composition id="ChatStory" component={Reel} durationInFrames={60} fps={FPS} width={1080} height={1920} calculateMetadata={meta} defaultProps={placeholder} />;
