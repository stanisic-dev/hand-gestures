import { Emitter } from "./emitter.js";
import { handScale, indexExtended, isHand, palm, pinchDistance, snapDistance, type Hand, type Point } from "./geometry.js";

/** One detected hand. A bare landmark array works too; then hands are told apart by their order. */
export type HandInput = Hand | { landmarks: Hand; handedness?: string };

export interface GestureConfig {
  /** Thumb–index closer than this (in hand sizes) starts a pinch. */
  pinchOn: number;
  /** …and farther than this ends it. The gap is the hysteresis that stops chatter at the threshold. */
  pinchOff: number;
  /** Zoom factor per unit of vertical drag: factor = exp(dy * zoomGain), dy in frame heights, up = in. */
  zoomGain: number;
  /** Vertical moves smaller than this (frame heights per frame) are treated as jitter. */
  zoomDeadzone: number;
  /** Thumb–middle must be at least this far apart (hand sizes)… */
  snapOpen: number;
  /** …and then closer than this… */
  snapShut: number;
  /** …within this many ms. */
  snapMs: number;
  /** Two palms at least this far apart (in hand sizes)… */
  clapApart: number;
  /** …then closer than this… */
  clapShut: number;
  /** …within this many ms. */
  clapMs: number;
  /** Minimum time between two triggers (snap or clap). */
  cooldownMs: number;
  /** Ignore triggers for this long after the first frame (the camera is still settling, hands are moving in). */
  armMs: number;
  /** A pinched hand that disappears for less than this keeps its pinch (one dropped frame is normal). */
  lostMs: number;
  /** Index counts as extended when tip-to-wrist > PIP-to-wrist × this. */
  indexMargin: number;
  /**
   * Optional: decide which target a pinch steers, from the palm position when it closes. The answer
   * is locked for the whole pinch, so dragging across a boundary never switches targets halfway.
   */
  zoneOf?: (palm: Point) => string;
}

export const DEFAULTS: GestureConfig = {
  pinchOn: 0.42,
  pinchOff: 0.62,
  zoomGain: 4.2,
  zoomDeadzone: 0.0015,
  snapOpen: 0.75,
  snapShut: 0.4,
  snapMs: 420,
  clapApart: 2.5,
  clapShut: 1.0,
  clapMs: 500,
  cooldownMs: 1400,
  armMs: 900,
  lostMs: 150,
  indexMargin: 1.12,
};

export type GestureName = "idle" | "pinch" | "trigger";

export interface GestureEvents {
  pinchstart: { hand: string; point: Point; zone: string | null; time: number };
  pinchmove: { hand: string; point: Point; dy: number; time: number };
  zoom: { hand: string; factor: number; zone: string | null; anchor: Point; time: number };
  pinchend: { hand: string; reason: "open" | "lost"; zoom: number; time: number };
  snap: { hand: string; time: number };
  clap: { point: Point; time: number };
  trigger: { source: "snap" | "clap"; hand: string | null; time: number };
  frame: { time: number; hands: number; gesture: GestureName; pinching: string[] };
}

interface HandState {
  seenAt: number;
  pinched: boolean;
  lastY: number;
  anchor: Point;
  zone: string | null;
  zoom: number;
  snapOpenAt: number;
}

/**
 * Frame-by-frame gesture recognition from hand landmarks. Feed it what the hand tracker returns
 * for every video frame with a timestamp; listen for events. No camera, no DOM, no timers — the
 * clock is whatever `now` you pass, which is what makes it testable on recorded sequences.
 */
export class GestureRecognizer extends Emitter<GestureEvents> {
  readonly config: GestureConfig;
  private hands = new Map<string, HandState>();
  private armedAt: number | null = null;
  private firedAt = -Infinity;
  private clapApartAt = 0;

  constructor(config: Partial<GestureConfig> = {}, onListenerError?: (err: unknown) => void) {
    super(onListenerError);
    this.config = { ...DEFAULTS, ...config };
    if (this.config.pinchOff <= this.config.pinchOn) throw new RangeError("pinchOff must be greater than pinchOn");
    if (this.config.snapOpen <= this.config.snapShut) throw new RangeError("snapOpen must be greater than snapShut");
    if (this.config.clapApart <= this.config.clapShut) throw new RangeError("clapApart must be greater than clapShut");
  }

  /** Forget all state; triggers are ignored for `armMs` after the next frame. */
  reset(): void {
    this.hands.clear();
    this.armedAt = null;
    this.firedAt = -Infinity;
    this.clapApartAt = 0;
  }

