import { HAND_CONNECTIONS, INDEX_TIP, MIDDLE_TIP, THUMB_TIP, type Hand } from "./geometry.js";

export interface DrawOptions {
  /** Canvas size in CSS pixels; landmarks are scaled from 0..1 to this. */
  width: number;
  height: number;
  /** Draw mirrored, like a selfie preview. Default true. */
  mirror?: boolean;
  bone?: string;
  joint?: string;
  /** Colour for the thumb, index and middle tips (the ones gestures use). */
  tip?: string;
  /** Highlight the thumb–index pair (while pinching). */
  pinching?: boolean;
  lineWidth?: number;
}

/** Draw one hand skeleton onto a 2D context. */
export function drawHand(ctx: CanvasRenderingContext2D, hand: Hand, o: DrawOptions): void {
  const m = o.mirror ?? true;
  const X = (x: number) => (m ? 1 - x : x) * o.width;
  const Y = (y: number) => y * o.height;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = o.lineWidth ?? 3;
  ctx.strokeStyle = o.bone ?? "rgba(88,166,255,0.9)";
  ctx.beginPath();
  for (const [a, b] of HAND_CONNECTIONS) {
    const p = hand[a];
    const q = hand[b];
    if (!p || !q) continue;
    ctx.moveTo(X(p.x), Y(p.y));
    ctx.lineTo(X(q.x), Y(q.y));
  }
  ctx.stroke();
  hand.forEach((p, i) => {
    const special = i === THUMB_TIP || i === INDEX_TIP || i === MIDDLE_TIP;
    ctx.fillStyle = special ? (o.tip ?? "#f2cc60") : (o.joint ?? "#e6edf3");
    ctx.beginPath();
    ctx.arc(X(p.x), Y(p.y), special ? 5 : 3.2, 0, Math.PI * 2);
    ctx.fill();
  });
  if (o.pinching) {
    const t = hand[THUMB_TIP]!;
    const i = hand[INDEX_TIP]!;
    ctx.strokeStyle = o.tip ?? "#f2cc60";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc((X(t.x) + X(i.x)) / 2, (Y(t.y) + Y(i.y)) / 2, 14, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
