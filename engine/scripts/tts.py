"""tts.py jobs.json : [{say, voice, rate, out}] -> writes out.mp3 and out.json (word timings).

voice "eleven:<voice_id>" uses ElevenLabs (key in the ELEVENLABS_API_KEY user environment variable);
anything else is an edge-tts voice name.
"""
import asyncio, base64, json, os, sys, time, urllib.error, urllib.request


def eleven_key():
    # .env (written by `elevenlabs onboard`) wins: the shell may hold an old or placeholder key.
    key = None
    env = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env")
    if os.path.exists(env):
        with open(env, encoding="utf8") as f:
            for line in f:
                name, _, value = line.strip().partition("=")
                if name.strip().removeprefix("export ").strip() == "ELEVENLABS_API_KEY":
                    key = value.strip().strip("'\"")
    key = key or os.environ.get("ELEVENLABS_API_KEY")
    if not key and sys.platform == "win32":  # set after the app started: read it from the registry
        import winreg
        try:
            with winreg.OpenKey(winreg.HKEY_CURRENT_USER, "Environment") as k:
                key = winreg.QueryValueEx(k, "ELEVENLABS_API_KEY")[0]
        except OSError:
            pass
    if not key:
        raise SystemExit("ELEVENLABS_API_KEY is not set")
    return key.strip()


def eleven(job):
    voice_id = job["voice"].split(":", 1)[1]
    speed = 1 + int(job["rate"].strip("%+")) / 100 if job["rate"] else 1
    body = json.dumps({
        "text": job["say"],
        "model_id": job.get("model", "eleven_multilingual_v2"),
        # A job may carry its own "settings" (e.g. livelier settings for one brand); defaults stay calm.
        "voice_settings": ({"stability": 0.5, **job.get("settings", {})} if job.get("model") in ("eleven_v3", "eleven_v4") else
                           {"stability": 0.55, "similarity_boost": 0.8, "style": 0.1, "use_speaker_boost": True,
                            **job.get("settings", {}), "speed": max(0.7, min(1.2, speed))}),
        **({"previous_text": job["previous_text"]} if job.get("previous_text") else {}),
        **({"next_text": job["next_text"]} if job.get("next_text") else {}),
    }).encode()
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}/with-timestamps?output_format=mp3_44100_128",
        data=body, headers={"xi-api-key": eleven_key(), "Content-Type": "application/json"})
    for attempt in range(4):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.load(r)
            break
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:300]
            if e.code in (401, 402, 403, 422) or attempt == 3:
                raise SystemExit(f"ElevenLabs error {e.code}: {msg}")
            time.sleep(4 * (attempt + 1))
        except urllib.error.URLError as e:
            if attempt == 3:
                raise SystemExit(f"ElevenLabs unreachable: {e}")
            time.sleep(4 * (attempt + 1))
    with open(job["out"] + ".mp3", "wb") as f:
        f.write(base64.b64decode(data["audio_base64"]))
    a = data["alignment"]
    words, cur = [], None
    for ch, s, e in zip(a["characters"], a["character_start_times_seconds"], a["character_end_times_seconds"]):
        if ch.isspace():
            cur = None
            continue
        if cur is None:
            cur = [ch, s, e]
            words.append(cur)
        else:
            cur[0] += ch
            cur[2] = e
    with open(job["out"] + ".json", "w", encoding="utf8") as f:
        json.dump(words, f, ensure_ascii=False)


async def edge(job):
    import edge_tts
    for attempt in range(4):
        try:
            c = edge_tts.Communicate(job["say"], job["voice"], rate=job["rate"], boundary="WordBoundary")
            words = []
            with open(job["out"] + ".mp3", "wb") as f:
                async for x in c.stream():
                    if x["type"] == "audio":
                        f.write(x["data"])
                    elif x["type"] == "WordBoundary":
                        words.append([x["text"], x["offset"] / 1e7, (x["offset"] + x["duration"]) / 1e7])
            if not words:
                raise RuntimeError("no word timings")
            with open(job["out"] + ".json", "w", encoding="utf8") as f:
                json.dump(words, f, ensure_ascii=False)
            return
        except Exception as e:
            if attempt == 3:
                raise SystemExit(f"Voice service failed: {e}")
            await asyncio.sleep(3 * (attempt + 1))


async def main():
    with open(sys.argv[1], encoding="utf8") as f:
        for j in json.load(f):
            if j["voice"].startswith("eleven:"):
                eleven(j)
            else:
                await edge(j)

if __name__ == "__main__":
    asyncio.run(main())
