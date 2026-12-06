import React, { createContext, useContext } from "react";
import {
  AbsoluteFill,
  CalculateMetadataFunction,
  Composition,
  Easing,
  Img,
  Sequence,
  cancelRender,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { Audio } from "@remotion/media";
import { loadFont as loadSerif } from "@remotion/google-fonts/InstrumentSerif";

const serif = loadSerif("italic", { weights: ["400"], subsets: ["latin"] }).fontFamily;
const fontWait = delayRender("Loading SCALAE fonts");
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

type Item = { icon?: string; title?: string; sub?: string; label?: string; chips?: string[]; from?: string; text?: string };
type Visual = { type: string; [k: string]: unknown };
type Scene = {
  theme: "dark" | "light";
  visual: Visual;
  words: { t: string; at: number; em: boolean }[];
  seconds: number;
  reveal: Record<string, number[]>;
  start: number;
};
type Props = {
  brand: { slug: string; handle: string; tagline: string; logo: string; media: Record<string, { file: string }>; endLine?: string; palette?: { dark?: Partial<Pal>; light?: Partial<Pal> } };
  scenes: Scene[];
  audio: string;
  tint: string;
  total: number;
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const out = Easing.bezier(0.16, 1, 0.3, 1);
const FPS = 30;

const palette = {
  dark: { bg: "#07110c", text: "#f7f5ef", mute: "#93a89b", card: "#15301f", line: "#3a6149", accent: "#9ad9b3", onAccent: "#07110c", sel: "#1d6b43", ink: "#07110c", deep: "#0f7043", glow: "#0f7043" },
  light: { bg: "#f1f2ea", text: "#0a1a12", mute: "#617068", card: "#ffffff", line: "#dde3d8", accent: "#0f7043", onAccent: "#ffffff", sel: "#bfe8cf", ink: "#07110c", deep: "#0f7043", glow: "#9ad9b3" },
};
type Pal = (typeof palette)["dark"];
type C = Pal & { tint: string };
const Ctx = createContext<{ c: C; s: Scene; p: Props }>(null as never);
const use = () => useContext(Ctx);

// Original stroke icons on a 24 grid.
const ICONS: Record<string, string> = {
  home: "M3 11 12 4l9 7M6 9.5V20h12V9.5M10 20v-6h4v6",
  pin: "M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5",
  key: "M8 20a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM11 13l9-9M16 8l3 3",
  star: "m12 3 2.7 5.8 6.3 .7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7Z",
  phone: "M6 3h3l2 5-2.5 1.5a11 11 0 0 0 6 6L16 13l5 2v3a3 3 0 0 1-3 3A15 15 0 0 1 3 6a3 3 0 0 1 3-3Z",
  chat: "M4 5h16v11H10l-5 4v-4H4Z",
  play: "M8 5v14l11-7Z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l5 5",
  food: "M4 12h16a8 8 0 0 1-16 0ZM8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4",
  cart: "M3 4h3l2 11h10l2-8H7M9 20h.01M17 20h.01",
  car: "M4 16v-4l2-5h12l2 5v4ZM4 12h16M7 19v-3M17 19v-3",
  heart: "M12 20S4 15 4 9a4 4 0 0 1 8-1 4 4 0 0 1 8 1c0 6-8 11-8 11Z",
  shirt: "M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 4 0 0 1-8 0Z",
  chart: "M4 20V4M4 20h16M8 16v-3M12 16V9M16 16V6",
  check: "m4 12.5 5 5L20 6.5",
  camera: "M4 8h4l2-3h4l2 3h4v11H4ZM12 16a3 3 0 1 0 0-6 3 3 0 0 0 0 6",
  tag: "M4 4h8l8 8-8 8-8-8ZM8.5 8.5h.01",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c1-5 4-6 8-6s7 1 8 6",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l4 2",
  globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c4 5 4 13 0 18M12 3c-4 5-4 13 0 18",
  bulb: "M9 18h6M10 21h4M8 14a6 6 0 1 1 8 0l-1 2H9Z",
  calendar: "M4 6h16v14H4ZM4 10h16M8 3v4M16 3v4",
  grid: "M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z",
  shield: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6ZM8.5 12l2.5 2.5 4.5-5",
  send: "M21 3 3 10l7 3 3 7ZM10 13l5-5",
  book: "M4 5h7v15H4ZM13 5h7v15h-7Z",
  rupee: "M7 4h11M7 8.5h11M7 4h3c6 0 6 9 0 9H7l8 8",
  bolt: "M13 3 5 14h6l-1 7 8-11h-6Z",
};
const Icon: React.FC<{ n?: string; size?: number; color: string; w?: number }> = ({ n, size = 48, color, w = 2 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0 }}>
    <path d={ICONS[n ?? "check"]} />
  </svg>
);

const Logo: React.FC<{ width: number; color: string }> = ({ width, color }) => {
  const { brand } = use().p;
  const url = `url(${staticFile(`brands/${brand.slug}/${brand.logo}`)})`;
  return <div style={{ width, height: width * 0.35, backgroundColor: color, maskImage: url, maskSize: "contain", maskRepeat: "no-repeat", maskPosition: "center" }} />;
};

// Springs in at `at` seconds.
const Pop: React.FC<{ at: number; from?: "up" | "left" | "right" | "scale"; style?: React.CSSProperties; children: React.ReactNode }> = ({ at, from = "up", style, children }) => {
  const f = useCurrentFrame() - at * FPS;
  const k = spring({ frame: f, fps: FPS, config: { damping: 15, stiffness: 150, mass: 0.7 } });
  const d = 90 * (1 - k);
  return (
    <div
      style={{
        opacity: interpolate(f, [0, 5], [0, 1], clamp),
        filter: `blur(${interpolate(f, [0, 7], [14, 0], clamp)}px)`,
        transform: from === "up" ? `translateY(${d}px)` : from === "left" ? `translateX(${-d}px)` : from === "right" ? `translateX(${d}px)` : `scale(${0.6 + 0.4 * k})`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

const Card: React.FC<{ style?: React.CSSProperties; children: React.ReactNode }> = ({ style, children }) => {
  const { c } = use();
  return <div style={{ backgroundColor: c.card, border: `2px solid ${c.line}`, borderRadius: 40, padding: 40, boxShadow: "0 30px 80px #00000026", ...style }}>{children}</div>;
};

const typed = (text: string, f: number, at: number, cps = 18) => text.slice(0, Math.max(0, Math.floor((f / FPS - at) * cps)));

// ---------- captions ----------
const Select: React.FC<{ on: number; children: React.ReactNode }> = ({ on, children }) => {
  const { c } = use();
  const f = useCurrentFrame() - on * FPS;
  const w = interpolate(f, [2, 9], [0, 100], { ...clamp, easing: out });
  const dot = (s: React.CSSProperties) => <span style={{ position: "absolute", width: 16, height: 16, backgroundColor: c.bg, border: `4px solid ${c.accent}`, opacity: f > 8 ? 1 : 0, ...s }} />;
  return (
    <span style={{ position: "relative", display: "inline-block", padding: "0 18px 6px", fontFamily: serif, fontWeight: 400, fontSize: "1.16em", letterSpacing: "-0.01em" }}>
      <span style={{ position: "absolute", left: 0, top: "4%", bottom: "-2%", width: `${w}%`, backgroundColor: c.sel, borderLeft: `4px solid ${c.accent}`, opacity: f > 1 ? 1 : 0 }} />
      {dot({ left: -10, top: 0 })}
      {dot({ right: -10, bottom: -8 })}
      <span style={{ position: "relative" }}>{children}</span>
    </span>
  );
};

// Split at punctuation first, then into even chunks of at most 4 words.
const groups = (words: Scene["words"]) => {
  const clauses: Scene["words"][] = [[]];
  words.forEach((w) => {
    clauses[clauses.length - 1].push(w);
    if (/[.,?!:]$/.test(w.t)) clauses.push([]);
  });
  const res: Scene["words"][] = [];
  clauses
    .filter((x) => x.length)
    .forEach((x) => {
      const prev = res[res.length - 1];
      // a lone word joins a short neighbour, e.g. "Pehla, naam."
      if (prev && prev.length === 1 && x.length <= 3) return void prev.push(...x);
      const n = Math.ceil(x.length / 4);
      for (let i = 0; i < n; i++) res.push(x.slice(Math.round((i * x.length) / n), Math.round(((i + 1) * x.length) / n)));
    });
  return res;
};

const Word: React.FC<{ w: Scene["words"][0] }> = ({ w }) => {
  const f = useCurrentFrame() - w.at * FPS;
  const t = interpolate(f, [-2, 5], [0, 1], { ...clamp, easing: out });
  return <span style={{ display: "inline-block", opacity: t, filter: `blur(${(1 - t) * 16}px)`, transform: `translateY(${(1 - t) * 24}px)` }}>{w.em ? <Select on={w.at}>{w.t}</Select> : w.t}</span>;
};

const Caption: React.FC = () => {
  const { c, s } = use();
  const f = useCurrentFrame();
  const g = groups(s.words);
  let i = 0;
  g.forEach((x, k) => {
    if (f / FPS >= x[0].at - 0.08) i = k;
  });
  return (
    <div style={{ position: "absolute", top: 235, left: 70, right: 70, height: 290, display: "flex", alignItems: "center", justifyContent: "center" }}>
      <div key={i} style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "8px 22px", fontFamily: head, fontWeight: 800, fontSize: 84, lineHeight: 1.12, letterSpacing: "-0.02em", color: c.text, textAlign: "center" }}>
        {g[i].map((w, k) => (
          <Word key={k} w={w} />
        ))}
      </div>
    </div>
  );
};

// ---------- backgrounds ----------
const Back: React.FC<{ theme: "dark" | "light" }> = ({ theme }) => {
  const f = useCurrentFrame();
  const { c } = use();
  const dark = theme === "dark";
  return (
    <AbsoluteFill style={{ backgroundColor: c.bg, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: `radial-gradient(circle at ${50 + 14 * Math.sin(f / 40)}% ${46 + 8 * Math.cos(f / 55)}%, ${c.glow}66, transparent 58%)` }} />
      <AbsoluteFill
        style={{
          backgroundImage: `linear-gradient(${c.line} 2px, transparent 2px), linear-gradient(90deg, ${c.line} 2px, transparent 2px)`,
          backgroundSize: "108px 108px",
          backgroundPosition: `0 ${-f * 0.7}px`,
          opacity: dark ? 0.45 : 0.8,
          maskImage: "radial-gradient(circle at 50% 50%, black, transparent 72%)",
        }}
      />
    </AbsoluteFill>
  );
};

// ---------- visuals ----------
const list = (v: Visual, k: string) => (v[k] as Item[] | undefined) ?? [];
const str = (v: Visual, k: string) => (v[k] as string | undefined) ?? "";
const usePhoto = () => {
  const { p } = use();
  return (id: string) => staticFile(`brands/${p.brand.slug}/${p.brand.media[id].file}`);
};

const Hook: React.FC = () => {
  const { c, s } = use();
  const f = useCurrentFrame();
  const photo = usePhoto();
  const id = str(s.visual, "photo");
  const long = s.words.map((w) => w.t).join(" ").length;
  return (
    <AbsoluteFill>
      {id ? (
        <AbsoluteFill>
          <Img src={photo(id)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1.25 - f * 0.0012})` }} />
          <AbsoluteFill style={{ background: `linear-gradient(${c.bg}b0, ${c.bg}70 45%, ${c.bg}f0 92%)` }} />
        </AbsoluteFill>
      ) : null}
      <AbsoluteFill style={{ justifyContent: "center", padding: "0 80px 130px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 24, marginBottom: 50 }}>
          <div style={{ width: 112, height: 112, borderRadius: 34, backgroundColor: c.tint, display: "grid", placeItems: "center", transform: `rotate(${-6 + 4 * Math.sin(f / 9)}deg)` }}>
            <Icon n={str(s.visual, "icon") || "bolt"} size={66} color={c.ink} w={2.2} />
          </div>
          <div style={{ fontFamily: body, fontWeight: 700, fontSize: 46, color: c.tint }}>{str(s.visual, "kicker")}</div>
        </div>
        {/* Readable from frame 0 so the first frame works as the cover. */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 26px", fontFamily: head, fontWeight: 900, fontSize: long > 48 ? 122 : long > 36 ? 136 : 150, lineHeight: 1.08, letterSpacing: "-0.03em", color: c.text, textShadow: "0 4px 40px #000a" }}>
          {s.words.map((w, i) => (
            <span key={i} style={{ display: "inline-block", transform: `scale(${interpolate(f - w.at * FPS, [-1, 3, 9], [1, 1.08, 1], clamp)})`, color: w.em ? c.tint : c.text }}>
              {w.em ? <Select on={w.at}>{w.t}</Select> : w.t}
            </span>
          ))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const Tile: React.FC<{ n?: string; size?: number; solid?: boolean }> = ({ n, size = 100, solid }) => {
  const { c } = use();
  return (
    <div style={{ width: size, height: size, flexShrink: 0, borderRadius: size * 0.3, backgroundColor: solid ? c.accent : `${c.accent}26`, display: "grid", placeItems: "center" }}>
      <Icon n={n} size={size * 0.54} color={solid ? c.onAccent : c.accent} w={2.2} />
    </div>
  );
};

const Stack: React.FC = () => {
  const { c, s } = use();
  const big = list(s.visual, "items").length < 3;
  return (
    <div style={{ display: "grid", gap: 34, width: "100%" }}>
      {str(s.visual, "title") ? <Pop at={0} style={{ fontFamily: body, fontWeight: 700, fontSize: 42, color: c.accent, textAlign: "center" }}>{str(s.visual, "title")}</Pop> : null}
      {list(s.visual, "items").map((it, i) => (
        <Pop key={i} at={s.reveal.items[i]} from={i % 2 ? "right" : "left"}>
          <Card style={{ display: "flex", alignItems: "center", gap: 36, padding: big ? "64px 44px" : "44px 40px" }}>
            <Tile n={it.icon} size={big ? 160 : 126} />
            <div>
              <div style={{ fontFamily: head, fontWeight: 800, fontSize: big ? 72 : 60, color: c.text, lineHeight: 1.1 }}>{it.title}</div>
              {it.sub ? <div style={{ fontFamily: body, fontWeight: 600, fontSize: 42, color: c.mute, marginTop: 8 }}>{it.sub}</div> : null}
            </div>
          </Card>
        </Pop>
      ))}
    </div>
  );
};

const Avatar: React.FC<{ size: number }> = ({ size }) => {
  const { c, p } = use();
  const icon = (p.scenes[0].visual.icon as string) || "bolt";
  return (
    <div style={{ width: size, height: size, borderRadius: size, padding: 8, background: `linear-gradient(135deg, ${c.accent}, ${c.tint})`, flexShrink: 0, boxSizing: "border-box" }}>
      <div style={{ width: "100%", height: "100%", borderRadius: size, backgroundColor: c.ink, display: "grid", placeItems: "center" }}>
        <Icon n={icon} size={size * 0.46} color={c.tint} />
      </div>
    </div>
  );
};

const Profile: React.FC = () => {
  const { c, s } = use();
  const f = useCurrentFrame();
  const h = str(s.visual, "handle");
  const name = typed(h, f, 0.15);
  const btn = str(s.visual, "button");
  return (
    <div style={{ display: "grid", gap: 26, width: "100%" }}>
      <Pop at={0}>
        <Card>
          <div style={{ display: "flex", gap: 34, alignItems: "center" }}>
            <Avatar size={160} />
            <div>
              <div style={{ fontFamily: head, fontWeight: 800, fontSize: 56, color: c.text, minHeight: 64 }}>
                {name}
                <span style={{ color: c.accent, opacity: f % 20 < 10 ? 1 : 0 }}>|</span>
              </div>
              <div style={{ fontFamily: body, fontWeight: 600, fontSize: 40, color: c.mute }}>{str(s.visual, "category")}</div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 20, marginTop: 30 }}>
            {["Follow", "Message"].map((t, i) => (
              <div key={t} style={{ flex: 1, textAlign: "center", padding: "16px 0", borderRadius: 20, fontFamily: body, fontWeight: 700, fontSize: 38, backgroundColor: i ? `${c.accent}1f` : c.accent, color: i ? c.text : c.onAccent }}>{t}</div>
            ))}
          </div>
        </Card>
      </Pop>
      {list(s.visual, "steps").map((st, i) => (
        <Pop key={i} at={s.reveal.steps[i]}>
          <Card style={{ padding: "26px 34px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 22, flexWrap: "wrap" }}>
              <Tile n={st.icon} size={76} solid />
              <div style={{ fontFamily: head, fontWeight: 800, fontSize: 46, color: c.text }}>{st.label}</div>
              {(st.chips ?? []).map((t) => (
                <div key={t} style={{ padding: "10px 28px", borderRadius: 50, backgroundColor: `${c.accent}22`, fontFamily: body, fontWeight: 700, fontSize: 38, color: c.accent }}>{t}</div>
              ))}
            </div>
          </Card>
        </Pop>
      ))}
      {btn ? (
        <Pop at={Math.max(0.6, s.seconds - 1.1)} from="scale">
          <div style={{ backgroundColor: c.tint, color: c.ink, borderRadius: 34, padding: "30px 0", textAlign: "center", fontFamily: head, fontWeight: 800, fontSize: 54 }}>{btn}</div>
        </Pop>
      ) : null}
    </div>
  );
};

const Browser: React.FC = () => {
  const { c, s } = use();
  const f = useCurrentFrame();
  const photo = usePhoto();
  const id = str(s.visual, "photo");
  const toast = str(s.visual, "toast");
  return (
    <Pop at={0} from="scale" style={{ width: "100%", position: "relative" }}>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "26px 34px", borderBottom: `2px solid ${c.line}` }}>
          {["#e8695f", "#f2c14e", "#5fc98a"].map((x) => (
            <div key={x} style={{ width: 24, height: 24, borderRadius: 24, backgroundColor: x }} />
          ))}
          <div style={{ marginLeft: 16, flex: 1, backgroundColor: `${c.accent}1a`, borderRadius: 30, padding: "12px 30px", minHeight: 46, fontFamily: body, fontWeight: 600, fontSize: 34, color: c.mute }}>{typed(str(s.visual, "url"), f, 0.1, 26)}</div>
        </div>
        <div style={{ position: "relative", height: 380, overflow: "hidden", background: `linear-gradient(135deg, ${c.accent}55, ${c.tint}44)` }}>
          {id ? <Img src={photo(id)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1.05 + f * 0.0012})` }} /> : null}
          <AbsoluteFill style={{ background: `linear-gradient(transparent 20%, ${c.ink}e6)` }} />
          <div style={{ position: "absolute", left: 40, right: 40, bottom: 30, fontFamily: serif, fontSize: 80, lineHeight: 1, color: "#f7f5ef" }}>{str(s.visual, "headline")}</div>
        </div>
        <div style={{ padding: 34, display: "grid", gap: 22 }}>
          {list(s.visual, "rows").map((r, i) => (
            <Pop key={i} at={s.reveal.rows[i]}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", border: `2px solid ${c.line}`, borderRadius: 26, padding: "20px 32px" }}>
                <div>
                  <div style={{ fontFamily: head, fontWeight: 800, fontSize: 46, color: c.text }}>{r.title}</div>
                  <div style={{ fontFamily: body, fontWeight: 600, fontSize: 36, color: c.mute }}>{r.sub}</div>
                </div>
                <Icon n="check" size={54} color={c.accent} w={3} />
              </div>
            </Pop>
          ))}
        </div>
      </Card>
      {toast ? (
        <Pop at={Math.max(0.8, s.seconds - 1.2)} from="scale" style={{ position: "absolute", left: 60, right: 60, bottom: -70 }}>
          <div style={{ backgroundColor: "#1fae64", borderRadius: 32, padding: "32px 0", display: "flex", justifyContent: "center", gap: 20, alignItems: "center", fontFamily: head, fontWeight: 800, fontSize: 50, color: "#fff", boxShadow: "0 20px 60px #0006" }}>
            <Icon n="check" size={54} color="#fff" w={3} />
            {toast}
          </div>
        </Pop>
      ) : null}
    </Pop>
  );
};

const Highlights: React.FC = () => {
  const { c, s } = use();
  const items = list(s.visual, "items");
  return (
    <div style={{ width: "100%" }}>
      <Pop at={0} style={{ display: "flex", alignItems: "center", gap: 30, justifyContent: "center", marginBottom: 60 }}>
        <Avatar size={130} />
        <div style={{ fontFamily: head, fontWeight: 800, fontSize: 54, color: c.text }}>{str(s.visual, "handle")}</div>
      </Pop>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: "50px 40px" }}>
        {items.map((it, i) => (
          <Pop key={i} at={s.reveal.items[i]} from="scale" style={{ width: items.length === 4 ? 380 : 270, textAlign: "center" }}>
            <div style={{ width: 230, height: 230, margin: "0 auto", boxSizing: "border-box", borderRadius: 230, border: `7px solid ${i % 2 ? c.accent : c.tint}`, backgroundColor: c.card, display: "grid", placeItems: "center", boxShadow: `0 0 70px ${i % 2 ? c.accent : c.tint}44` }}>
              <Icon n={it.icon} size={104} color={c.text} w={1.7} />
            </div>
            <div style={{ marginTop: 22, fontFamily: head, fontWeight: 800, fontSize: 44, color: c.text }}>{it.label}</div>
          </Pop>
        ))}
      </div>
    </div>
  );
};

