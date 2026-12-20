// "Agent POV" reel: an AI shopping agent does a task on screen (types the request, scans shop listings,
// skips or picks them) while one voice explains what it means for businesses. Built by scripts/make-agent.mjs;
// see docs/reel-agent.md. Key content stays between y 215 and 1600, text 120 px in from the sides.
import React from "react";
import { AbsoluteFill, CalculateMetadataFunction, Composition, Easing, Img, cancelRender, continueRender, delayRender, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Audio } from "@remotion/media";

const fontWait = delayRender("Loading agent fonts");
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
const mono = "ui-monospace, Consolas, monospace";

const FPS = 30;
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const ease = (t: number, a: number, d = 0.3) => interpolate(t - a, [0, d], [0, 1], { ...clamp, easing: out });
const pop = (t: number, a: number) => interpolate(t - a, [0, 0.16, 0.3], [0, 1.1, 1], clamp);

const bg = "#0B0A12";
const card = "#15131f";
const line = "#2a2638";
const cream = "#F5F1E8";
const mute = "#8d869c";
const accent = "#FF7A2F";
const green = "#3ccf7e";
const news = "#e5232b";
const red = "#ff5a5f";

type Word = { t: string; at: number; end: number; em: boolean };
type Item = { [k: string]: unknown; at: number };
type Scene = { type: string; [k: string]: unknown };
type Beat = { kind: "line" | "cta" | "end"; scene?: Scene; word?: string; note?: string; words: Word[]; seconds: number; start: number; sceneStart: number };
type Props = { brand: { slug: string; handle: string; logo: string }; series: string; ticker?: string; beats: Beat[]; audio: string; total: number };

const S = (s: Scene | undefined, k: string) => (s?.[k] as string) ?? "";
const L = (s: Scene | undefined, k: string) => (s?.[k] as Item[]) ?? [];

const Panel: React.FC<{ label?: string; right?: string; children: React.ReactNode }> = ({ label, right, children }) => (
  <div style={{ width: 860, backgroundColor: card, borderRadius: 36, border: `2px solid ${line}`, padding: "30px 36px", boxShadow: "0 30px 90px #00000080" }}>
    {label ? (
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 22 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontFamily: body, fontWeight: 800, fontSize: 26, letterSpacing: 3, color: mute }}>
          <div style={{ width: 14, height: 14, borderRadius: 14, backgroundColor: accent, boxShadow: `0 0 18px ${accent}` }} />
          {label}
        </div>
        {right ? <div style={{ padding: "6px 16px", borderRadius: 12, border: `2px solid ${line}`, fontFamily: body, fontWeight: 800, fontSize: 22, color: mute, letterSpacing: 2 }}>{right}</div> : null}
      </div>
    ) : null}
    {children}
  </div>
);

// Brand logo on a white tile (logos are made for light backgrounds).
const LogoTile: React.FC<{ src: string; h: number; pad?: number }> = ({ src, h, pad = 18 }) => (
  <div style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", height: h, padding: `0 ${pad + 8}px`, borderRadius: 22, backgroundColor: "#fff" }}>
    <Img src={staticFile(`news-logos/${src}`)} style={{ height: h - pad * 2, width: "auto" }} />
  </div>
);

// News briefing opener: BREAKING bar, LIVE, date, logo, headline.
const Briefing: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => {
  const bar = ease(t, 0, 0.35);
  return (
    <div style={{ width: 900, display: "grid", gap: 30, justifyItems: "center" }}>
      <div style={{ display: "flex", alignItems: "stretch", transform: `translateX(${(1 - bar) * -700}px)`, boxShadow: "0 20px 60px #e5232b55" }}>
        <div style={{ padding: "16px 30px", backgroundColor: news, color: "#fff", fontFamily: head, fontWeight: 900, fontSize: 58, letterSpacing: 2 }}>{S(s, "bar") || "AI NEWS"}</div>
        <div style={{ padding: "16px 24px", backgroundColor: "#fff", color: news, fontFamily: head, fontWeight: 900, fontSize: 58, display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 20, height: 20, borderRadius: 20, backgroundColor: news, opacity: Math.floor(t * 2) % 2 ? 1 : 0.25 }} />
          {S(s, "bar2") || "UPDATE"}
        </div>
      </div>
      <div style={{ opacity: ease(t, 0.35), fontFamily: body, fontWeight: 800, fontSize: 30, color: mute, letterSpacing: 4 }}>{S(s, "dateline")}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 28, transform: `scale(${pop(t, 0.5)})` }}>
        {S(s, "logo") ? <LogoTile src={S(s, "logo")} h={128} pad={26} /> : null}
        <div style={{ fontFamily: head, fontWeight: 900, fontSize: 128, color: cream, letterSpacing: "-0.03em", lineHeight: 1 }}>{S(s, "title")}</div>
      </div>
      <div style={{ opacity: ease(t, 0.9), padding: "14px 28px", borderRadius: 18, backgroundColor: accent, color: bg, fontFamily: head, fontWeight: 900, fontSize: 46 }}>{S(s, "badge")}</div>
    </div>
  );
};

