# Agent POV reel

An AI agent does a task on screen (types the request, scans shop listings, skips or picks them) while one voice (Viraj) explains what it means for businesses. Dark BrandZen look, saffron accent, karaoke captions at y 1360. Built with `node engine/scripts/make-agent.mjs reels/<name>.json`, composition `AgentPov` (engine/src/AgentPov.tsx). First used for Meta Muse (2026-12-20).

Spec: `series` (top tag, max 26 chars), `beats` with `say` (voice, Devanagari for Hindi) / `text` (Roman, same word count, max 16), optional `scene`; end with `cta` (word max 8, note) and `end`.
Boards (a scene stays until a later line brings a new one; item `on` = word index when it appears):
hook {big}, news {tag, right, title, lines[1-4]}, chips {title, right, items[2-6], note}, task {who, prompt, status}, scan {items[2-4]: name, note, ok}, pick {name, sub, lines[0-4]}, check {title, right, items[2-5]}, big {big, text}. `*word*` = saffron.
Task, scan and pick panels carry an EXAMPLE tag: use them for illustrations, never as claims about how a platform ranks.
