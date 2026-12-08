/**
 * MediaPipe hand topology and the few measurements the recognizer needs.
 *
 * Landmarks are normalised to the camera frame: x and y in 0..1, y growing downward, z relative depth.
 * They are not screen coordinates.
 */

export interface Point {
  x: number;
  y: number;
  z?: number;
}

/** 21 landmarks in MediaPipe order. */
export type Hand = readonly Point[];

export const WRIST = 0;
export const THUMB_CMC = 1;
export const THUMB_MCP = 2;
export const THUMB_IP = 3;
export const THUMB_TIP = 4;
export const INDEX_MCP = 5;
export const INDEX_PIP = 6;
export const INDEX_DIP = 7;
export const INDEX_TIP = 8;
export const MIDDLE_MCP = 9;
export const MIDDLE_PIP = 10;
export const MIDDLE_DIP = 11;
export const MIDDLE_TIP = 12;
export const RING_MCP = 13;
export const RING_PIP = 14;
export const RING_DIP = 15;
export const RING_TIP = 16;
export const PINKY_MCP = 17;
export const PINKY_PIP = 18;
export const PINKY_DIP = 19;
export const PINKY_TIP = 20;

/** Bone list for drawing a skeleton. */
export const HAND_CONNECTIONS: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

export function isHand(h: Hand | undefined | null): h is Hand {
  return !!h && h.length >= 21 && h.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
}

/** 2D distance in camera units. */
export function dist(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Size of the hand: wrist to middle knuckle. Every threshold is divided by this, so a gesture means
 * the same thing close to the lens and far from it. Never zero for a real hand; guarded anyway.
 */
export function handScale(h: Hand): number {
  return Math.max(1e-3, dist(h[WRIST]!, h[MIDDLE_MCP]!));
}

/** Centre of the palm (between wrist and middle knuckle). Stable while the fingers move. */
export function palm(h: Hand): Point {
  return { x: (h[WRIST]!.x + h[MIDDLE_MCP]!.x) / 2, y: (h[WRIST]!.y + h[MIDDLE_MCP]!.y) / 2 };
}

/** Thumb tip to index tip, in hand sizes. */
export function pinchDistance(h: Hand): number {
  return dist(h[THUMB_TIP]!, h[INDEX_TIP]!) / handScale(h);
}

/** Thumb tip to middle tip, in hand sizes. */
export function snapDistance(h: Hand): number {
  return dist(h[THUMB_TIP]!, h[MIDDLE_TIP]!) / handScale(h);
}

/**
 * The index finger points away from the palm: its tip is clearly farther from the wrist than its
 * middle joint. A snap needs the index out of the way; a pinch has it bent towards the thumb.
 */
export function indexExtended(h: Hand, margin = 1.12): boolean {
  return dist(h[WRIST]!, h[INDEX_TIP]!) > dist(h[WRIST]!, h[INDEX_PIP]!) * margin;
}

/** Mirror a hand horizontally (for selfie views, where the camera image is flipped). */
export function mirror(h: Hand): Point[] {
  return h.map((p) => ({ ...p, x: 1 - p.x }));
}