// Big hook words.
const Hook: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <div style={{ textAlign: "center", padding: "0 110px" }}>
    <div style={{ transform: `scale(${pop(t, 0.05)})`, fontFamily: head, fontWeight: 900, fontSize: 112, lineHeight: 1.02, color: cream, letterSpacing: "-0.02em" }}>
      {S(s, "big")
        .split(" ")
        .map((w, i) => (
          <span key={i} style={{ color: w.startsWith("*") ? accent : cream }}>
            {w.replace(/\*/g, "")}{" "}
          </span>
        ))}
    </div>
  </div>
);

// News card: tag, title, fact lines.
const News: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Panel label={S(s, "tag")} right={S(s, "right")}>
    <div style={{ display: "flex", alignItems: "center", gap: 24, transform: `scale(${pop(t, 0.1)})`, transformOrigin: "0 50%" }}>
      {S(s, "logo") ? <LogoTile src={S(s, "logo")} h={100} pad={20} /> : null}
      <div style={{ fontFamily: head, fontWeight: 900, fontSize: 84, color: cream, lineHeight: 1 }}>{S(s, "title")}</div>
    </div>
    <div style={{ display: "grid", gap: 14, marginTop: 26 }}>
      {L(s, "lines").map((l, i) => (
        <div key={i} style={{ opacity: ease(t, l.at), transform: `translateX(${(1 - ease(t, l.at)) * -24}px)`, display: "flex", gap: 14, fontFamily: body, fontWeight: 700, fontSize: 34, color: cream }}>
          <span style={{ color: accent }}>›</span>
          {String(l.text)}
        </div>
      ))}
    </div>
  </Panel>
);

// Chips (connected apps etc.).
const Chips: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Panel label={S(s, "title")} right={S(s, "right")}>
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
      {L(s, "items").map((c, i) =>
        c.logo ? (
          <div key={i} style={{ transform: `scale(${pop(t, c.at)})`, height: 150, borderRadius: 26, backgroundColor: "#fff", display: "grid", placeItems: "center", padding: 22 }}>
            <Img src={staticFile(`news-logos/${String(c.logo)}`)} style={{ maxHeight: 96, maxWidth: 300, objectFit: "contain" }} />
          </div>
        ) : (
          <div key={i} style={{ transform: `scale(${pop(t, c.at)})`, padding: "20px 30px", borderRadius: 24, backgroundColor: "#1f1b2c", border: `2px solid ${line}`, fontFamily: head, fontWeight: 800, fontSize: 40, color: cream }}>
            {String(c.label)}
          </div>
        ),
      )}
    </div>
    {S(s, "note") ? <div style={{ marginTop: 24, fontFamily: body, fontWeight: 700, fontSize: 30, color: mute, opacity: ease(t, 0.8) }}>{S(s, "note")}</div> : null}
  </Panel>
);

// The agent's input box, typing the task.
const Task: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => {
  const q = S(s, "prompt");
  const typed = q.slice(0, Math.max(0, Math.floor((t - 0.3) * 26)));
  const done = typed.length >= q.length;
  return (
    <Panel label="AI AGENT" right={S(s, "right") || "EXAMPLE"}>
      <div style={{ fontFamily: body, fontWeight: 700, fontSize: 28, color: mute, marginBottom: 12 }}>{S(s, "who")}</div>
      <div style={{ minHeight: 150, padding: "24px 28px", borderRadius: 26, backgroundColor: "#0f0d17", border: `2px solid ${done ? accent : line}`, fontFamily: body, fontWeight: 700, fontSize: 42, lineHeight: 1.25, color: cream }}>
        {typed}
        <span style={{ opacity: Math.floor(t * 3) % 2 ? 1 : 0, color: accent }}>|</span>
      </div>
      <div style={{ marginTop: 22, display: "flex", alignItems: "center", gap: 14, opacity: done ? 1 : 0, fontFamily: mono, fontSize: 28, color: accent }}>
        <Dots t={t} /> {S(s, "status") || "Listings padh raha hoon..."}
      </div>
    </Panel>
  );
};
const Dots: React.FC<{ t: number }> = ({ t }) => (
  <span style={{ display: "inline-flex", gap: 6 }}>
    {[0, 1, 2].map((i) => (
      <span key={i} style={{ width: 10, height: 10, borderRadius: 10, backgroundColor: accent, opacity: 0.3 + 0.7 * Math.abs(Math.sin(t * 4 - i * 0.6)) }} />
    ))}
  </span>
);

