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

## ⚠️ Bluetooth limitation (read this — it's the #1 gotcha)

Classic Bluetooth can do **either** high-quality audio out (A2DP) **or**
microphone capture (HFP) — **not both at once.** When the app opens the
phone's mic while a Bluetooth headband is connected for output, many phones
switch to call-mode and **steal the mic** (routing it to the headband's own
mic, or muting it entirely). The result: the app hears nothing, detects
nothing, and never masks — even though everything *looks* connected.

The app now flashes a red **"Not hearing anything from the microphone"**
banner when this happens (and shows `rms=… SILENT` under `?debug=1`), so
you'll know immediately instead of losing a night.

**Confirmed on iPhone (July 2026):** three separate nights with an iPhone +
Bluetooth headband produced capture levels of −104 to −114 dBFS (i.e. no
signal) and no real detections, while Spotify would not play alongside.
iOS always seizes the route — there is no browser-side workaround. Treat
"iPhone + Bluetooth headband + microphone" as **not viable**; use one of the
fixes below.

### What to buy — the nightstand transmitter (~$35)

The fix that keeps the Musicozy wireless on your head. Everything below
lives on the nightstand; nothing is tethered to you.

```
iPhone ──short cable──► BT transmitter ─))) wireless )))─► Musicozy
       (both on the nightstand)                            (unchanged)
```

**If your iPhone has a USB-C port (iPhone 15 or newer)** — one part:
- A **USB-C Bluetooth audio transmitter** (~$25–35). The small dongles sold
  for the Nintendo Switch are exactly this (GuliKit Route Air, Genki Audio
  and similar). Bus-powered, no battery to die overnight.

**If your iPhone has a Lightning port (iPhone 14 or older)** — two parts:
- A **MFi-certified Lightning → 3.5 mm adapter**. An adapter advertised as
  audio-out only ("cannot be used for calling") is *preferable*, not a
  drawback: with no microphone path through the adapter, iOS can only see a
  plain headphone output, which is exactly the route we want.

  ⚠️ **Charging conflict — plan for this.** A Lightning iPhone has one
  port, so a plain audio adapter leaves no way to charge overnight. An
  all-night session holds the screen awake and runs continuous inference;
  do not expect an older battery to survive till morning. Pick one:
  - an **audio + charge** adapter — the MFi-certified one is the **Belkin
    3.5 mm Audio + Charge RockStar**, model `F8J212btWHT` (Amazon ASIN
    `B074WDWVX1`), ~$35. Cleanest: one part, headphones and charging at
    once. Its 3.5 mm side can pass a headset mic through, but a
    transmitter plugs in as a plain stereo (TRS) device, so iOS still sees
    output-only and keeps the built-in mic; or
  - a plain MFi audio adapter **plus Qi wireless charging** (iPhone 8 and
    newer support it) — good if a wireless pad is already on the nightstand.

  Cheap unbranded 3-in-1 splitters (audio + audio + charge) usually work,
  but non-MFi Lightning audio is the classic source of "accessory may not
  be supported" failures and of chargers injecting whine into the audio.
  For a device meant to run unattended all night, pay for MFi.
- A **3.5 mm analog Bluetooth transmitter** (~$25). Verified working
  choice: **Avantree Relay (BTTC-218)** — sold as an airplane adapter, which
  is the same job: analog 3.5 mm in, Bluetooth out. Transmit-only (no TX/RX
  switch to get wrong), Bluetooth 5.3, aptX Adaptive/Low Latency, ~20–25 h
  battery. Avantree Priva III, TaoTronics TT-BA07 and 1Mii B03 are
  equivalent.
  - Battery models are fine for a night, but check whether yours plays
    while charging. If it does, leave it on the nightstand charger and it
    can never die mid-night.
  - aptX Low Latency only engages if the *headband* supports it; a budget
    headband will fall back to SBC (~150–200 ms). That is still invisible
    inside the ~1.5 s masking ramp, so it does not matter here.

**Buying across a phone upgrade:** the expensive part — the 3.5 mm analog
transmitter — is port-agnostic, because it only ever sees analog audio.
When you move from a Lightning iPhone to a USB-C one, keep the transmitter
and swap the ~$9 adapter for a USB-C → 3.5 mm one. Do **not** buy the
all-in-one USB-C dongle if you are still on Lightning; the two-part analog
chain survives the upgrade for $9 instead of $30.

Specs that matter:
- Must be a **transmitter (TX)**, not a receiver — many are combo TX/RX, so
  set the switch to TX.
- **aptX Low Latency** is nice but not required; the masking envelope ramps
  over ~1.5 s, so even 200 ms of transmitter delay is invisible.
- Must pair with the Musicozy — verify this first, before an overnight run.

Residual risk to check on day one: a few dongles present themselves to iOS
as a *headset* (with a microphone) rather than a plain output. If the app's
mic warning appears, or the capture rate shows ≤16 kHz under `?debug=1`,
that dongle is the wrong kind — return it and pick an output-only one.

**Reliable fixes for on-ear masking:**
- **Best: use a WIRED sleep headband/earphones for output.** Wired audio has
  no A2DP/HFP conflict, so the phone's mic stays live near the snorer — and
  it also lets music (e.g. Spotify) play alongside. A wired flat-driver
  sleep headphone is ~$18 (see [build guide, Option 2](03-mvp-build-guide.md)).
- **Or use Speaker mode** with the phone's own speaker (mic always works;
  masking is just weaker from across the room).
- Moving the mic off the phone entirely is the Stage-2 "bedside hub" fix.

## Get the app on your phone

**✅ Already hosted for you — the app is live at:**

### `https://jacobletourneau7.github.io/claude-code/`

Open that URL in your phone's browser, grant the microphone permission, and
use **Share → Add to Home Screen** so it launches like a real app.

The app needs a **secure (https://) web address** to use the microphone —
which is exactly what that URL is. (Opening it from a laptop over Wi-Fi at
an `http://192.168.x.x` address would load the page but the **mic would be
silently blocked**, so use the https link above.)

**How it stays updated:** a GitHub Actions workflow
(`.github/workflows/deploy-sleepease-pages.yml`) redeploys the site
automatically every time the `sleepease` branch is pushed. To manage it,
go to the repo → **Settings → Pages** (source is "GitHub Actions").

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
