# Reel style: site tour

Real footage of a website: a headless browser (engine/scripts/capture-site.mjs, puppeteer-core plus Remotion's chrome-headless-shell) opens the site at phone size (390x780 @2x) or desktop size (1440x900), scrolls with easing, clicks things on cue and saves one JPEG per video frame. engine/src/SiteTour.tsx shows the frames inside a phone or a desktop browser window, with a section label, karaoke captions and a tap ripple at each click. Built by `engine/scripts/make-sitetour.mjs`. Worked example: `engine/reels/brandzen-site-tour.json` (brandzen.in launch).

Top level: `brand`, `format: "sitetour"`, `site` (https URL), `url` (shown in the browser bar and CTA). Beats: hook, scenes, cta (`word`, `note`), end. Each hook/scene beat has `label` (max 24) and `shot`:
- `device`: phone (default) or desktop.
- `path`: page path (default "/").
- `at`: CSS selector (e.g. "#services") or a y position in px; `offset` px.
- `scroll`: px scrolled over the beat (eased).
- `theme`: "dark" (default) or "light" (sets data-theme / bz-theme).
- `clicks`: [{ target, on }]; target is a CSS selector or "text=Start of the button text"; on is the word index in the line.

Shots are cached in engine/public/tour/<reel>/ by their settings; change a shot to capture it again. Use it for website launches, client site showcases (with permission) and product walkthroughs. Never type into forms or submit them.
