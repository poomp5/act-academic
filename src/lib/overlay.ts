// Canvas drawing for the camera overlay: fake face-scan HUD and hand skeleton.
import type { NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { VisionFrame } from "./useVision";

const GOLD = "#f5d48a";
const GREEN = "#4ade80";
const MONO = "600 13px ui-monospace, SFMono-Regular, Menlo, monospace";

let cachedFont = "";
/** canvas can't read CSS variables, so borrow the body's resolved (Kanit) font */
function bodyFont() {
  if (!cachedFont) cachedFont = getComputedStyle(document.body).fontFamily || "sans-serif";
  return cachedFont;
}

export type Box = { x0: number; y0: number; x1: number; y1: number; cx: number; cy: number; size: number };

export function faceBox(lms: NormalizedLandmark[], map: VisionFrame["map"]): Box {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const p of lms) {
    const [x, y] = map(p.x, p.y);
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const size = Math.max(x1 - x0, y1 - y0) * 1.35;
  return { x0: cx - size / 2, y0: cy - size / 2, x1: cx + size / 2, y1: cy + size / 2, cx, cy, size };
}

export function drawOtherFace(ctx: CanvasRenderingContext2D, b: Box) {
  ctx.save();
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.strokeRect(b.x0, b.y0, b.size, b.size);
  ctx.setLineDash([]);
  ctx.font = MONO;
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fillText("NOT TARGET", b.x0, b.y0 - 8);
  ctx.restore();
}

export function drawTargetFace(
  f: VisionFrame,
  lms: NormalizedLandmark[],
  b: Box,
  progress: number,
  granted: boolean,
) {
  const { ctx, map, now } = f;
  const color = granted ? GREEN : GOLD;
  const rgb = granted ? "74,222,128" : "245,212,138";
  ctx.save();

  // face mesh (fades in as the scan progresses)
  ctx.lineWidth = 0.6;
  ctx.strokeStyle = `rgba(${rgb},${0.08 + Math.min(1, progress * 1.5) * 0.22})`;
  ctx.beginPath();
  for (const c of f.faceMesh) {
    const [ax, ay] = map(lms[c.start].x, lms[c.start].y);
    const [bx, by] = map(lms[c.end].x, lms[c.end].y);
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
  }
  ctx.stroke();

  // scan line (ping-pong) + landmarks lighting up near it
  const phase = (now / 1300) % 2;
  const sy = b.y0 + b.size * (phase < 1 ? phase : 2 - phase);
  if (!granted) {
    ctx.fillStyle = "#fff";
    for (let i = 0; i < lms.length; i += 2) {
      const [x, y] = map(lms[i].x, lms[i].y);
      const d = Math.abs(y - sy);
      if (d < 28) {
        ctx.globalAlpha = 1 - d / 28;
        ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
    }
    ctx.globalAlpha = 1;
    const g = ctx.createLinearGradient(0, sy - 40, 0, sy);
    g.addColorStop(0, `rgba(${rgb},0)`);
    g.addColorStop(1, `rgba(${rgb},0.25)`);
    ctx.fillStyle = g;
    ctx.fillRect(b.x0, sy - 40, b.size, 40);
    ctx.shadowColor = color;
    ctx.shadowBlur = 16;
    ctx.fillStyle = color;
    ctx.fillRect(b.x0, sy - 1, b.size, 2);
  }

  // rotating dashed ring
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.strokeStyle = `rgba(${rgb},0.55)`;
  ctx.lineWidth = 2;
  ctx.setLineDash([14, 10]);
  ctx.lineDashOffset = -now / 25;
  ctx.beginPath();
  ctx.arc(b.cx, b.cy, b.size * 0.74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // corner brackets
  const L = b.size * 0.2;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const [x, y, dx, dy] of [
    [b.x0, b.y0, 1, 1],
    [b.x1, b.y0, -1, 1],
    [b.x0, b.y1, 1, -1],
    [b.x1, b.y1, -1, -1],
  ]) {
    ctx.moveTo(x, y + dy * L);
    ctx.lineTo(x, y);
    ctx.lineTo(x + dx * L, y);
  }
  ctx.stroke();

  // progress bar
  ctx.shadowBlur = 0;
  const barY = b.y1 + 14;
  ctx.fillStyle = "rgba(0,0,0,0.5)";
  ctx.fillRect(b.x0, barY, b.size, 8);
  ctx.fillStyle = color;
  ctx.fillRect(b.x0, barY, b.size * progress, 8);
  ctx.font = "700 15px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillStyle = color;
  ctx.fillText(granted ? "✔ VERIFIED" : `SCANNING ${Math.floor(progress * 100)}%`, b.x0, barY + 28);

  // fake readouts
  const lines: [string, string][] = [["TARGET", "LOCKED"], ["LANDMARKS", String(lms.length)]];
  if (progress > 0.3) lines.push(["DEPTH MAP", "OK"]);
  if (progress > 0.55) lines.push(["LIVENESS", "PASS"]);
  if (progress > 0.75) lines.push(["MATCH", `${(90 + progress * 9.8).toFixed(1)}%`]);
  ctx.font = MONO;
  const right = b.x1 + 190 < f.W;
  const tx = right ? b.x1 + 18 : b.x0 - 190;
  lines.forEach(([k, v], i) => {
    const y = b.y0 + 16 + i * 22;
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(tx - 6, y - 14, 178, 20);
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillText(k, tx, y);
    ctx.fillStyle = color;
    ctx.fillText(v, tx + 100, y);
  });

  ctx.restore();
}

/** Centre reticle while no face is found. */
export function drawSearching(f: VisionFrame) {
  const { ctx, W, H, now } = f;
  const r = Math.min(W, H) * 0.18;
  const cx = W / 2;
  const cy = H * 0.45;
  ctx.save();
  ctx.strokeStyle = "rgba(245,212,138,0.8)";
  ctx.shadowColor = GOLD;
  ctx.shadowBlur = 14;
  ctx.lineWidth = 3;
  const a = now / 600;
  for (let k = 0; k < 3; k++) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, a + (k * Math.PI * 2) / 3, a + (k * Math.PI * 2) / 3 + 1.2);
    ctx.stroke();
  }
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(245,212,138,0.4)";
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.75, -a * 1.4, -a * 1.4 + 4.5);
  ctx.moveTo(cx - r * 1.25, cy);
  ctx.lineTo(cx - r * 0.85, cy);
  ctx.moveTo(cx + r * 0.85, cy);
  ctx.lineTo(cx + r * 1.25, cy);
  ctx.moveTo(cx, cy - r * 1.25);
  ctx.lineTo(cx, cy - r * 0.85);
  ctx.moveTo(cx, cy + r * 0.85);
  ctx.lineTo(cx, cy + r * 1.25);
  ctx.stroke();
  ctx.restore();
}