const GridPlan: React.FC = () => {
  const { c, s } = use();
  const f = useCurrentFrame();
  const legend = list(s.visual, "legend");
  const colors = [c.tint, "#5fc98a", "#7db3ff"];
  const at = s.reveal.legend;
  const order = [0, 1, 2, 2, 0, 1, 1, 2, 0].map((x) => x % legend.length);
  return (
    <div style={{ width: "100%" }}>
      <Pop at={0} from="scale">
        <Card style={{ padding: 30 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 24, marginBottom: 26 }}>
            <Avatar size={90} />
            <div style={{ fontFamily: head, fontWeight: 800, fontSize: 46, color: c.text }}>{str(s.visual, "handle")}</div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16 }}>
            {order.map((k, i) => {
              const seq = order.slice(0, i).filter((x) => x === k).length;
              const t = interpolate(f - (at[k] + seq * 0.12) * FPS, [0, 8], [0, 1], { ...clamp, easing: out });
              return (
                <div key={i} style={{ height: 206, borderRadius: 22, backgroundColor: `${c.mute}1c`, overflow: "hidden" }}>
                  <div style={{ width: "100%", height: "100%", opacity: t, transform: `scale(${0.7 + 0.3 * t})`, background: `linear-gradient(150deg, ${colors[k]}, ${colors[k]}99)`, display: "grid", placeItems: "center" }}>
                    <Icon n={legend[k].icon} size={100} color={c.ink} w={2} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </Pop>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 18, justifyContent: "center", marginTop: 30 }}>
        {legend.map((l, i) => (
          <Pop key={i} at={at[i]} from="scale">
            <div style={{ display: "flex", alignItems: "center", gap: 16, padding: "14px 28px", borderRadius: 60, backgroundColor: c.card, border: `3px solid ${colors[i]}`, fontFamily: head, fontWeight: 800, fontSize: 38, color: c.text }}>
              <div style={{ width: 24, height: 24, borderRadius: 24, backgroundColor: colors[i] }} />
              {l.label}
            </div>
          </Pop>
        ))}
      </div>
    </div>
  );
};

