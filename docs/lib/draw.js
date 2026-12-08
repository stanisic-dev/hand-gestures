import { HAND_CONNECTIONS, INDEX_TIP, MIDDLE_TIP, THUMB_TIP } from "./geometry.js";
/** Draw one hand skeleton onto a 2D context. */
export function drawHand(ctx, hand, o) {
    const m = o.mirror ?? true;
    const X = (x) => (m ? 1 - x : x) * o.width;
    const Y = (y) => y * o.height;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineWidth = o.lineWidth ?? 3;
    ctx.strokeStyle = o.bone ?? "rgba(88,166,255,0.9)";
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) {
        const p = hand[a];
        const q = hand[b];
        if (!p || !q)
            continue;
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
        const t = hand[THUMB_TIP];
        const i = hand[INDEX_TIP];
        ctx.strokeStyle = o.tip ?? "#f2cc60";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc((X(t.x) + X(i.x)) / 2, (Y(t.y) + Y(i.y)) / 2, 14, 0, Math.PI * 2);
        ctx.stroke();
    }
    ctx.restore();
}
