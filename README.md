# BrandZen autopilot

Daily Instagram posts for [@brandzen4u](https://www.instagram.com/brandzen4u/), run entirely on GitHub Actions: no laptop needed.

| Time (India) | Workflow | What it does |
|---|---|---|
| 6:00 PM | `make` | Claude Code scouts marketing trends (last 10 days), writes and renders today's post (a reel every day), a reviewer agent checks it, and it is queued. Media is served on GitHub Pages. Telegram gets a preview. |
| 8:00 PM | `publish` | Posts the queued post through the Instagram API if the reviewer passed it. Telegram gets the link. |
| any time | `hold` | Stops (or releases) a queued post. Run it from the GitHub app. |
| 1st and 15th | `refresh-token` | Keeps the 60-day Instagram token alive. |
| manual | `engine-test` | Renders a sample reel and carousel with no secrets. |

GitHub may start scheduled runs 5 to 30 minutes late.

## Secrets (Settings > Secrets and variables > Actions)

| Secret | Used for |
|---|---|
| `CLAUDE_CODE_OAUTH_TOKEN` | Claude Code in `make` (from `claude setup-token`) |
| `ELEVENLABS_API_KEY` | Viraj voice for reels (without it, a free voice is used) |
| `IG_ACCESS_TOKEN` | Instagram API with Instagram Login, long-lived token for @brandzen4u |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | phone notifications |
| `GH_PAT` (optional) | lets `refresh-token` save the refreshed token |

Each workflow skips quietly while its secret is missing.

## Layout

- `brand/`: config (rotation, pillars, hashtags), `log.md`, carousel generator, logo, `queue/<date>/` (post.json, caption, spec; media is not committed)
- `brand/hooks.json`: approved raw footage clips that open the reels; the videos are on the `hook-clips` branch (docs/hook-clips.md)
- `engine/`: Remotion explainer-reel engine with the BrandZen brand kit
- `brand/formats.json`: trending reel formats and edits with dated sources, refreshed by the format scout every run; each names the reel style that builds it
- `engine/scripts/make-zoom.py`, `make-desk.py`: research-led reel styles in Python (Pillow, numpy, ffmpeg): a looping infinite zoom (docs/reel-zoom.md) and paper-desk stop motion (docs/reel-desk.md). Voice: ElevenLabs eleven_v4 in one take with delivery tags; music: an instrumental made for each reel by Eleven Music, with the synth bed as fallback
- `.claude/`: the trend-scout, format-scout, reviewer and voice-checker agents and the daily skill. The format scout reads this fortnight's reel trends and edit styles (India first) so each reel rides a current format, not a template. Every reel goes through two checkers: `brandzen-reviewer` (post) and `brandzen-voice-checker` (voice only: repeated words, pauses, robotic delivery, pronunciation, measured by `engine/scripts/voice_check.py`). `publish` holds a reel without a voice PASS unless you reply "post" on Telegram.
- `scripts/`: publish (Instagram API), notify (Telegram), stage-media (Pages), hold, refresh-token