const Chat: React.FC = () => {
  const { c, s } = use();
  const toast = str(s.visual, "toast");
  return (
    <Pop at={0} style={{ width: "100%" }}>
      <Card style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 26, padding: "28px 36px", backgroundColor: c.deep }}>
          <Avatar size={96} />
          <div style={{ fontFamily: head, fontWeight: 800, fontSize: 46, color: "#fff" }}>{str(s.visual, "title")}</div>
        </div>
        <div style={{ padding: 36, display: "grid", gap: 26, minHeight: 560, alignContent: "start" }}>
          {list(s.visual, "messages").map((m, i) => {
            const us = m.from === "us";
            return (
              <Pop key={i} at={s.reveal.messages[i]} from={us ? "right" : "left"} style={{ justifySelf: us ? "end" : "start", maxWidth: "82%" }}>
                <div style={{ padding: "28px 36px", borderRadius: 36, borderBottomRightRadius: us ? 8 : 36, borderBottomLeftRadius: us ? 36 : 8, backgroundColor: us ? c.accent : `${c.mute}2e`, color: us ? c.onAccent : c.text, fontFamily: body, fontWeight: 700, fontSize: 46, lineHeight: 1.25 }}>{m.text}</div>
              </Pop>
            );
          })}
          {toast ? (
            <Pop at={Math.max(0.8, s.seconds - 1.1)} from="scale">
              <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 18, borderRadius: 30, padding: "28px 0", backgroundColor: c.tint, color: c.ink, fontFamily: head, fontWeight: 800, fontSize: 48 }}>
                <Icon n="calendar" size={52} color={c.ink} w={2.4} />
                {toast}
              </div>
            </Pop>
          ) : null}
        </div>
      </Card>
    </Pop>
  );
};

