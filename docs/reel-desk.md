# Reel style: desk (paper desk, stop motion)

A top-down desk on a green cutting mat. Paper objects slide in frame by frame (12 steps a second with a little jitter):
a receipt that prints in time with the voice, a phone chat, a note card where a line gets crossed out and a better one
stamped in, stickers, stamps, and a taped CTA card. Sticker captions. Rides the paper-desk and stop-motion looks and the
"honest out-of-office reply" format (brand/formats.json). Built by `engine/scripts/make-desk.py` (Pillow + numpy +
ffmpeg). Worked example: `engine/reels/brandzen-nye-bill.json`.

Use it for numbers from the news (on a receipt, with the source printed on it), a before/after of a message, an offer or
a reply, or a comparison (stickers). 30 to 45 s. It can open on a hook clip like the other styles.

## Spec

Top level: `brand`, `format: "desk"`, `topic`, `trend`, `sources`, `music`, `hook` ([line 1, line 2]: line 2 gets the
saffron band), `lines` (same as docs/reel-zoom.md: say, text, tag, nocap), `props`.

`props` (in order; `at` = word where the object arrives; word numbers count all `say` words from 0):
- `receipt`: title, subtitle, rows [{label, sub, value, on}] (up to 3; each prints at its word), circle (row index to ring in red), circleOn, question, footer [source lines]. When the next beat is a chat, the receipt moves aside and stays.
- `chat`: title, messages [{from: them|us, text, time, on, gap?}] (up to 3), stamp {text, on, color}. Stays while a `stickers` beat plays.
- `stickers`: items [{text, color: red|green|saffron|blue|ink, on}] (up to 3).
- `card`: title, sub, struck {label, lines [2], on} (crossed out at `on`), keep {label, lines [3], button, on}, reply {text, on}, stamp {text, on, color}.
- `cta`: word, offer, on (when the comment word appears).

## Commands (from engine/)

- Preview: `python3 -I scripts/make-desk.py reels/<file>.json --preview`
- Render: `REEL_OUT_DIR=../brand/queue/<date> python3 -I scripts/make-desk.py reels/<file>.json`

Rules: a number on the receipt needs a dated source in `sources` and a short source line in `footer`; chats and replies
are examples and the caption says so; generic chat colours, never a real app's logo.
