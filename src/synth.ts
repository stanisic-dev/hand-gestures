import type { Hand, Point } from "./geometry.js";

/**
 * Synthetic hand poses, for tests and for demos without a camera. The geometry is a simplified right
 * hand facing the camera, built from the same landmark order MediaPipe returns. It is not anatomy; it
 * only has to put the joints the recognizer measures in believable places.
 */
export interface PoseOptions {
  /** Palm centre in camera units (0..1). */
  x: number;
  y: number;
  /** Hand size: wrist to middle knuckle, in frame heights. Default 0.18. */
  size?: number;
  /** Thumb tip to index tip, in hand sizes. Small = pinch. Default 1.2 (open). */
  pinch?: number;
  /** Thumb tip to middle tip, in hand sizes. Small = snap closed. Default 1.4 (open). */
  snap?: number;
  /** Index finger pointing out (true) or curled towards the thumb (false). Default true. */
  indexOut?: boolean;
  /** Flip horizontally (a left hand). */
  left?: boolean;
  /** Deterministic jitter amplitude, in hand sizes. Default 0. */
  noise?: number;
  /** Seed for the jitter. */
  seed?: number;
}

function rng(seed: number): () => number {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1;
  return () => {
    s = (s * 48271) % 2147483647;
    return s / 2147483647 - 0.5;
  };
}

export function pose(o: PoseOptions): Point[] {
  const s = o.size ?? 0.18;
  const pinch = o.pinch ?? 1.2;
  const snap = o.snap ?? 1.4;
  const indexOut = o.indexOut ?? true;
  // Local frame: origin at the wrist, unit = hand size, y up. Converted to camera coords at the end.
  const P = (x: number, y: number) => ({ x, y });
  const wrist = P(0, 0);
  const pts: { x: number; y: number }[] = new Array(21);
  pts[0] = wrist;
  // thumb: base fixed, tip placed where the pose needs it
  pts[1] = P(-0.3, 0.25);
  pts[2] = P(-0.5, 0.45);
  pts[3] = P(-0.62, 0.62);
  const thumbTip = P(-0.68, 0.8);
  pts[4] = thumbTip;
  // knuckles
  pts[5] = P(-0.25, 0.92);
  pts[9] = P(0, 1);
  pts[13] = P(0.22, 0.95);
  pts[17] = P(0.4, 0.82);
  // index: out = straight up; in = bent so the tip sits `pinch` hand sizes from the thumb tip
  if (indexOut && pinch >= 0.7) {
    pts[6] = P(-0.3, 1.3);
    pts[7] = P(-0.33, 1.55);
    pts[8] = P(-0.35, 1.8);
  } else {
    pts[6] = P(-0.42, 1.12);
    const tip = P(thumbTip.x + pinch * 0.8, thumbTip.y + pinch * 0.6);
    pts[7] = P((pts[6].x + tip.x) / 2 - 0.05, (pts[6].y + tip.y) / 2 + 0.05);
    pts[8] = tip;
  }
  // middle: tip `snap` hand sizes from the thumb tip, swinging down towards it as it closes
  const open = Math.min(1, Math.max(0, (snap - 0.2) / 1.3));
  const midTip = P(thumbTip.x + snap * (0.15 + 0.5 * open), thumbTip.y + snap * Math.sqrt(1 - (0.15 + 0.5 * open) ** 2));
  pts[10] = P(0, 1.35);
  pts[11] = P((pts[10].x + midTip.x) / 2, (pts[10].y + midTip.y) / 2 + 0.08 * open);
  pts[12] = midTip;
  // ring and pinky: extended, a relaxed open hand (the recognizer never looks at them)
  pts[14] = P(0.25, 1.28);
  pts[15] = P(0.27, 1.5);
  pts[16] = P(0.28, 1.7);
  pts[18] = P(0.47, 1.06);
  pts[19] = P(0.52, 1.24);
  pts[20] = P(0.56, 1.4);

  const r = rng(o.seed ?? 1);
  const n = o.noise ?? 0;
  const sign = o.left ? -1 : 1;
  // palm centre is half way between wrist (0,0) and middle knuckle (0,1)
  return pts.map((p) => ({
    x: o.x + sign * (p.x + n * r()) * s,
    y: o.y - (p.y - 0.5 + n * r()) * s,
    z: 0,
  }));
}

/** Linear interpolation helper for building sequences. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

export type Frame = { t: number; hands: Hand[] };