const Search: React.FC = () => {
  const { c, s } = use();
  const f = useCurrentFrame();
  return (
    <div style={{ width: "100%", display: "grid", gap: 28 }}>
      <Pop at={0}>
        <div style={{ display: "flex", alignItems: "center", gap: 26, padding: "34px 44px", borderRadius: 80, backgroundColor: c.card, border: `4px solid ${c.accent}`, boxShadow: `0 0 80px ${c.accent}33` }}>
          <Icon n="search" size={60} color={c.accent} w={2.6} />
          <div style={{ fontFamily: body, fontWeight: 700, fontSize: 52, color: c.text }}>
            {typed(str(s.visual, "query"), f, 0.2, 20)}
            <span style={{ color: c.accent }}>|</span>
          </div>
        </div>
      </Pop>
      {list(s.visual, "results").map((r, i) => (
        <Pop key={i} at={s.reveal.results[i]}>
          <Card style={{ display: "flex", alignItems: "center", gap: 34, border: i ? `2px solid ${c.line}` : `5px solid ${c.tint}`, opacity: i ? 0.6 : 1 }}>
            <Tile n="pin" size={110} solid={!i} />
            <div>
              <div style={{ fontFamily: head, fontWeight: 800, fontSize: 52, color: c.text }}>{r.title}</div>
              <div style={{ fontFamily: body, fontWeight: 600, fontSize: 40, color: c.mute, marginTop: 6 }}>{r.sub}</div>
            </div>
          </Card>
        </Pop>
      ))}
    </div>
  );
};

