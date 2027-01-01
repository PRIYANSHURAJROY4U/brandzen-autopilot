# Reel style: zoom (infinite zoom through nested worlds)

One continuous camera move, no cuts. Each world holds a 9:16 portal (a shop door, a story tile, a phone screen) that
contains the next world; the camera pushes through it. The end card holds a polaroid of the first world, so the last
frame matches the first and the reel loops. Rides the "photo inside a photo" trend (brand/formats.json). Built by
`engine/scripts/make-zoom.py` (Pillow + numpy + ffmpeg, no Remotion). Worked example: `engine/reels/brandzen-new-year-raasta.json`.

Use it for then-and-now stories, one customer's journey, "how it used to be vs now". Three to four worlds and an end
card, 30 to 45 s. It does not open on a hook clip: a clip in front would break the loop (put the reason in post.json
`hookClipNote`).

## Spec

Top level: `brand`, `format: "zoom"`, `topic`, `trend` (the format it rides), `sources`, `music` (a prompt for an
instrumental made for this reel; leave out to use the synth bed), `hook` (2 or 3 short lines, shown on the first frame
and again on the loop frame; first line white, rest saffron), `lines`, `worlds`.

`lines`: `{ "say", "text", "tag"?, "nocap"? }`. `say` is Devanagari as the voice should read it (docs/reel-format.md
rules). `text` is the Roman caption, same number of words; `*word*` is saffron; `-` is a word with no caption (a year the
picture already shows). `tag` is a delivery direction for eleven_v4, one word or a list: curious, warmly, softly,
confident, happy, sighs, pause. Tags are never spoken and never go inside `say`. `nocap` skips captions for a line the
screen already shows (the CTA). Line 1 is the hook.

Word numbers (`on`, `leave`, `from`, `to`) count the words of all `say` lines from 0.

`worlds` (in order; the last must be `end`):
- `shop` (old print look, film grain): title (the big year or word), subtitle, sign, signSub, door, note {lines [2], by, on}, leave.
- `page` (early smartphone page): title, subtitle, page, pageSub, tile (text on the portal story tile), post, toasts [{text, on}] (up to 2), leave.
- `ask` (modern phone assistant, dark BrandZen look): title, subtitle, appTitle, appSub, query {text, from, to} (types in over those words), answers {title, items [3], sub, on}, missing {text, on, stamp, stampOn}, leave.
- `lesson` (cream): steps [{on, title [2 lines], accent?, screen}], glowOn, leave. Screens: `box` {label, sub}; `map` {shop, customer}; `rows` {query, title, items [3, the first is the hero], sub, note [2 lines]}.
- `end`: title, big, polaroid, offer, offerOn, word, wordOn, confettiOn.

`leave` is the word where the next world should be on screen (the zoom lands on it).

## Commands (from engine/)

- Preview: `python3 -I scripts/make-zoom.py reels/<file>.json --preview` (voices once, then writes engine/out/<name>/check.png).
- Render: `REEL_OUT_DIR=../brand/queue/<date> python3 -I scripts/make-zoom.py reels/<file>.json` (about 3 to 6 minutes).
- It writes engine/out/<name>/voice.wav and voice-meta.json for the voice checker, and audio-meta.json (voice engine and music source).

Rules: placeholder names only (no real shop), no invented numbers, flat upright devices, every world readable with the sound off.
