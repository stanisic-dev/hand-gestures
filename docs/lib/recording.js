const r4 = (x) => Math.round(x * 1e4) / 1e4;
export function encodeRecording(frames) {
    return {
        v: 1,
        frames: frames.map((f) => [Math.round(f.t), f.hands.map((h) => h.flatMap((p) => [r4(p.x), r4(p.y), r4(p.z ?? 0)]))]),
    };
}
export function decodeRecording(rec) {
    const r = typeof rec === "string" ? JSON.parse(rec) : rec;
    if (!r || r.v !== 1 || !Array.isArray(r.frames))
        throw new Error("not a v1 hand recording");
    return r.frames.map(([t, hands]) => ({
        t,
        hands: hands.map((flat) => {
            if (flat.length !== 63)
                throw new Error("a hand needs 21 landmarks");
            const out = [];
            for (let i = 0; i < 63; i += 3)
                out.push({ x: flat[i], y: flat[i + 1], z: flat[i + 2] });
            return out;
        }),
    }));
}
/**
 * Run a recording through a recognizer and collect every event except `frame`.
 * `offset` shifts the clock (a recognizer arms itself on the first frame it sees).
 */
export function replay(recognizer, frames, offset = 0) {
    const log = [];
    const types = ["pinchstart", "pinchmove", "zoom", "pinchend", "snap", "clap", "trigger"];
    const offs = types.map((type) => recognizer.on(type, (e) => log.push({ type, ...e })));
    try {
        for (const f of frames)
            recognizer.update(f.hands, f.t + offset);
    }
    finally {
        offs.forEach((off) => off());
    }
    return log;
}