const Phone: React.FC = () => {
  const { c, s } = use();
  const f = useCurrentFrame();
  const photo = usePhoto();
  const id = str(s.visual, "photo");
  return (
    <div style={{ display: "flex", gap: 50, alignItems: "center", width: "100%", justifyContent: "center" }}>
      <Pop at={0} from="left" style={{ flexShrink: 0 }}>
        <div style={{ width: 500, height: 930, borderRadius: 64, border: "12px solid #2c4637", overflow: "hidden", position: "relative", background: `linear-gradient(160deg, ${c.deep}, ${c.ink})` }}>
          {id ? <Img src={photo(id)} style={{ width: "100%", height: "100%", objectFit: "cover", transform: `scale(${1.1 + f * 0.0015})` }} /> : null}
          <AbsoluteFill style={{ background: `linear-gradient(${c.ink}aa, transparent 45%, ${c.ink}d9)` }} />
          <div style={{ position: "absolute", left: 34, right: 34, top: 110, fontFamily: head, fontWeight: 900, fontSize: 62, lineHeight: 1.1, color: "#fff", textShadow: "0 4px 24px #000" }}>{str(s.visual, "hook")}</div>
          <div style={{ position: "absolute", left: 34, right: 34, bottom: 54, height: 12, borderRadius: 12, backgroundColor: "#ffffff44" }}>
            <div style={{ height: 12, borderRadius: 12, width: `${interpolate(f, [0, s.seconds * FPS], [4, 100], clamp)}%`, backgroundColor: c.tint }} />
          </div>
        </div>
      </Pop>
      <div style={{ display: "grid", gap: 60, width: 370 }}>
        {list(s.visual, "marks").map((m, i) => (
          <Pop key={i} at={s.reveal.marks[i]} from="right" style={{ display: "flex", gap: 24, alignItems: "center" }}>
            <div style={{ width: 84, height: 84, borderRadius: 84, flexShrink: 0, backgroundColor: c.accent, color: c.onAccent, display: "grid", placeItems: "center", fontFamily: head, fontWeight: 800, fontSize: 46 }}>{i + 1}</div>
            <div style={{ fontFamily: head, fontWeight: 800, fontSize: 50, lineHeight: 1.1, color: c.text }}>{m.label}</div>
          </Pop>
        ))}
      </div>
    </div>
  );
};

