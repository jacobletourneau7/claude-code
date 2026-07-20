# Quick Start — Musicozy Headband

You already own the ideal MVP hardware. A Musicozy Bluetooth sleep headband
is a ready-made **Option 1** donor from the [build guide](03-mvp-build-guide.md):
washable band, thin flat drivers, Bluetooth module, 8–10 h battery. No
soldering, no teardown — it works as a plain Bluetooth speaker.

## Who wears what (important)

- **You (the listener) wear the Musicozy.** It plays the snore-masking on
  your ears.
- **Your phone does the listening**, sitting on the nightstand with its mic
  pointed toward the snorer (or use a cheap clip-on lav mic to get closer).
  The Musicozy's own microphone is *not* used in the MVP.

> If your instinct was to put the band on the *snorer* — that's the Stage-2
> "bedside hub" architecture, not this one. For tonight, you wear it.

## Get the app on your phone (do this once)

The app needs a **secure (https://) web address** to use the microphone.
Opening it from a laptop over Wi-Fi (an `http://192.168.x.x` address) will
load the page but the **mic will be silently blocked** — so host it once at
a real https URL:

**Recommended — GitHub Pages (free, permanent):**
1. On a computer, go to the repo on GitHub → **Settings → Pages**.
2. Source: **Deploy from a branch** → Branch:
   `claude/sleepeastech-snoring-cancellation-vlll5q` → Folder: **/ (root)** →
   **Save**.
3. Wait ~1 minute. Your app is now at:
   `https://<your-username>.github.io/<repo>/sleepease/`
4. Open that URL in your phone's browser, grant the mic permission, and use
   **Share → Add to Home Screen** so it launches like a real app.

(Any static https host works — Netlify "drag-and-drop the `sleepease`
folder", Vercel, Cloudflare Pages — if you prefer not to use Pages.)

## Every night (30 seconds)

1. **Pair the Musicozy first** — in your phone's Bluetooth settings, before
   opening the app. (Browsers send audio to whatever output the phone
   already has active; pairing after can strand the sound on the phone
   speaker.)
2. Play any sound to confirm audio is coming from the **band**, not the
   phone.
3. Open the app → tap **Headband** → set phone media volume to ~70%.
4. Put the phone on the nightstand, mic end toward the snorer, **plugged
   into its charger**.
5. Tap **Start**, then the **moon icon** to dim the screen.
6. Adjust loudness with the **Volume ceiling** slider; adjust how eagerly it
   reacts with **Sensitivity**.
7. In the morning, tap **Stop** to see the night's report.

## First-time confidence check (2 minutes, once)

Add `?debug=1` to the end of the app's URL. You'll see live detector scores.
- Fake a snore near the phone → watch the confidence meter climb and the
  status change to **"Snoring — masking."**
- Tap the **Toggle masker** debug button to hear the masking through the
  Musicozy at your current ceiling — that's exactly what it'll sound like
  when a real snore triggers it.

## What to expect (and not)

- ✅ **Masking** — when snoring is detected, matched sound ramps in on your
  ears and covers it, then fades to silence between episodes.
- ✅ **Alarms & voices still get through** — no ear seal, no constant noise.
- ⚠️ **It masks, it doesn't erase.** True cancellation isn't possible over
  Bluetooth (~100–250 ms latency); the ~1.5 s masking ramp is designed
  around that, so Bluetooth is a non-issue here.
- ⚠️ **Headphones mode (passthrough) won't be useful over Bluetooth** — that
  needs the low-latency Stage-2 hub. Use **Headband** mode.
- 🔋 Charge the band daily (8–10 h battery) and keep the phone plugged in
  with the app tab in the foreground (it holds a wake lock and dims instead
  of locking).
