---
name: brandzen-daily
description: Make today's BrandZen (@brandzen4u) Instagram post (reel, carousel or question by weekday) from a trending angle, have it reviewed, and queue it for the 8 PM publish. Used by the GitHub Actions "make" workflow.
---

# BrandZen daily post (cloud): make, review, queue

You run inside GitHub Actions on Linux, from the repo root. One post per day. You make and review it; the `publish` workflow posts it at 8 PM through the Instagram API. Never post, never run git, never print secrets or environment variables.

Paths (repo-relative): `brand/config.json`, `brand/log.md`, `brand/queue/<date>/`, `brand/tools/make-carousel.mjs`, reel engine `engine/`, brand kit `engine/public/brands/brandzen/brand.json` (obey `neverSay`; voice is Viraj, set there, so never set `voice` in a reel spec), reel writing rules `docs/reel-format.md`.

## Steps

1. **Today.** You are given the date (India time) and weekday. Format = `brand/config.json` rotation for the weekday (reel / carousel / question). Folder `Q = brand/queue/<date>`. If `Q/post.json` exists with status `ready`, `awaiting-approval`, `held` or `posted`, stop and say so. Rows in `brand/log.md` for today without a `Q/post.json` here are posts the laptop makes and posts itself: never rebuild them, make a fresh post on a different topic. If it has status `rebuild`, a post was planned on the laptop: skip the scout, re-render it from `Q/spec.json` (carousel or question) or the reel spec it names, keep its topic, caption and sources, then review and queue it as usual.
2. **Scout.** Run the `brandzen-trend-scout` agent with today's date, the format and the last 15 rows of `brand/log.md`. Take angle 1 unless it repeats a logged topic or does not fit the format; then take the next. If the scout fails, pick a fresh evergreen angle from the config pillars that is not in the log, and note it.
3. **Make** in `Q` (create it):
   - **reel**: follow `docs/reel-format.md` with `"brand": "brandzen"` and a tint that suits the topic. Write `engine/reels/brandzen-<slug>.json`, 8 to 11 scenes, 30 to 50 s. In `engine/`, preview with `node scripts/make-explainer.mjs reels/<file>.json --preview`, look at the printed `check.png`, fix and repeat, then render with `REEL_OUT_DIR=../brand/queue/<date> node scripts/make-explainer.mjs reels/<file>.json` (allow 15 minutes). If it prints VOICE FALLBACK, note it. Rename the MP4 in `Q` to `reel.mp4`, copy `engine/out/<name>/check.png` to `Q/check.png`. Make the upload copy in `Q`: `ffmpeg -y -loglevel error -i reel.mp4 -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p -c:a aac -b:a 128k -ar 48000 -movflags +faststart upload.mp4`.
   - **carousel**: write `Q/spec.json` for `brand/tools/make-carousel.mjs` (read its header for slide types and limits). 6 to 9 slides: `cover` with the hook, then the value slides (lists and steps get 3 to 4 items, so slides are not empty), then `cta` with one comment word. Run `node brand/tools/make-carousel.mjs brand/queue/<date>/spec.json brand/queue/<date>`. Exit 2 = spec errors, 3 = layout overflow: fix the spec and rerun. Look at `Q/check.png` and every slide; fix anything cramped, empty or cut off.
   - **question**: one `statement` slide: kicker "Question of the week" or similar, a sharp either/or or open question owners can answer in one word or number, and a lead telling them how to answer in the comments. Same command.
4. **Caption** (`Q/caption.txt`): line 1 is the hook; 3 to 8 short lines of value that match the post (count matches the points); the comment-word CTA, same word as the post; "Save this" or "Share with a founder friend" line; one line of plain search keywords; 4 to 8 hashtags including #BrandZen. Hinglish for reels, simple English otherwise. No phone, email, website, prices or client names.
5. **post.json** in `Q`:
   `{ "date", "type", "topic", "hook", "commentWord", "pillar", "why_now", "sources": [], "files": [file names inside Q in upload order: "slide-01.png", ... or "upload.mp4"], "caption": "<contents of caption.txt>", "voice": "Viraj" (reels), "status": "review" }`
6. **Review.** Run the `brandzen-reviewer` agent on `Q`. On FAIL, apply its fixes, re-render, update post.json and review once more. A second FAIL: set status `held`, add a log row with status `held`, and stop.
7. **Queue.** On PASS: set `"review": {verdict, score, notes}` in post.json and status `ready` if config mode is `auto`, else `awaiting-approval`. Add a row to `brand/log.md`: `| <date> | <type> | <hook> | <WORD> | ready | |`.

Finish with one line: type, hook, review score, and anything that went wrong (voice fallback, scout failure). The workflow sends the phone notification from post.json.

## Rules

- No invented numbers, results, prices, reviews or statistics; a number needs a source in `sources`. Mock-ups use placeholder names (your.brand, yourstore.example).
- Take ideas from trends, never another creator's words, visuals or audio.
- No SCALAE or SellandGrow client names or results.
- Do not install anything, do not change the rendering code unless a render is broken, never read `.env` files or print environment variables.