const Versus: React.FC = () => {
  const { c, s } = use();
  const col = (k: "left" | "right") => {
    const good = k === "right";
    return (
      <Card style={{ flex: 1, padding: "40px 30px", display: "grid", gap: 54, alignContent: "start", minHeight: 760, boxSizing: "border-box", border: good ? `5px solid ${c.accent}` : `2px solid ${c.line}` }}>
        <div style={{ width: 110, height: 110, borderRadius: 110, margin: "0 auto", display: "grid", placeItems: "center", backgroundColor: good ? c.accent : "#d8564d" }}>
          {good ? (
            <Icon n="check" size={64} color={c.onAccent} w={3.2} />
          ) : (
            <svg width={56} height={56} viewBox="0 0 24 24" stroke="#fff" strokeWidth={3.6} strokeLinecap="round">
              <path d="M5 5l14 14M19 5 5 19" />
            </svg>
          )}
        </div>
        {(s.visual[k] as string[]).map((t, i) => (
          <Pop key={t} at={s.reveal[k][i]} from={good ? "right" : "left"} style={{ textAlign: "center", fontFamily: head, fontWeight: 800, fontSize: 56, lineHeight: 1.15, color: good ? c.text : c.mute, textDecoration: good ? undefined : "line-through", textDecorationColor: "#d8564d", textDecorationThickness: 5 }}>
            {t}
          </Pop>
        ))}
      </Card>
    );
  };
  return (
    <div style={{ display: "flex", gap: 30, width: "100%" }}>
      {col("left")}
      {col("right")}
    </div>
  );
};