// Scan: shop cards get a verdict stamp one by one; a scan line sweeps.
const Scan: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => {
  const items = L(s, "items");
  return (
    <Panel label={S(s, "title") || "LISTINGS SCAN"} right={S(s, "right") || "EXAMPLE"}>
      <div style={{ display: "grid", gap: 16 }}>
        {items.map((c, i) => {
          const judged = t >= c.at;
          const ok = c.ok === true;
          const col = judged ? (ok ? green : red) : line;
          const scanning = !judged && (i === 0 || t >= items[i - 1].at);
          return (
            <div key={i} style={{ position: "relative", overflow: "hidden", display: "flex", alignItems: "center", gap: 22, padding: "20px 24px", borderRadius: 24, backgroundColor: "#1b1826", border: `3px solid ${col}`, opacity: judged && !ok ? 0.55 : 1, transform: `scale(${judged ? pop(t, c.at) : 1})` }}>
              <div style={{ width: 84, height: 84, borderRadius: 20, flexShrink: 0, background: `linear-gradient(135deg, ${["#ff9a5a", "#7ad1a8", "#8fa8ff", "#e7b35a"][i % 4]}, #2a2638)` }} />
              <div style={{ flex: 1 }}>
                <div style={{ fontFamily: head, fontWeight: 800, fontSize: 38, color: cream }}>{String(c.name)}</div>
                <div style={{ marginTop: 4, fontFamily: body, fontWeight: 700, fontSize: 28, color: judged ? col : mute }}>{judged ? String(c.note) : "padh raha hai..."}</div>
              </div>
              <div style={{ width: 70, height: 70, borderRadius: 70, display: "grid", placeItems: "center", backgroundColor: judged ? col : "transparent", border: judged ? "none" : `3px dashed ${line}`, color: bg, fontSize: 40, fontWeight: 900 }}>{judged ? (ok ? "✓" : "✕") : ""}</div>
              {scanning ? <div style={{ position: "absolute", top: 0, bottom: 0, width: 120, left: `${((t * 1.6) % 1) * 110 - 15}%`, background: `linear-gradient(90deg, transparent, ${accent}44, transparent)` }} /> : null}
            </div>
          );
        })}
      </div>
    </Panel>
  );
};

// Order placed card.
const Pick: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Panel label="ORDER PLACED" right={S(s, "right") || "EXAMPLE"}>
    <div style={{ display: "flex", alignItems: "center", gap: 26, transform: `scale(${pop(t, 0.1)})`, transformOrigin: "0 50%" }}>
      <div style={{ width: 120, height: 120, borderRadius: 120, display: "grid", placeItems: "center", backgroundColor: green, color: bg, fontSize: 70, fontWeight: 900 }}>✓</div>
      <div>
        <div style={{ fontFamily: head, fontWeight: 900, fontSize: 60, color: cream }}>{S(s, "name")}</div>
        <div style={{ fontFamily: body, fontWeight: 700, fontSize: 32, color: mute }}>{S(s, "sub")}</div>
      </div>
    </div>
    <div style={{ display: "grid", gap: 12, marginTop: 28 }}>
      {L(s, "lines").map((l, i) => (
        <div key={i} style={{ opacity: ease(t, l.at), fontFamily: body, fontWeight: 700, fontSize: 32, color: cream, display: "flex", gap: 12 }}>
          <span style={{ color: green }}>✓</span>
          {String(l.text)}
        </div>
      ))}
    </div>
  </Panel>
);

// Checklist the owner should do.
const Check: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <Panel label={S(s, "title")} right={S(s, "right")}>
    <div style={{ display: "grid", gap: 16 }}>
      {L(s, "items").map((c, i) => {
        const on = t >= c.at;
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: 22, padding: "20px 24px", borderRadius: 22, backgroundColor: on ? "#1f2a22" : "#1b1826", border: `2px solid ${on ? green : line}` }}>
            <div style={{ width: 50, height: 50, borderRadius: 14, display: "grid", placeItems: "center", backgroundColor: on ? green : "transparent", border: on ? "none" : `3px solid ${line}`, color: bg, fontWeight: 900, fontSize: 32, transform: `scale(${on ? pop(t, c.at) : 1})` }}>{on ? "✓" : ""}</div>
            <div style={{ fontFamily: head, fontWeight: 800, fontSize: 40, color: on ? cream : mute }}>{String(c.label)}</div>
          </div>
        );
      })}
    </div>
  </Panel>
);

