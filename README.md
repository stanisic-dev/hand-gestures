<!-- hand-gestures · README styled per stanisic-dev README-STYLE.md -->
<p align="center">
  <a href="https://stanisic-dev.github.io/hand-gestures/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/media/banner-dark.png">
      <source media="(prefers-color-scheme: light)" srcset="docs/media/banner-light.png">
      <img alt="hand-gestures — Pinch, snap and clap from hand landmarks" src="docs/media/banner-dark.png" width="100%">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/stanisic-dev/hand-gestures/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/stanisic-dev/hand-gestures/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2ea44f?style=flat-square"></a>
  <a href="https://github.com/stanisic-dev/hand-gestures/commits/main"><img alt="Version" src="https://img.shields.io/badge/version-0.1.0-ff8a3d?style=flat-square"></a>
  <a href="https://github.com/stanisic-dev/hand-gestures"><img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-3178c6?style=flat-square&logo=typescript&logoColor=white"></a>
  <a href="https://stanisic-dev.github.io/hand-gestures/"><img alt="Live demo" src="https://img.shields.io/badge/demo-live-ff5a1f?style=flat-square&logo=googlechrome&logoColor=white"></a>
</p>

# hand-gestures

**Pinch, snap and clap from hand landmarks**

Turn webcam hand landmarks into gestures: pinch, pinch-and-drag to zoom, a finger snap, a two-hand clap. You give it
the 21 points per hand that [MediaPipe Hand Landmarker](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker)
returns for each video frame, plus a timestamp. It gives you events. There is no camera, DOM or timer inside, so
every gesture is tested on recorded landmark sequences.

<p align="center">
  <a href="https://stanisic-dev.github.io/hand-gestures/"><img alt="Open the live demo" src="https://img.shields.io/badge/%E2%96%B6%20%20Live%20demo-stanisic--dev.github.io%2Fhand--gestures-ff5a1f?style=for-the-badge"></a>
</p>

The camera starts only after you click. No camera?
It replays a recorded session through the same recognizer.

![demo](docs/demo.png)

## Background

OMNIX is the assistant dashboard I run my own work from. It has a 3D scene you can steer without touching the
keyboard: pinch and drag to zoom, snap or clap to start and stop the voice session. The first version lived inside a
React hook, mixed with camera setup, WebGL checks and the scene. It worked, and it was impossible to test: every
change meant standing in front of the camera snapping my fingers.

The fix was to make the recognizer a pure function of landmarks and time. This repository is that part, pulled out
and generalised: no React, no fixed targets, any number of hands, an event API, and a test suite that replays
landmark recordings frame by frame.

## How it works

All distances are measured in **hand sizes** (wrist to middle knuckle), so a gesture means the same thing at arm's
length and up close.

```text
 pinch distance  = |thumb tip − index tip|  / hand size
 snap distance   = |thumb tip − middle tip| / hand size
 palm            = midpoint of wrist and middle knuckle

            pinch < 0.42 ─────────► PINCHED ──── pinch > 0.62 ───► open
                                       │
              palm moves up dy ────────┴──► zoom × e^(dy · 4.2)

 index out, snap > 0.75 ──(≤ 420 ms)──► snap < 0.40   → snap
 two palms > 2.5 apart  ──(≤ 500 ms)──► < 1.0 apart   → clap
```

- **Pinch with hysteresis.** It starts below 0.42 and ends only above 0.62. A hand resting near one threshold would
  otherwise flicker in and out of the pinch every frame.
- **Pinch-drag zoom.** While pinched, vertical palm movement becomes a zoom factor, `exp(dy × gain)`, so moving up and
  back down returns exactly to where you started. Moves under a small deadzone are ignored as tracking jitter.
- **Zones.** Optionally, `zoneOf(palm)` picks which target a pinch steers. It is decided when the pinch closes and
  locked until it opens; the drag itself moves the hand, and re-deciding every frame would hand the gesture to the
  other target halfway through.
- **Snap.** Thumb and middle finger go from apart to touching within 420 ms, with the index pointing out. That last
  condition is what separates a snap from a pinch.
- **Clap.** Two palms from far apart to touching within 500 ms.
- **Cooldown and arming.** Snap and clap share a 1.4 s cooldown, so one physical gesture fires once. Nothing triggers
  in the first 0.9 s after the first frame, while hands come into view.
- **Dropouts.** A pinched hand that disappears for less than 150 ms keeps its pinch. After that the pinch ends with
  `reason: "lost"`.

