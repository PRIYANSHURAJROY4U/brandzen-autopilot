# Reel format (explainer engine)

## Writing rules

- Hook: at most 8 words, spoken in under 3 seconds. Call out the owner, then a sting, contradiction, mistake or question. Vary the type: callout, myth, "stop doing this", before/after, secret checklist, role play, challenge, story.
- Second scene opens a loop ("6 cheezein", "3 galtiyan") so people stay; number the points; best point near the end.
- Simple Hinglish as people speak. Specific and usable without hiring anyone. One idea per scene, 5 to 12 words.
- End: a one-line truth, then `cta` with one short comment word that fits the topic. Do not repeat a word used in the last 5 reels.
- In `say`, write English words the voice misreads in Devanagari as they sound: ads → ऐड्स, ad → ऐड, Ads Manager → ऐड्स मैनेजर, reels → रील्स. Keep English spelling in `text`.
- The voice is recorded in one take (engine/scripts/one-take.mjs), so write `say` lines that flow into each other like one person talking; commas and question marks shape the delivery. Full stops (। or .) are kept, so the voice pauses between sentences. Voice is calm, slightly slow and clear (rate -5%, stability 0.5, style 0.15 in brand.json; owner, 2026-12-20): never speed it up or push the style, it sounds robotic. Do not use "..." in `say`: it makes dead air, and the voice checker flags it (owner, 2026-12-29). For a pause, end the thought with a comma or a full stop where a person would breathe.
- In `say`, write the comment word in Devanagari as it should sound (FIT → फ़िट), or the voice may misread it ("fight"). Keep it in English capitals in `text` and the `cta` visual.
- No invented numbers, results, prices, reviews or statistics. Mock-ups use made-up placeholder names ("your.project"), never a real business. No fake follower counts. Health topics: no medical claims.
- Do not copy wording from other creators.

## Scene format

`{ "theme": "dark"|"light", "say": "...", "text": "...", "visual": {...} }`

- `say`: what the voice speaks. Hindi words in Devanagari, and English words too, written as they sound (wish → विश, festival → फ़ेस्टिवल; mixed scripts make the voice switch accent), numbers spelled out (छह). `text`: the same line in Roman Hinglish for the captions. **Same number of words, one to one.** Put `*` around the one or two words to highlight, each word separately, punctuation inside (`*area,*`).
- Alternate dark and light. Two in a row at most, except at the end. `hook`, `cta`, `end` are dark.
- Top level: `brand`, `topic`, `tint` (bright accent for the industry, e.g. `#f2c14e` gold, `#ff9a4d` orange, `#ff7fa3` pink, `#7db3ff` blue, `#5fd0c5` teal). Leave out `voice` and `rate`: the brand default (ElevenLabs soft male, in brand.json `voiceover`) is used. If the render prints VOICE FALLBACK, ElevenLabs failed (often out of credits); the reel used a free male voice instead, so say so in the notification.
- List entries take `"on": n`, the word (counting from 0) at which they appear. Set it, so visuals land with the voice.
- Order: first `hook`, second last `cta`, last `end` (end has no say/text). Do not use the same visual more than twice.

Visuals (the script enforces text lengths):

- `hook`: kicker, icon, photo
- `versus`: left [wrong], right [right]; plain strings, no `on`
- `stack`: title, items [{icon,title,sub}]
- `profile`: handle, category, steps [{icon,label,chips}], button
- `browser`: url (use `something.example`), headline, photo, rows [{title,sub}], toast
- `highlights`: handle, items [{icon,label}]
- `grid`: handle, legend [{icon,label}] x3
- `chat`: title, messages [{from:"them"|"us",text}], toast
- `search`: query, results [{title,sub}], first one wins
- `phone`: photo, hook, marks [{label}] x3
- `cta`: word, note
- `end`

`photo` is optional and must be a brand `media` id; use one only when it truly fits the industry. Icons: home pin key star phone chat play search food cart car heart shirt chart check camera tag user clock globe bulb calendar grid shield send book rupee bolt.
