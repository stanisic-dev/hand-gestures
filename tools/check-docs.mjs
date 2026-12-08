// CI guard: the demo in docs/ runs exactly the code `npm run build` produces, and its recording replays.
import { readFileSync, readdirSync, existsSync } from "node:fs";
let bad = 0;
for (const f of readdirSync("dist").filter((f) => f.endsWith(".js"))) {
  if (!existsSync(`docs/lib/${f}`) || readFileSync(`dist/${f}`, "utf8") !== readFileSync(`docs/lib/${f}`, "utf8")) {
    console.error(`docs/lib/${f} is out of date, run npm run demo`);
    bad++;
  }
}
const { decodeRecording, GestureRecognizer, replay } = await import("../dist/index.js");
const log = replay(new GestureRecognizer(), decodeRecording(readFileSync("docs/recording.json", "utf8")));
for (const t of ["pinchstart", "zoom", "snap", "clap"]) if (!log.some((e) => e.type === t)) { console.error(`docs/recording.json has no ${t}`); bad++; }
const html = readFileSync("docs/index.html", "utf8");
if (!/"integrity":\s*\{\s*"https:\/\/cdn\.jsdelivr\.net\/npm\/@mediapipe\/tasks-vision@[\d.]+\/vision_bundle\.mjs":\s*"sha384-/.test(html)) { console.error("import map lost its SRI hash"); bad++; }
if (bad) process.exit(1);
console.log("docs ok");