const Cta: React.FC = () => {
  const { c, s } = use();
  const f = useCurrentFrame();
  const word = str(s.visual, "word");
  const t = typed(word, f, 0.5, 9);
  const done = t.length >= word.length;
  const press = spring({ frame: f - (0.5 + word.length / 9) * FPS, fps: FPS, config: { damping: 9, stiffness: 180 } });
  return (
    <div style={{ width: "100%", display: "grid", gap: 50, justifyItems: "center" }}>
      <Pop at={0} from="scale" style={{ width: "100%" }}>
        <div style={{ padding: "60px 30px", borderRadius: 50, textAlign: "center", border: `5px solid ${c.accent}`, backgroundColor: `${c.accent}14`, boxShadow: `0 0 ${100 + 40 * Math.sin(f / 6)}px ${c.accent}44` }}>
          <div style={{ fontFamily: body, fontWeight: 700, fontSize: 48, color: c.mute }}>Comment karo</div>
          <div style={{ fontFamily: head, fontWeight: 900, fontSize: Math.min(210, 1150 / word.length), lineHeight: 1.15, letterSpacing: "-0.02em", color: c.tint, minHeight: 200 }}>
            {t}
            <span style={{ color: c.accent, opacity: f % 18 < 9 ? 1 : 0 }}>|</span>
          </div>
        </div>
      </Pop>
      <div style={{ transform: `scale(${done ? 0.85 + 0.15 * press : 0.85})`, opacity: done ? 1 : 0.35, display: "flex", alignItems: "center", gap: 24, padding: "32px 70px", borderRadius: 80, backgroundColor: c.accent, color: c.onAccent, fontFamily: head, fontWeight: 800, fontSize: 56 }}>
        <Icon n="send" size={60} color={c.onAccent} w={2.4} />
        Post
      </div>
      <div style={{ fontFamily: body, fontWeight: 700, fontSize: 48, color: c.text, textAlign: "center" }}>{str(s.visual, "note")}</div>
    </div>
  );
};