// Big statement.
const Big: React.FC<{ s?: Scene; t: number }> = ({ s, t }) => (
  <div style={{ textAlign: "center", padding: "0 120px", display: "grid", gap: 28 }}>
    <div style={{ transform: `scale(${pop(t, 0.1)})`, fontFamily: head, fontWeight: 900, fontSize: Number(s?.size) || 96, lineHeight: 1.04, color: cream }}>
      {S(s, "big")
        .split(" ")
        .map((w, i) => (
          <span key={i} style={{ color: w.startsWith("*") ? accent : cream }}>
            {w.replace(/\*/g, "")}{" "}
          </span>
        ))}
    </div>
    {S(s, "text") ? <div style={{ opacity: ease(t, 0.45), fontFamily: body, fontWeight: 700, fontSize: 38, color: mute }}>{S(s, "text")}</div> : null}
  </div>
);

const boards: Record<string, React.FC<{ s?: Scene; t: number }>> = { briefing: Briefing, hook: Hook, news: News, chips: Chips, task: Task, scan: Scan, pick: Pick, check: Check, big: Big };

// Captions: chunked karaoke, current word on a saffron chip.
const chunks = (words: Word[]) => {
  const res: Word[][] = [[]];
  for (const w of words) {
    const cur = res[res.length - 1];
    cur.push(w);
    if (cur.length >= 4 || /[,.?!:]$/.test(w.t)) res.push([]);
  }
  return res.filter((c) => c.length);
};
const Captions: React.FC<{ b: Beat; t: number }> = ({ b, t }) => {
  const groups = chunks(b.words);
  const g = [...groups].reverse().find((c) => t >= c[0].at - 0.05) ?? groups[0];
  if (!g) return null;
  const cur = [...g].reverse().find((w) => t >= w.at - 0.05);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px 16px", padding: "0 130px" }}>
      {g.map((w, i) => {
        const hi = w === cur;
        return (
          <span key={i} style={{ padding: "2px 12px", borderRadius: 14, backgroundColor: hi ? accent : "transparent", color: hi ? bg : w.em ? accent : cream, opacity: t >= w.at - 0.05 ? 1 : 0.3, fontFamily: head, fontWeight: 900, fontSize: 62, lineHeight: 1.15 }}>
            {w.t.replace(/\*/g, "")}
          </span>
        );
      })}
    </div>
  );
};

const Logo: React.FC<{ p: Props; size: number }> = ({ p, size }) => {
  const url = `url(${staticFile(`brands/${p.brand.slug}/${p.brand.logo}`)})`;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: size * 0.28 }}>
      <div style={{ width: size, height: size, backgroundColor: cream, maskImage: url, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }} />
      <div style={{ fontFamily: head, fontWeight: 900, fontSize: size * 0.72, letterSpacing: "-0.03em", color: cream }}>
        Brand<span style={{ color: accent }}>Zen</span>
      </div>
    </div>
  );
};

