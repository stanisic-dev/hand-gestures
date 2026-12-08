import { GestureRecognizer, drawHand, decodeRecording, encodeRecording } from "./lib/index.js";

const WASM = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm";
const MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const hashTheme = (location.hash.match(/theme=(dark|light)/) || [])[1]; // set when the demo is embedded
root.dataset.theme = hashTheme || localStorage.getItem("hg-theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
const css = (name) => getComputedStyle(root).getPropertyValue(name).trim();

// ── recognizer and what it drives ──────────────────────────
const g = new GestureRecognizer();
const view = { zoom: 1, target: 1, lights: false, ripple: 0, lastHands: [], ids: [], pinching: [] };

g.on("zoom", (e) => { view.target = Math.min(8, Math.max(0.35, view.target * e.factor)); });
g.on("pinchstart", (e) => log(`pinch start (${e.hand})`));
g.on("pinchend", (e) => log(`pinch end ×${e.zoom.toFixed(2)}${e.reason === "lost" ? " (hand lost)" : ""}`));
g.on("snap", () => { log("snap"); flash("c-snap"); });
g.on("clap", () => { log("clap"); flash("c-clap"); });
g.on("trigger", (e) => {
  view.lights = !view.lights;
  view.ripple = performance.now();
  $("k-lights").textContent = view.lights ? "on" : "off";
  $("k-trigger").textContent = e.source;
});
g.on("frame", (e) => {
  view.pinching = e.pinching;
  $("k-hands").textContent = String(e.hands);
  $("c-pinch").classList.toggle("on", e.pinching.length > 0);
});

function log(text) {
  const li = document.createElement("li");
  const t = (performance.now() / 1000).toFixed(1);
  li.innerHTML = `<span>${t}s</span><span></span>`;
  li.lastChild.textContent = text;
  const ul = $("log");
  ul.prepend(li);
  while (ul.children.length > 40) ul.lastChild.remove();
}

function flash(id) {
  const el = $(id);
  el.classList.add("on");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("on"), 700);
}

function status(text, err = false) {
  $("status").textContent = text;
  $("status").classList.toggle("err", err);
}

// ── drawing ────────────────────────────────────────────────
const preview = $("preview");
const pctx = preview.getContext("2d");
const scene = $("scene");
const sctx = scene.getContext("2d");
const video = $("video");
let source = "none"; // "camera" | "replay" | "none"

function fit(canvas) {
  const r = canvas.getBoundingClientRect();
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w: r.width, h: r.height };
}

function drawPreview() {
  const { w, h } = fit(preview);
  pctx.fillStyle = css("--stage");
  pctx.fillRect(0, 0, w, h);
  if (source === "camera" && video.readyState >= 2) {
    pctx.save();
    pctx.translate(w, 0);
    pctx.scale(-1, 1); // selfie view
    const vr = video.videoWidth / video.videoHeight, cr = w / h;
    const sw = vr > cr ? video.videoHeight * cr : video.videoWidth;
    const sh = vr > cr ? video.videoHeight : video.videoWidth / cr;
    pctx.globalAlpha = 0.55;
    pctx.drawImage(video, (video.videoWidth - sw) / 2, (video.videoHeight - sh) / 2, sw, sh, 0, 0, w, h);
    pctx.restore();
  } else if (source === "none") {
    pctx.fillStyle = css("--muted");
    pctx.font = "14px -apple-system, Segoe UI, sans-serif";
    pctx.textAlign = "center";
    pctx.fillText("Start the camera or play the recording", w / 2, h / 2);
  }
  const dark = root.dataset.theme === "dark";
  view.lastHands.forEach((hand, i) => {
    drawHand(pctx, hand, {
      width: w, height: h, mirror: true,
      bone: dark ? "rgba(88,166,255,.95)" : "rgba(9,105,218,.9)",
      joint: dark ? "#e6edf3" : "#1f2328",
      tip: dark ? "#f2cc60" : "#bf8700",
      pinching: view.pinching.includes(view.ids[i] ?? String(i)),
    });
  });
}