const End: React.FC = () => {
  const { c, p } = use();
  const f = useCurrentFrame();
  const bars = [
    [0, 93, 32],
    [32, 83, 42],
    [63, 55, 70],
    [96, 30, 95],
  ];
  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
      <svg viewBox="-2 0 124 125" style={{ position: "absolute", bottom: -20, width: 1080, opacity: 0.5 }}>
        {bars.map(([x, y, h], i) => {
          const k = spring({ frame: f - i * 4, fps: FPS, config: { damping: 16, stiffness: 120 } });
          return <rect key={i} x={x} y={y + h * (1 - k)} width={21} height={h * k} fill={c.deep} />;
        })}
        <path d="M7 74C46 70 76 48 96 10" fill="none" stroke={c.deep} strokeWidth={4.6} pathLength={1} strokeDasharray={1} strokeDashoffset={interpolate(f, [12, 30], [1, 0], { ...clamp, easing: out })} />
        <path d="M80 19 97 8l3 20" fill="none" stroke={c.deep} strokeWidth={4.6} strokeLinecap="round" strokeLinejoin="round" opacity={f > 27 ? 1 : 0} />
      </svg>
      <div style={{ position: "absolute", top: 330, display: "grid", justifyItems: "center", gap: 40 }}>
        <Pop at={0.1} from="scale">
          <Logo width={860} color={c.text} />
        </Pop>
        <Pop at={0.4} style={{ fontFamily: head, fontWeight: 900, fontSize: 58, color: c.text, letterSpacing: "-0.02em" }}>{p.brand.endLine ?? "Brands people stop scrolling for."}</Pop>
        <Pop at={0.7} style={{ fontFamily: body, fontWeight: 700, fontSize: 64, color: c.accent }}>{p.brand.handle}</Pop>
      </div>
    </AbsoluteFill>
  );
};

const visuals: Record<string, React.FC> = { stack: Stack, profile: Profile, browser: Browser, highlights: Highlights, grid: GridPlan, chat: Chat, search: Search, phone: Phone, versus: Versus, cta: Cta };

const SceneView: React.FC = () => {
  const { s, c } = use();
  const f = useCurrentFrame();
  const type = s.visual.type;
  const V = visuals[type];
  const inn = s.start === 0 ? 1 : interpolate(f, [0, 9], [0, 1], { ...clamp, easing: out });
  const last = type === "end";
  const leave = last ? 0 : interpolate(f, [s.seconds * FPS - 5, s.seconds * FPS], [0, 1], clamp);
  return (
    <AbsoluteFill>
      <Back theme={s.theme} />
      <AbsoluteFill style={{ transform: `scale(${1.1 - 0.1 * inn + f * 0.00022 + leave * 0.04})`, filter: `blur(${(1 - inn) * 18 + leave * 8}px)` }}>
        {type === "hook" ? <Hook /> : null}
        {last ? <End /> : null}
        {V ? (
          <>
            <Caption />
            <div style={{ position: "absolute", left: 75, right: 75, top: 560, height: 1030, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <V />
            </div>
          </>
        ) : null}
      </AbsoluteFill>
      {!last ? (
        <div style={{ position: "absolute", top: 120, left: 0, right: 0, display: "flex", justifyContent: "center" }}>
          <Logo width={290} color={c.text} />
        </div>
      ) : null}
    </AbsoluteFill>
  );
};

const Reel: React.FC<Props> = (p) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ backgroundColor: { ...palette.dark, ...p.brand.palette?.dark }.bg }}>
      {p.scenes.map((s, i) => (
        <Sequence key={i} name={`${i + 1} ${s.visual.type}`} from={Math.round(s.start * FPS)} durationInFrames={Math.round(s.seconds * FPS)}>
          <Ctx.Provider value={{ c: { ...palette[s.theme], ...p.brand.palette?.[s.theme], tint: p.tint }, s, p }}>
            <SceneView />
          </Ctx.Provider>
        </Sequence>
      ))}
      <div style={{ position: "absolute", top: 0, left: 0, height: 10, width: `${(100 * f) / (p.total * FPS)}%`, backgroundColor: p.tint }} />
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
    </AbsoluteFill>
  );
};

const meta: CalculateMetadataFunction<Props> = ({ props }) => ({ durationInFrames: Math.max(30, Math.round(props.total * FPS)) });

const placeholder: Props = {
  brand: { slug: "scalae", handle: "@scalae.in", tagline: "Scroll. Stop. Scale.", logo: "logo.png", media: {} },
  scenes: [],
  audio: "",
  tint: "#f2c14e",
  total: 2,
};

export const ExplainerReel = () => <Composition id="ExplainerReel" component={Reel} durationInFrames={60} fps={FPS} width={1080} height={1920} calculateMetadata={meta} defaultProps={placeholder} />;
