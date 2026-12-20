# Duo reel: "Seth ji ki Dukaan"

Recurring series. Seth ji (sceptical shop owner: kurta, maroon Nehru jacket, glasses, white mustache) and Kabir from BrandZen (orange hoodie, curly hair, beard) talk it out, while a board in the middle animates the point. Two voices: Seth ji is ElevenLabs "Bhola" (KJoVndFL5L6d6P19lOUk), Kabir is Viraj. Built with `node engine/scripts/make-duo.mjs reels/<name>.json`, composition `Duo` (engine/src/Duo.tsx).

Spec: `series` (tag at the top, e.g. "SETH JI KI DUKAAN · #03", max 30 chars), `cast` {seth, kabir}: voice, rate, settings (keep it calm and slightly slow: rate about "-3%", stability 0.5, style 0.15-0.2; owner 2026-12-20), and `beats`.
- Line beat: `who` seth|kabir, `mood` (seth: worried, shock, angry, happy; kabir: point, calm, serious, smile), `say` (voice, Devanagari for Hindi) and `text` (Roman Hinglish, same word count, max 14 words, `*word*` = accent colour), optional `scene`.
- A scene stays on the board until a later line brings a new one. Boards: learning (bar plus reset chips), counter (x/50 with 7 day boxes), week (day tiles with locks), stats (2 to 4 number tiles), big (one big word), map (search plus pins, "mine" pin ghost or found), profile (fields tick on), reviews (reviews with replies). Item `on` = word index when it pops in.
- End with a `cta` beat (word max 8, note) and then `end`.
- Hook = first line, max 12 words, from Seth ji's problem. No triads, no invented stats; label examples as examples.