Every number above is a config option.

## Quick start

```bash
npm install
npm test            # 19 tests on 14 landmark recordings, node:test
npm run coverage
npm run fixtures    # rebuild test/fixtures and docs/recording.json
```

```ts
import { GestureRecognizer } from "hand-gestures";

const g = new GestureRecognizer({ cooldownMs: 1200 });
g.on("zoom", ({ factor }) => scene.zoomBy(factor));
g.on("trigger", ({ source }) => toggleVoice(source));   // "snap" | "clap"
g.on("pinchend", ({ zoom, reason }) => console.log(zoom, reason));

// in your video loop, with MediaPipe's HandLandmarker in VIDEO mode:
const res = landmarker.detectForVideo(video, now);
g.update(
  res.landmarks.map((landmarks, i) => ({ landmarks, handedness: res.handednesses[i]?.[0]?.categoryName })),
  now,
);
```

Events: `pinchstart`, `pinchmove`, `zoom`, `pinchend`, `snap`, `clap`, `trigger` (either of the two) and `frame`
(once per update, for a readout). `on()` returns its own unsubscribe. A listener that throws is reported and does not
stop the others.

## Testing without a camera

`test/fixtures/` holds 14 short landmark recordings: pinch-drag up and down, a small hand far from the camera, a pinch
wobbling between the two thresholds, a near miss that never closes, a snap, a slow close that is not a snap, a snap
with the index bent, a snap during cooldown, a snap before the recognizer is armed, a fast clap, a slow clap, a quick
wave, and a tracking dropout. Each test replays one and checks the exact events.

The recordings are generated by `tools/make-fixtures.ts` from a parametric hand pose with deterministic jitter, so
they are reproducible and easy to extend. The demo's **Record 10 s** button saves your own landmarks (not video) in
the same format, and `decodeRecording` + `replay` turn it into a test.

## The demo

`docs/` is a static page. MediaPipe Tasks Vision is loaded from jsDelivr through an import map with a
subresource-integrity hash, and only after you press **Start camera**; the hand model comes from Google's model
storage. I chose the CDN over vendoring because the WASM files and the model are about 16 MB, which does not belong
in a git repository. Before loading, the page checks for WebGL: MediaPipe needs it for image conversion even on the
CPU delegate, and without it every frame fails later with an error nobody can read.

## Architecture

```mermaid
flowchart LR
  L["MediaPipe hand landmarks<br/>21 points per hand"] --> G["geometry.ts<br/>distances in hand sizes"]
  G --> R["recognizer.ts<br/>pinch hysteresis · zoom · snap · clap"]
  R --> E["emitter.ts<br/>events + cooldowns"]
  REC["recording.ts / synth.ts<br/>recorded and synthetic hands"] --> G
  E --> APP["your app / draw.ts overlay"]
```


## Tech stack

- TypeScript 5 (strict), no runtime dependencies
- MediaPipe Hands in the browser demo (camera optional)
- `node:test` with recorded fixtures
- GitHub Actions, GitHub Pages


## Project structure

```text
package.json
src/draw.ts
src/emitter.ts
src/geometry.ts
src/index.ts
src/recognizer.ts
src/recording.ts
src/synth.ts
test/fixtures.test.ts
test/unit.test.ts
tools/check-docs.mjs
tools/make-fixtures.ts
docs/            the browser demo, served by GitHub Pages
```

## Limits

- The thresholds are tuned for one hand about half a metre from a laptop camera. They are options because other
  setups will need other values.
- MediaPipe sometimes swaps left and right labels when hands cross. With handedness labels the recognizer follows the
  label; without them it follows the order, so a swap can look like a new hand.
- A clap needs both hands in view; hands that overlap a lot are often lost by the tracker right at the moment of
  contact, which is why the clap fires on approach, not on contact.

## Contributing

Issues and pull requests are welcome. Please keep changes small and run the tests before opening a PR; a bug report with a failing input is the most useful thing you can send me.

## License

MIT

---

<p align="center">
  <a href="https://github.com/stanisic-dev"><img alt="stanisic-dev" src="docs/media/banner-mark.svg" width="28" height="28"></a><br>
  <sub>Part of the <a href="https://github.com/stanisic-dev"><b>stanisic-dev</b></a> portfolio · built by Stanišić in Belgrade · <a href="mailto:stanisic.dev@gmail.com">stanisic.dev@gmail.com</a></sub>
</p>