const Reel: React.FC<Props> = (p) => {
  const T = useCurrentFrame() / FPS;
  const bi = Math.max(0, p.beats.findIndex((b) => T < b.start + b.seconds));
  const b = p.beats[bi] ?? p.beats[p.beats.length - 1];
  const t = T - b.start;
  const sb = [...p.beats.slice(0, bi + 1)].reverse().find((x) => x.scene);
  const Board = sb?.scene ? boards[sb.scene.type] : undefined;
  const st = sb ? T - sb.sceneStart : 0;
  const k = sb ? ease(T - sb.sceneStart, 0, 0.35) : 0;
  const line = b.kind === "line";
  return (
    <AbsoluteFill style={{ backgroundColor: bg, overflow: "hidden" }}>
      {/* grid + glow */}
      <AbsoluteFill style={{ backgroundImage: `linear-gradient(${line ? "#ffffff08" : "#ffffff05"} 2px, transparent 2px), linear-gradient(90deg, #ffffff08 2px, transparent 2px)`, backgroundSize: "90px 90px", backgroundPosition: `0 ${(T * 20) % 90}px` }} />
      <div style={{ position: "absolute", left: 540 - 500, top: 760 - 500, width: 1000, height: 1000, borderRadius: 1000, background: `radial-gradient(circle, ${accent}2e, transparent 65%)`, transform: `scale(${1 + 0.05 * Math.sin(T * 1.6)})` }} />
      <div style={{ position: "absolute", top: 222, left: 0, right: 0, display: "flex", justifyContent: "center", alignItems: "center", gap: 22 }}>
        <div style={{ display: "flex", alignItems: "stretch", borderRadius: 10, overflow: "hidden" }}>
          <div style={{ padding: "8px 14px", backgroundColor: news, color: "#fff", fontFamily: head, fontWeight: 900, fontSize: 24, letterSpacing: 2, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 12, height: 12, borderRadius: 12, backgroundColor: "#fff", opacity: Math.floor(T * 2) % 2 ? 1 : 0.3 }} />
            NEWS
          </div>
          <div style={{ padding: "8px 16px", backgroundColor: "#1d1a28", color: cream, fontFamily: body, fontWeight: 800, fontSize: 24, letterSpacing: 2 }}>{p.series}</div>
        </div>
        <Logo p={p} size={38} />
      </div>
      {Board && line ? (
        <div style={{ position: "absolute", top: 290, height: 960, left: 0, right: 0, display: "flex", alignItems: "center", justifyContent: "center", opacity: k, transform: `translateY(${(1 - k) * 40}px)` }}>
          <Board s={sb!.scene} t={st} />
        </div>
      ) : null}
      {line ? (
        <div style={{ position: "absolute", top: 1358, left: 0, right: 0 }}>
          <Captions b={b} t={t} />
        </div>
      ) : null}
      {b.kind === "cta" ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 30, padding: "0 140px", textAlign: "center" }}>
          <div style={{ opacity: ease(t, 0), fontFamily: head, fontWeight: 900, fontSize: 62, color: cream, lineHeight: 1.1 }}>{b.note}</div>
          <div style={{ opacity: ease(t, 0.3), fontFamily: body, fontWeight: 800, fontSize: 38, color: mute, letterSpacing: 2 }}>COMMENT KARO</div>
          <div style={{ transform: `scale(${pop(t, 0.5)})`, padding: "18px 46px", borderRadius: 30, backgroundColor: accent, color: bg, fontFamily: head, fontWeight: 900, fontSize: Math.min(150, 680 / (b.word ?? "GROW").length) }}>{b.word}</div>
        </AbsoluteFill>
      ) : null}
      {b.kind === "end" ? (
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 36 }}>
          <div style={{ opacity: ease(t, 0.05, 0.45) }}>
            <Logo p={p} size={130} />
          </div>
          <div style={{ opacity: ease(t, 0.5, 0.45), fontFamily: body, fontWeight: 800, fontSize: 56, color: accent }}>{p.brand.handle}</div>
        </AbsoluteFill>
      ) : null}
      {line && p.ticker ? (
        <div style={{ position: "absolute", top: 1262, left: 0, right: 0, height: 64, display: "flex", backgroundColor: "#14121c", borderTop: `3px solid ${news}`, overflow: "hidden" }}>
          <div style={{ zIndex: 2, flexShrink: 0, padding: "0 22px", display: "flex", alignItems: "center", backgroundColor: news, color: "#fff", fontFamily: head, fontWeight: 900, fontSize: 26, letterSpacing: 2 }}>BRANDZEN NEWS</div>
          <div style={{ position: "relative", flex: 1 }}>
            <div style={{ position: "absolute", top: 0, bottom: 0, display: "flex", alignItems: "center", whiteSpace: "nowrap", left: -((T * 120) % (p.ticker.length * 15 + 600)) + 40, fontFamily: body, fontWeight: 800, fontSize: 32, color: cream }}>
              {p.ticker}   •   {p.ticker}
            </div>
          </div>
        </div>
      ) : null}
      <div style={{ position: "absolute", top: 0, left: 0, height: 10, width: `${(100 * T) / p.total}%`, backgroundColor: accent }} />
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
    </AbsoluteFill>
  );
};

const meta: CalculateMetadataFunction<Props> = ({ props }) => ({ durationInFrames: Math.max(30, Math.round(props.total * FPS)) });
const placeholder: Props = { brand: { slug: "brandzen", handle: "@brandzen4u", logo: "logo.png" }, series: "AI NEWS", beats: [{ kind: "end", words: [], seconds: 2, start: 0, sceneStart: 0 }], audio: "", total: 2 };

export const AgentPov = () => <Composition id="AgentPov" component={Reel} durationInFrames={60} fps={FPS} width={1080} height={1920} calculateMetadata={meta} defaultProps={placeholder} />;
