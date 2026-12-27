# Hook clips: reels open on real footage

Every reel style can open on a 5 to 7 second footage clip from the owner's hook library. The clip plays raw: only the footage and its sound, with no text, logo, voice or music. The reel starts right after it (owner, 2026-12-25).

- **List:** `brand/hooks.json`, only clips the owner approved. It is a copy of the approved entries in claude-hq `video-studio/hooks/hooks.json`.
- **Videos:** `<id>.mp4` on the `hook-clips` branch, so the 5-minute Telegram check does not download them. `make` puts them in `hook-clips/`.
- **Choosing:** `node scripts/hook-clip.mjs list <date>` shows the clips BrandZen has not used. A clip is used once; if its post is held, it becomes free again.
- **Joining:** `node scripts/hook-clip.mjs open <id> <date>` puts the clip in front of `brand/queue/<date>/body.mp4`.
- **Cover:** the profile cover is taken 2.5 s after the clip ends, where the first line is on screen.
- **None left:** the reel opens the usual way. The Telegram message says how many unused clips remain.

## Add a clip

1. The owner approves it. It must be 1080x1920, 5 to 7 s, with sound and nothing written on it, and free to use commercially.
2. Commit `<id>.mp4` to the `hook-clips` branch.
3. Add its entry to `brand/hooks.json` on `main`, with the same fields as the others.

To run locally: `git worktree add hook-clips hook-clips`.