  /** Hands currently pinching. */
  get pinching(): string[] {
    return [...this.hands].filter(([, s]) => s.pinched).map(([id]) => id);
  }

  /** Process one frame. Returns the gesture shown for this frame (for a readout). */
  update(input: ReadonlyArray<HandInput>, now: number): GestureName {
    const c = this.config;
    if (this.armedAt === null) this.armedAt = now + c.armMs;
    const armed = () => now >= (this.armedAt as number) && now - this.firedAt >= c.cooldownMs;
    let gesture: GestureName = "idle";

    const frame: { id: string; h: Hand }[] = [];
    input.forEach((item, i) => {
      const h = Array.isArray(item) ? (item as Hand) : (item as { landmarks: Hand }).landmarks;
      const label = Array.isArray(item) ? undefined : (item as { handedness?: string }).handedness;
      if (!isHand(h)) return;
      let id = label ?? String(i);
      if (frame.some((f) => f.id === id)) id = `${id}#${i}`; // two hands with the same label
      frame.push({ id, h });
    });

    // Hands that vanished: keep a pinch through a short dropout, end it after lostMs.
    for (const [id, s] of this.hands) {
      if (frame.some((f) => f.id === id)) continue;
      s.snapOpenAt = 0;
      if (now - s.seenAt >= c.lostMs) {
        if (s.pinched) this.emit("pinchend", { hand: id, reason: "lost", zoom: s.zoom, time: now });
        this.hands.delete(id);
      }
    }

    for (const { id, h } of frame) {
      let s = this.hands.get(id);
      if (!s) {
        s = { seenAt: now, pinched: false, lastY: 0, anchor: { x: 0, y: 0 }, zone: null, zoom: 1, snapOpenAt: 0 };
        this.hands.set(id, s);
      }
      s.seenAt = now;
      const p = palm(h);
      const pinch = pinchDistance(h);

      // ── pinch with hysteresis, drag → zoom ─────────────────
      if (!s.pinched && pinch < c.pinchOn) {
        s.pinched = true;
        s.lastY = p.y;
        s.anchor = p;
        s.zoom = 1;
        s.zone = c.zoneOf ? c.zoneOf(p) : null;
        this.emit("pinchstart", { hand: id, point: p, zone: s.zone, time: now });
      } else if (s.pinched && pinch > c.pinchOff) {
        s.pinched = false;
        this.emit("pinchend", { hand: id, reason: "open", zoom: s.zoom, time: now });
      } else if (s.pinched) {
        const dy = s.lastY - p.y; // camera y grows downward: moving up is positive
        if (Math.abs(dy) > c.zoomDeadzone) {
          s.lastY = p.y;
          const factor = Math.exp(dy * c.zoomGain);
          s.zoom *= factor;
          this.emit("pinchmove", { hand: id, point: p, dy, time: now });
          this.emit("zoom", { hand: id, factor, zone: s.zone, anchor: s.anchor, time: now });
        }
      }
      if (s.pinched) gesture = "pinch";

      // ── snap: thumb + middle collapse fast, index out of the way ──
      if (!s.pinched && indexExtended(h, c.indexMargin)) {
        const d = snapDistance(h);
        if (d > c.snapOpen) {
          s.snapOpenAt = now;
        } else if (d < c.snapShut && s.snapOpenAt && now - s.snapOpenAt <= c.snapMs) {
          s.snapOpenAt = 0;
          if (armed()) {
            this.firedAt = now;
            gesture = "trigger";
            this.emit("snap", { hand: id, time: now });
            this.emit("trigger", { source: "snap", hand: id, time: now });
          }
        }
      } else {
        s.snapOpenAt = 0;
      }
    }

    // ── clap: two palms come together fast ──────────────────
    if (frame.length >= 2) {
      const a = frame[0]!.h;
      const b = frame[1]!.h;
      const pa = palm(a);
      const pb = palm(b);
      const size = (handScale(a) + handScale(b)) / 2;
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y) / size;
      if (d > c.clapApart) {
        this.clapApartAt = now;
      } else if (d < c.clapShut && this.clapApartAt && now - this.clapApartAt <= c.clapMs) {
        this.clapApartAt = 0;
        if (armed()) {
          this.firedAt = now;
          gesture = "trigger";
          const point = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
          this.emit("clap", { point, time: now });
          this.emit("trigger", { source: "clap", hand: null, time: now });
        }
      }
    } else {
      this.clapApartAt = 0;
    }

    this.emit("frame", { time: now, hands: frame.length, gesture, pinching: this.pinching });
    return gesture;
  }
}