function drawScene(now) {
  const { w, h } = fit(scene);
  view.zoom += (view.target - view.zoom) * 0.18;
  $("c-zoom").lastChild.textContent = `Zoom ×${view.zoom.toFixed(2)}`;
  $("k-zoom").textContent = `×${view.zoom.toFixed(2)}`;
  const dark = root.dataset.theme === "dark";
  sctx.fillStyle = view.lights ? (dark ? "#16243a" : "#fff8e1") : css("--stage");
  sctx.fillRect(0, 0, w, h);
  sctx.save();
  sctx.translate(w / 2, h / 2);
  sctx.scale(view.zoom, view.zoom);
  // a small "map": rings, a grid and labelled points, so zoom is easy to read
  sctx.strokeStyle = dark ? "rgba(240,246,252,.12)" : "rgba(31,35,40,.12)";
  sctx.lineWidth = 1 / view.zoom;
  for (let x = -400; x <= 400; x += 40) { sctx.beginPath(); sctx.moveTo(x, -400); sctx.lineTo(x, 400); sctx.stroke(); }
  for (let y = -400; y <= 400; y += 40) { sctx.beginPath(); sctx.moveTo(-400, y); sctx.lineTo(400, y); sctx.stroke(); }
  const accent = css("--accent");
  for (const r of [60, 120, 180]) {
    sctx.strokeStyle = accent;
    sctx.globalAlpha = 0.5;
    sctx.lineWidth = 2 / view.zoom;
    sctx.beginPath(); sctx.arc(0, 0, r, 0, Math.PI * 2); sctx.stroke();
  }
  sctx.globalAlpha = 1;
  const pts = [[0, 0, "origin"], [60, -30, "A"], [-90, 70, "B"], [140, 90, "C"], [-150, -110, "D"], [20, 160, "E"]];
  for (const [x, y, label] of pts) {
    sctx.fillStyle = view.lights ? "#d29922" : accent;
    sctx.beginPath(); sctx.arc(x, y, 6, 0, Math.PI * 2); sctx.fill();
    sctx.fillStyle = css("--fg");
    sctx.font = "12px ui-monospace, Menlo, monospace";
    sctx.fillText(label, x + 10, y + 4);
  }
  sctx.restore();
  const age = now - view.ripple;
  if (view.ripple && age < 700 && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    sctx.strokeStyle = view.lights ? "#d29922" : accent;
    sctx.globalAlpha = 1 - age / 700;
    sctx.lineWidth = 3;
    sctx.beginPath(); sctx.arc(w / 2, h / 2, 20 + age * 0.4, 0, Math.PI * 2); sctx.stroke();
    sctx.globalAlpha = 1;
  }
}

