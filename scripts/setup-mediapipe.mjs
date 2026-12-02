// Copies MediaPipe WASM into /public and downloads the hand model once,
// so the opening ceremony works without internet at the venue.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";

const out = "public/mediapipe";
mkdirSync(`${out}/wasm`, { recursive: true });
cpSync("node_modules/@mediapipe/tasks-vision/wasm", `${out}/wasm`, { recursive: true });

const models = {
  "hand_landmarker.task":
    "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task",
  "face_landmarker.task":
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
};
for (const [name, url] of Object.entries(models)) {
  const file = `${out}/${name}`;
  if (existsSync(file)) continue;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${name} download failed: ${res.status}`);
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}
console.log("mediapipe assets ready");