export function drawHand(f: VisionFrame, lms: NormalizedLandmark[], primary: boolean, grabbed: boolean) {
  const { ctx, map } = f;
  ctx.save();
  ctx.lineCap = "round";
  ctx.shadowColor = GOLD;
  ctx.shadowBlur = primary ? 20 : 0;
  ctx.strokeStyle = primary ? (grabbed ? "#fff3c4" : GOLD) : "rgba(255,255,255,0.3)";
  ctx.lineWidth = primary ? 5 : 2;
  ctx.beginPath();
  for (const c of f.handLinks) {
    const [ax, ay] = map(lms[c.start].x, lms[c.start].y);
    const [bx, by] = map(lms[c.end].x, lms[c.end].y);
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
  }
  ctx.stroke();
  ctx.fillStyle = primary ? "#fff" : "rgba(255,255,255,0.4)";
  for (const p of lms) {
    const [x, y] = map(p.x, p.y);
    ctx.beginPath();
    ctx.arc(x, y, primary ? 4.5 : 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  if (primary) {
    const [px, py] = map(lms[9].x, lms[9].y);
    ctx.strokeStyle = grabbed ? "#fff" : GOLD;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(px, py, grabbed ? 46 : 34 + Math.sin(f.now / 200) * 4, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Faint band on the left showing where to raise the hand. */
export function drawGrabZone(f: VisionFrame, zone: number, visible: number) {
  if (visible <= 0) return;
  const { ctx, W, H, now } = f;
  const x = W * zone;
  ctx.save();
  ctx.globalAlpha = visible * (0.7 + Math.sin(now / 400) * 0.3);
  const g = ctx.createLinearGradient(0, 0, x, 0);
  g.addColorStop(0, "rgba(245,212,138,0.4)");
  g.addColorStop(1, "rgba(245,212,138,0.05)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, x, H);
  ctx.shadowColor = "#000";
  ctx.shadowBlur = 6;
  ctx.strokeStyle = "rgba(245,212,138,0.9)";
  ctx.setLineDash([12, 12]);
  ctx.lineDashOffset = -now / 40;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, H);
  ctx.stroke();
  ctx.setLineDash([]);
  // plain label, no emoji
  ctx.globalAlpha = visible;
  ctx.shadowBlur = 12;
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = `500 ${Math.round(Math.max(18, W * 0.017))}px ${bodyFont()}`;
  ctx.fillText("ยกมือตรงนี้", x / 2, H * 0.42);
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  ctx.font = `300 ${Math.round(Math.max(13, W * 0.011))}px ${bodyFont()}`;
  ctx.fillText("แล้วปัดไปทางขวา", x / 2, H * 0.42 + Math.max(26, W * 0.022));
  ctx.restore();
}
