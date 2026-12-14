// Capture real website footage for a site-tour reel: a headless browser opens the page at phone or desktop
// size, scrolls with easing and clicks things at given moments, and saves one JPEG per video frame (30 fps).
// Each shot is cached by its settings, so a re-render does not capture again.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const FPS = 30;
const DEVICES = {
  phone: { width: 390, height: 780, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
};
const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const findBrowser = (root) => {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(root, "node_modules", ".remotion", "chrome-headless-shell");
  for (const v of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    for (const [dir, exe] of [["win64/chrome-headless-shell-win64", "chrome-headless-shell.exe"], ["linux64/chrome-headless-shell-linux64", "chrome-headless-shell"]]) {
      const f = path.join(base, v, dir, exe);
      if (fs.existsSync(f)) return f;
    }
  }
  throw new Error("No headless Chrome found; run a Remotion render once, or set CHROME_PATH");
};

// shots: [{ device, path, at (css selector or y), offset, scroll, theme, clicks: [{ target, at (seconds) }], seconds }]
// target: css selector, or "text=Some button text". Returns [{ dir (relative to public/), count, taps: [{at, x, y}] }].
export async function captureSite({ root, site, name, shots }) {
  const browser = await puppeteer.launch({ executablePath: findBrowser(root), args: ["--hide-scrollbars", "--no-sandbox"] });
  const pages = {};
  const results = [];
  try {
    for (const [i, s] of shots.entries()) {
      const count = Math.max(1, Math.round(s.seconds * FPS));
      const key = crypto.createHash("sha1").update(JSON.stringify({ site, s: { ...s, seconds: undefined }, count })).digest("hex").slice(0, 10);
      const rel = `tour/${name}/${i}-${key}`;
      const dir = path.join(root, "public", rel);
      const meta = path.join(dir, "taps.json");
      if (fs.existsSync(meta)) {
        results.push({ dir: rel, count, taps: JSON.parse(fs.readFileSync(meta, "utf8")) });
        continue;
      }
      fs.mkdirSync(dir, { recursive: true });
      const dev = DEVICES[s.device ?? "phone"];
      const url = new URL(s.path ?? "/", site).href;
      let page = pages[s.device];
      if (!page) {
        page = pages[s.device] = await browser.newPage();
        await page.setViewport(dev);
      }
      if (page.url() !== url) {
        await page.goto(url, { waitUntil: "networkidle0", timeout: 60000 });
        await sleep(1500);
      }
      // Theme for this shot, then jump to the start point and let reveal animations finish.
      await page.evaluate((theme) => {
        document.documentElement.dataset.theme = theme;
        try { localStorage.setItem("bz-theme", theme); } catch {}
      }, s.theme ?? "dark");
      const startY = await page.evaluate((at, offset) => {
        const el = typeof at === "string" ? document.querySelector(at) : null;
        const y = el ? el.getBoundingClientRect().top + scrollY : Number(at ?? 0);
        return Math.max(0, y + (offset ?? 0));
      }, s.at ?? 0, s.offset ?? 0);
      // Walk down to the start in steps, so scroll-triggered sections on the way have revealed.
      const here = await page.evaluate(() => scrollY);
      for (let y = here; Math.abs(y - startY) > 1; ) {
        y = y < startY ? Math.min(startY, y + 500) : Math.max(startY, y - 2000);
        await page.evaluate((y) => window.scrollTo(0, y), y);
        await sleep(60);
      }
      await sleep(900);
      const clicks = [...(s.clicks ?? [])].sort((a, b) => a.at - b.at);
      const taps = [];
      for (let f = 0; f < count; f++) {
        const tt = f / FPS;
        const y = startY + (s.scroll ?? 0) * inOut(Math.min(1, f / Math.max(1, count - 1)));
        await page.evaluate((y) => window.scrollTo(0, y), Math.round(y));
        while (clicks.length && clicks[0].at <= tt) {
          const c = clicks.shift();
          const box = await page.evaluate((target) => {
            const el = target.startsWith("text=")
              ? [...document.querySelectorAll("button, a, summary, [role=button], li, h3")].find((e) => e.textContent.trim().startsWith(target.slice(5)))
              : document.querySelector(target);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            el.click();
            return { x: (r.left + Math.min(r.width / 2, 120)) / innerWidth, y: (r.top + r.height / 2) / innerHeight };
          }, c.target);
          if (!box) throw new Error(`Shot ${i + 1}: nothing to click for "${c.target}"`);
          taps.push({ at: tt, ...box });
        }
        await sleep(16);
        await page.screenshot({ path: path.join(dir, `f${String(f).padStart(4, "0")}.jpg`), type: "jpeg", quality: 88, optimizeForSpeed: true });
      }
      fs.writeFileSync(meta, JSON.stringify(taps));
      results.push({ dir: rel, count, taps });
      console.log(`Captured shot ${i + 1}/${shots.length} (${count} frames)`);
    }
  } finally {
    await browser.close();
  }
  return results;
}
