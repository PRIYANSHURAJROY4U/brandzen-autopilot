# Reel style: chat story (POV phone chat)

The whole reel plays inside one phone chat: messages arrive, ticks turn blue, the clock jumps ahead, a stamp slams down, then the fix is shown on the same screen. Word-by-word captions sit under the phone. Built by `engine/scripts/make-chatstory.mjs`, drawn by `engine/src/ChatStory.tsx`. Worked example: `engine/reels/brandzen-late-reply.json` (a late reply loses the customer; the other cafe's 3-step setup wins).

## When to use it

The topic can be told as a small story between a customer and a business (or owner and supplier, team, agency): a mistake that costs a sale, a better reply, a before and after. Typical: slow replies, no prices, weak follow-up, missed reviews, COD/RTO chats, booking, lead handling, WhatsApp and DM selling. Not for news, numbers-heavy or long-list topics: use the explainer for those.

## Story shape (35 to 45 s, 10 to 13 beats)

1. **Hook** (beat 1, kind `hook`, max 10 words): the loss or the twist first, a curiosity gap, never a greeting. "Ek late reply ne, aapka customer chheen liya."
2. **Setup** (2 to 3 beats): the customer's message, what went wrong (seen, no reply; price not shared; rude reply).
3. **Contrast** (2 to 3 beats): the better business, shown in a second chat (`switch`), wins the customer.
4. **Consequence** (1 to 2 beats): `jump` in time, the late or bad reply, a `stamp` ("CUSTOMER GAYA").
5. **Turn** (1 beat): one-line truth ("Dusra cafe smart nahi tha, uska setup smart tha.").
6. **Fix** (2 to 4 beats): numbered `tip` events, each pointing at something on screen (`pulse`, `compose`).
7. **CTA** (kind `cta`, `word`, optional `note`), then `{ "kind": "end" }`.

## Spec

Top level: `brand`, `format: "chatstory"`, `contacts` ({id: {name, sub, color}}, 1 to 3 chats, made-up names like "Aapka Cafe", never a real business), `start` (first chat id), `clock` ("7:02 PM"), optional `tint`.

Each beat: `say` (Hindi words in Devanagari, English in English, numbers spelled out, comment word in Devanagari as it sounds), `text` (Roman Hinglish captions, same word count as `say`, `*word*` to highlight, max 12 words), optional `hold` (extra seconds after the voice), `events`.

Events (each takes `"on": n`, the word index it lands on, counting from 0; or `"delay": seconds`):

- `msg`: `from` "me" (the phone owner, right, brand colour) or "them"; `text` (max 70) or `card` {title (26), sub (34), button}; `time` ("7:04 PM", moves the phone clock); `auto: true` labels it "Auto-reply".
- `typing`: "typing..." dots in the current chat until the next `them` message.
- `read`: the phone owner's messages in this chat get blue ticks.
- `switch`: `to` a contact id; the new chat slides in.
- `jump`: `from`, `to` times, `label` ("4 ghante baad"); a full-screen clock fast-forward (about 1.5 s).
- `stamp`: `text` (max 16), `tone` "bad" (red) or "good" (green).
- `tip`: `label` ("1"), `title` (max 26); a numbered banner above the phone, stays until the next tip.
- `compose`: `text` typed into the input bar (max 24, "" clears it), e.g. "/menu".
- `pulse`: `index` of a message in the current chat to glow.
- `view`: `align` "top" or "bottom": which end of a long chat stays in view (use "top" to show early messages during the fix).

Render: in `engine/`, `node scripts/make-chatstory.mjs reels/<file>.json --preview` (stills + `out/<name>/check.png`), then without `--preview` for the MP4 (`REEL_OUT_DIR` sets the folder). Look at check.png: nothing cut off, the pulsed message visible, the stamp on one line.

## Rules

Same as every BrandZen reel: no invented numbers, prices or results ("chhota advance", never "Rs 500"); features you name must exist (WhatsApp Business greeting messages, away messages, quick replies with "/", catalogue, labels); no emoji in messages (the cloud has no colour emoji font); no client names.
