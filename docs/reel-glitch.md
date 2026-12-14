# Reel style: glitch news (incident log)

For platform news that just happened: outages, algorithm or policy changes, ad-account bans, price or feature changes. The screen itself glitches (RGB split, slices, scanlines), a terminal-style status board flips red or green, dashboards fail, and the story turns on ONE insight. No numbered list. Built by `engine/scripts/make-glitch.mjs`, drawn by `engine/src/GlitchNews.tsx`. Worked example: `engine/reels/brandzen-meta-outage.json`.

Story shape (38 to 45 s): hook (the loss, max 10 words) -> when (clock) -> what broke (status, dashboard) -> the twist the news missed (question / blackout) -> the mistake people make (big statement) -> what to do (one line) -> how it ended (restore) -> the real lesson (big statement) -> cta -> end.

Top level: `brand`, `format: "glitch"`, `tag` (e.g. "INCIDENT LOG · MON 14 DEC"), `topic`, `sources` (every fact needs one). Beats: `kind` hook | (scene) | cta | end; `say` (Devanagari for Hindi), `text` (same word count, max 12), optional `hold`, optional `scene`. A beat without a scene is a big kinetic statement.

Scenes (`on` = word index, counting from 0):
- `error`: label ("Something went wrong").
- `clock`: time ("9:20 AM"), note, apps [{name, on}] 1 to 3; tiles flip red.
- `status` / `restore`: title, rows [{name, state, on}] 2 to 4; rows flip red (status) or green (restore).
- `dashboard`: title, tiles [{label, on}] 2 to 4; each spinner fails.
- `question`: label, note; a giant "?" for what is unknown.
- `blackout`: label; the dashboard goes dark while a pulse keeps running.

Rules: only facts with sources; when reports disagree on numbers, leave the numbers out; say what is unknown instead of guessing; generic tiles, never real app logos.
