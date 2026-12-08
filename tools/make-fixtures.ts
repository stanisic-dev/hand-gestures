/**
 * Build the landmark fixtures in test/fixtures/ and the demo's replay in docs/recording.json.
 * Every sequence is generated from `pose()` with deterministic jitter at 30 fps, so the files can be
 * rebuilt byte for byte: `npm run fixtures`.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { encodeRecording, lerp, pose, type Hand, type PoseOptions } from "../src/index.js";

const FPS = 30;
const DT = 1000 / FPS;
const NOISE = 0.02;

type Key = { at: number } & Partial<PoseOptions> & { gone?: boolean };
type Track = Key[];

/** Interpolate keyframes per track and sample every frame. */
function sequence(duration: number, tracks: Track[]): { t: number; hands: Hand[] }[] {
  const frames: { t: number; hands: Hand[] }[] = [];
  let seed = 7;
  for (let t = 0, i = 0; t <= duration; i++, t = Math.round(i * DT)) {
    const hands: Hand[] = [];
    for (const track of tracks) {
      let k = 0;
      while (k < track.length - 1 && track[k + 1]!.at <= t) k++;
      const a = track[k]!;
      const b = track[Math.min(k + 1, track.length - 1)]!;
      if (a.gone) continue;
      const u = b.at === a.at ? 0 : (t - a.at) / (b.at - a.at);
      const num = (key: keyof PoseOptions, d: number) => lerp((a[key] as number) ?? d, ((b.gone ? a : b)[key] as number) ?? d, u);
      hands.push(
        pose({
          x: num("x", 0.5),
          y: num("y", 0.5),
          size: num("size", 0.18),
          pinch: num("pinch", 1.2),
          snap: num("snap", 1.4),
          indexOut: a.indexOut ?? true,
          left: a.left ?? false,
          noise: NOISE,
          seed: seed++,
        }),
      );
    }
    frames.push({ t, hands });
  }
  return frames;
}

const IDLE = 1200; // longer than the default armMs, so triggers are allowed afterwards

const fixtures: Record<string, ReturnType<typeof sequence>> = {
  "pinch-drag-up": sequence(1800, [
    [{ at: 0, y: 0.6 }, { at: 300, y: 0.6, pinch: 1.2 }, { at: 500, y: 0.6, pinch: 0.25 }, { at: 1300, y: 0.4, pinch: 0.25 }, { at: 1500, y: 0.4, pinch: 1.2 }, { at: 1800, y: 0.4, pinch: 1.2 }],
  ]),
  "pinch-drag-down": sequence(1800, [
    [{ at: 0, y: 0.4 }, { at: 300, y: 0.4, pinch: 1.2 }, { at: 500, y: 0.4, pinch: 0.25 }, { at: 1300, y: 0.6, pinch: 0.25 }, { at: 1500, y: 0.6, pinch: 1.2 }, { at: 1800, y: 0.6, pinch: 1.2 }],
  ]),
  "pinch-hysteresis": sequence(2000, [
    [
      { at: 0, pinch: 1.2 }, { at: 200, pinch: 0.3 },
      { at: 400, pinch: 0.58 }, { at: 600, pinch: 0.45 }, { at: 800, pinch: 0.58 }, { at: 1000, pinch: 0.45 }, { at: 1200, pinch: 0.58 },
      { at: 1500, pinch: 1.2 }, { at: 2000, pinch: 1.2 },
    ],
  ]),
  "pinch-near-miss": sequence(1600, [
    [{ at: 0, pinch: 1.2 }, { at: 200, pinch: 0.5 }, { at: 500, pinch: 0.6 }, { at: 800, pinch: 0.48 }, { at: 1100, pinch: 0.6 }, { at: 1600, pinch: 1.2 }],
  ]),
  snap: sequence(IDLE + 800, [
    [{ at: 0, snap: 1.4 }, { at: IDLE, snap: 1.4 }, { at: IDLE + 120, snap: 0.25 }, { at: IDLE + 800, snap: 0.25 }],
  ]),
  // a deliberate slow close: the fingers spend ~600 ms between "open" and "shut", longer than snapMs
  "snap-slow": sequence(IDLE + 2600, [
    [{ at: 0, snap: 1.4 }, { at: IDLE, snap: 1.4 }, { at: IDLE + 2000, snap: 0.25 }, { at: IDLE + 2600, snap: 0.25 }],
  ]),
  "snap-index-curled": sequence(IDLE + 800, [
    [{ at: 0, snap: 1.4, pinch: 0.8, indexOut: false }, { at: IDLE, snap: 1.4, pinch: 0.8, indexOut: false }, { at: IDLE + 120, snap: 0.25, pinch: 0.8, indexOut: false }, { at: IDLE + 800, snap: 0.25, pinch: 0.8, indexOut: false }],
  ]),
  "snap-cooldown": sequence(IDLE + 3400, [
    [
      { at: 0, snap: 1.4 }, { at: IDLE, snap: 1.4 }, { at: IDLE + 120, snap: 0.25 },
      { at: IDLE + 300, snap: 1.4 }, { at: IDLE + 600, snap: 1.4 }, { at: IDLE + 720, snap: 0.25 }, // too soon
      { at: IDLE + 1000, snap: 1.4 }, { at: IDLE + 2900, snap: 1.4 }, { at: IDLE + 3020, snap: 0.25 }, // after cooldown
      { at: IDLE + 3400, snap: 0.25 },
    ],
  ]),
  "snap-before-armed": sequence(900, [[{ at: 0, snap: 1.4 }, { at: 200, snap: 1.4 }, { at: 320, snap: 0.25 }, { at: 900, snap: 0.25 }]]),
  clap: sequence(IDLE + 700, [
    [{ at: 0, x: 0.2 }, { at: IDLE, x: 0.2 }, { at: IDLE + 250, x: 0.45 }, { at: IDLE + 700, x: 0.45 }],
    [{ at: 0, x: 0.8, left: true }, { at: IDLE, x: 0.8, left: true }, { at: IDLE + 250, x: 0.55, left: true }, { at: IDLE + 700, x: 0.55, left: true }],
  ]),
  "clap-slow": sequence(IDLE + 2000, [
    [{ at: 0, x: 0.2 }, { at: IDLE, x: 0.2 }, { at: IDLE + 1500, x: 0.45 }, { at: IDLE + 2000, x: 0.45 }],
    [{ at: 0, x: 0.8, left: true }, { at: IDLE, x: 0.8, left: true }, { at: IDLE + 1500, x: 0.55, left: true }, { at: IDLE + 2000, x: 0.55, left: true }],
  ]),
  wave: sequence(IDLE + 1500, [
    [{ at: 0, x: 0.3 }, { at: IDLE, x: 0.3 }, { at: IDLE + 250, x: 0.7 }, { at: IDLE + 500, x: 0.3 }, { at: IDLE + 750, x: 0.7 }, { at: IDLE + 1000, x: 0.3 }, { at: IDLE + 1500, x: 0.3 }],
  ]),
  "pinch-dropout": sequence(1600, [
    [
      { at: 0, pinch: 1.2 }, { at: 200, pinch: 0.25 }, { at: 500, pinch: 0.25 },
      { at: 501, gone: true }, { at: 560, pinch: 0.25 }, // ~2 frames missing: pinch survives
      { at: 900, pinch: 0.25 }, { at: 901, gone: true }, { at: 1600, gone: true }, // gone for good: pinch ends
    ],
  ]),
  "small-and-far": sequence(1800, [
    [{ at: 0, y: 0.6, size: 0.07 }, { at: 300, y: 0.6, size: 0.07 }, { at: 500, y: 0.6, size: 0.07, pinch: 0.25 }, { at: 1300, y: 0.5, size: 0.07, pinch: 0.25 }, { at: 1500, y: 0.5, size: 0.07, pinch: 1.2 }, { at: 1800, y: 0.5, size: 0.07, pinch: 1.2 }],
  ]),
};