function frame(now) {
  drawPreview();
  drawScene(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ── replay ─────────────────────────────────────────────────
let replayTimer = 0;
async function playRecording() {
  stopCamera();
  cancelAnimationFrame(replayTimer);
  const frames = decodeRecording(await (await fetch("recording.json")).text());
  g.reset();
  view.target = 1;
  source = "replay";
  status("Playing a recorded session: pinch-drag up, pinch-drag down, snap, then a clap. The recognizer sees exactly what it would see from a camera.");
  const start = performance.now();
  let i = 0;
  const tick = () => {
    const t = performance.now() - start;
    while (i < frames.length && frames[i].t <= t) {
      const f = frames[i++];
      view.lastHands = f.hands;
      view.ids = f.hands.map((_, k) => String(k));
      g.update(f.hands, f.t);
    }
    if (i < frames.length) replayTimer = requestAnimationFrame(tick);
    else { status("Recording finished. Play it again, or start the camera and try it yourself."); }
  };
  replayTimer = requestAnimationFrame(tick);
}

// ── camera ─────────────────────────────────────────────────
let landmarker = null;
let stream = null;
let camRaf = 0;
let recording = null;

async function startCamera() {
  cancelAnimationFrame(replayTimer);
  const btn = $("cam");
  btn.disabled = true;
  try {
    // MediaPipe needs WebGL for image conversion even on the CPU delegate; without it every frame
    // fails later with an unreadable error, so check first.
    const probe = document.createElement("canvas");
    if (!probe.getContext("webgl2") && !probe.getContext("webgl")) throw new Error("This needs WebGL. Turn on hardware acceleration in your browser.");
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot open a camera here (it needs HTTPS).");
    status("Loading MediaPipe hand tracking (about 8 MB, once)…");
    if (!landmarker) {
      const vision = await import("@mediapipe/tasks-vision");
      const files = await vision.FilesetResolver.forVisionTasks(WASM);
      const open = (delegate) => vision.HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL, delegate },
        runningMode: "VIDEO", numHands: 2, minHandDetectionConfidence: 0.6, minTrackingConfidence: 0.6,
      });
      try { landmarker = await open("GPU"); } catch { landmarker = await open("CPU"); }
    }
    status("Asking for the camera…");
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } });
    video.srcObject = stream;
    await video.play();
    g.reset();
    view.target = 1;
    source = "camera";
    btn.querySelector("span").textContent = "Stop camera";
    btn.disabled = false;
    $("rec").disabled = false;
    status("Camera on. Show your hand. Pinch and move up or down, snap, or clap.");
    let last = 0, frames = 0, fpsAt = performance.now(), misses = 0;
    const loop = () => {
      camRaf = requestAnimationFrame(loop);
      const now = performance.now();
      if (now - last < 1000 / 30 || video.readyState < 2) return;
      last = now;
      let res;
      try { res = landmarker.detectForVideo(video, now); misses = 0; }
      catch (err) { if (++misses > 20) { stopCamera(); status(`Hand tracking stopped: ${String(err).split("\n")[0]}`, true); } return; }
      const hands = (res.landmarks || []).map((landmarks, i) => ({ landmarks, handedness: res.handednesses?.[i]?.[0]?.categoryName }));
      view.lastHands = res.landmarks || [];
      view.ids = hands.map((h, k) => h.handedness ?? String(k));
      g.update(hands, now);
      if (recording) {
        recording.frames.push({ t: now - recording.start, hands: res.landmarks || [] });
        if (now - recording.start > 10_000) finishRecording();
      }
      frames++;
      if (now - fpsAt > 500) { $("fps").textContent = `${Math.round((frames * 1000) / (now - fpsAt))} fps`; frames = 0; fpsAt = now; }
    };
    camRaf = requestAnimationFrame(loop);
  } catch (err) {
    btn.disabled = false;
    const name = err && err.name;
    status(name === "NotAllowedError" ? "Camera permission was denied. You can still play the recording." :
      name === "NotFoundError" ? "No camera found. Try the recording instead." : `Could not start: ${err.message || err}`, true);
  }
}

function stopCamera() {
  cancelAnimationFrame(camRaf);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  if (source === "camera") { source = "none"; view.lastHands = []; }
  $("cam").querySelector("span").textContent = "Start camera";
  $("rec").disabled = true;
  $("fps").textContent = "";
  recording = null;
}

function finishRecording() {
  const blob = new Blob([JSON.stringify(encodeRecording(recording.frames))], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "hand-recording.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  status(`Saved ${recording.frames.length} frames as hand-recording.json. It replays with decodeRecording() and replay().`);
  recording = null;
  $("rec").querySelector("span").textContent = "Record 10 s";
}

$("cam").onclick = () => (source === "camera" ? (stopCamera(), status("Camera off.")) : startCamera());
$("replay").onclick = playRecording;
$("rec").onclick = () => {
  if (recording) return finishRecording();
  recording = { start: performance.now(), frames: [] };
  $("rec").querySelector("span").textContent = "Stop and save";
  status("Recording landmarks (not video) for 10 seconds…");
};
$("theme").onclick = () => {
  root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("hg-theme", root.dataset.theme);
};
addEventListener("pagehide", stopCamera);
