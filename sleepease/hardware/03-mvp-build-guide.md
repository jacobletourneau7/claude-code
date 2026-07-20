# 03 — MVP Build Guide

Goal: a working SleepEaseTech headband **tonight**, from off-the-shelf
parts — or from the rig you already own (cloth headband + separate
Bluetooth speaker headband ≈ Option 1 with zero new spend).

## Bill of materials

### Option 1 — Donor Bluetooth headband (recommended, simplest)

| # | Part | Example / spec | Street price (2026) |
|---|------|----------------|---------------------|
| 1 | Bluetooth sleep headband (donor) | Musicozy BT 5.2 sleep headphones, or Perytong equivalent — washable band, thin (<6 mm) flat drivers on a sliding tray, BT module + ~200 mAh battery, 8–10 h playback | $16–30 |
| 2 | Cotton/spandex outer headband (optional comfort layer) | Any wide soft sports headband | ~$8 |
| 3 | Sew-on hook-and-loop (velcro) strips | 20 mm wide, ~30 cm | ~$5 |
| 4 | Wired lavalier microphone for the phone (optional but recommended) | BOYA BY-M1 class (3.5 mm) or a USB-C lav, 4–6 m cable | $15–20 |

**Total: $16–63** (or **$0** reusing your existing two-band rig)

### Option 2 — Wired flat drivers + separate Bluetooth receiver

For more control over driver placement, or if you want the radio module
detachable from day one (Stage-3 pod thinking):

| # | Part | Example / spec | Street price |
|---|------|----------------|--------------|
| 1 | Flat-driver sleep headphones, wired | CozyPhones-class: 3–5 mm flat drivers in fleece band, 3.5 mm plug | $18–20 |
| 2 | Bluetooth 5.x audio receiver with battery | Clip-on BT receiver board/dongle with 3.5 mm out, ~100 mAh | $10–15 |
| 3–4 | Band, velcro, optional lav mic | as Option 1 | $13–33 |

**Total: $41–68**

## Assembly

1. **Position the drivers.** Slide the flat drivers along the band's
   internal tray so they sit directly over the ear openings when the band
   is on. Mark the positions with a fabric pen.
2. **Fit the band.** If using a separate comfort band (your current MVP),
   nest the speaker band inside the cotton band. Sew or stick the velcro
   strips so the assembled band adjusts snugly: it must survive a side
   sleeper rolling over without migrating, but not press the drivers into
   the ear cartilage. Rule of thumb: you should be able to slide one
   finger under the band at the forehead.
3. **Check driver thickness comfort.** Lie on your side on your actual
   pillow for two minutes per side. If you feel a pressure point, the
   drivers are too thick or misplaced — reposition before a full night.
4. **Pair before opening the app.** Pair the band to the phone in
   Bluetooth settings first; browsers route audio to whatever output the
   OS has active, and pairing mid-session can strand audio on the phone
   speaker.
5. **Place the phone's ear.** Phone on the nightstand, mic end toward the
   snorer, 0.5–1 m from their head — or clip the lavalier to the snorer's
   side of the mattress/headboard and run the cable to the phone. Plug the
   phone into its charger (an all-night session with the screen on dim
   uses real battery).
6. **Start the app.** `npm start` in `sleepease/` (or your hosted copy) →
   open on the phone → **Headband** mode → set phone media volume ~70% →
   Start → tap the moon icon to dim. Fine-tune loudness with the *volume
   ceiling* slider, sensitivity with its slider, and check the morning
   report the next day.

## First-night checklist

- [ ] Band paired, test audio audibly comes from the band (play any sound)
- [ ] App in Headband mode, mic permission granted
- [ ] `?debug=1` once: watch the confidence meter react when you fake a
      snore; then use the *Toggle masker* debug button to preview the
      masking voicing through the band at your ceiling setting
- [ ] Phone charging, screen dimmed via the app (not locked!)
- [ ] Do-not-disturb on (a 2 a.m. notification through the band defeats
      the purpose)

## Known limits of the MVP (by design — see [02](02-system-architecture.md))

- **Masking, not silence.** The band covers the snore with matched sound
  at the minimum level that works; it cannot subtract sound from the room.
- **Bluetooth latency** (~100–250 ms) is invisible because masking ramps
  over ~1.5 s; don't expect the passthrough (Headphones) mode to be useful
  over Bluetooth.
- **Donor-band battery**: 8–10 h at low volume — charge daily.
- **Phone must stay awake** with the tab foregrounded (the app holds a
  wake lock and dims instead). A dead phone = a silent band; the Stage-2
  hub removes this dependency.
- **Washing**: remove the electronics tray before washing the band
  (donor bands are designed for this); the Stage-3 pod formalizes it.