// The demo's "no camera?" replay: one session with every gesture, in order.
const demo = sequence(9800, [
  [
    { at: 0, x: 0.42, y: 0.62 }, { at: 1000, x: 0.42, y: 0.62 },
    { at: 1250, x: 0.42, y: 0.62, pinch: 0.25 }, { at: 2300, x: 0.42, y: 0.38, pinch: 0.25 }, { at: 2550, x: 0.42, y: 0.38, pinch: 1.2 },
    { at: 3000, x: 0.42, y: 0.38 }, { at: 3250, x: 0.42, y: 0.38, pinch: 0.25 }, { at: 4100, x: 0.42, y: 0.55, pinch: 0.25 }, { at: 4350, x: 0.42, y: 0.55, pinch: 1.2 },
    { at: 5200, x: 0.42, y: 0.55, snap: 1.4 }, { at: 5320, x: 0.42, y: 0.55, snap: 0.25 }, { at: 5900, x: 0.42, y: 0.55, snap: 0.25 }, { at: 6300, x: 0.3, y: 0.5, snap: 1.4 },
    { at: 7600, x: 0.25, y: 0.5 }, { at: 7850, x: 0.45, y: 0.5 }, { at: 8600, x: 0.45, y: 0.5 }, { at: 9200, x: 0.3, y: 0.5 }, { at: 9800, x: 0.3, y: 0.5 },
  ],
  [
    { at: 0, gone: true }, { at: 6800, x: 0.78, y: 0.5, left: true }, { at: 7600, x: 0.75, y: 0.5, left: true },
    { at: 7850, x: 0.55, y: 0.5, left: true }, { at: 8600, x: 0.55, y: 0.5, left: true }, { at: 9200, x: 0.7, y: 0.5, left: true }, { at: 9800, x: 0.7, y: 0.5, left: true },
  ],
]);

const root = new URL("../../", import.meta.url);
mkdirSync(new URL("test/fixtures/", root), { recursive: true });
for (const [name, frames] of Object.entries(fixtures)) {
  writeFileSync(new URL(`test/fixtures/${name}.json`, root), JSON.stringify(encodeRecording(frames)));
}
writeFileSync(new URL("docs/recording.json", root), JSON.stringify(encodeRecording(demo)));
console.log(`${Object.keys(fixtures).length} fixtures + docs/recording.json`);
