"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useVision, type VisionFrame, type VisionMode } from "@/lib/useVision";
import { drawGrabZone, drawHand, drawOtherFace, drawSearching, drawTargetFace, faceBox } from "@/lib/overlay";
import { sfx } from "@/lib/sfx";
import { CONFIG } from "@/config";
import Reveal from "./Reveal";

type Phase = "start" | "scan" | "granted" | "slide" | "opened";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const OPEN_AT = 0.97;
const GRANTED_HOLD_MS = 2400;

export default function Ceremony() {
  const [phase, setPhase] = useState<Phase>("start");
  const phaseRef = useRef<Phase>("start");
  const setPhaseBoth = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  // ---------- face scan state ----------
  const scanRef = useRef({ lock: null as null | { x: number; y: number }, progress: 0, lastT: 0, lastBlip: 0, missing: 0 });
  const [faceCount, setFaceCount] = useState(0);
  const faceCountRef = useRef(0);
  const scanPct = useMotionValue(0);
  const scanPctText = useTransform(scanPct, (v) => `${Math.floor(v * 100)}%`);
  const verifiedXRef = useRef(0.5);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  // ---------- slider state ----------
  const [grabbed, setGrabbed] = useState(false);
  const grabbedRef = useRef<false | "hand" | "mouse">(false);
  const lastPalmRef = useRef<null | { x: number; y: number }>(null);
  const lastSeenRef = useRef(0);
  const openRef = useRef<() => void>(() => {});
  const grantRef = useRef<() => void>(() => {});

  const target = useMotionValue(0);
  const progress = useSpring(target, { stiffness: 320, damping: 32 });
  const knobLeft = useTransform(progress, (p) => `calc(${p} * (100% - var(--knob)))`);
  const fillWidth = useTransform(progress, (p) => `calc(${p} * (100% - var(--knob)) + var(--knob))`);
  const edgeGlow = useTransform(progress, (p) => p);

  const release = useCallback(() => {
    if (!grabbedRef.current) return;
    grabbedRef.current = false;
    lastPalmRef.current = null;
    setGrabbed(false);
    target.set(0);
    sfx.stopRiser();
  }, [target]);

  // ---------- per-frame logic + drawing ----------
  const onFrame = useCallback(
    (f: VisionFrame) => {
      const ph = phaseRef.current;

      if (f.mode === "face") {
        const s = scanRef.current;
        const dt = Math.min(100, s.lastT ? f.now - s.lastT : 0);
        s.lastT = f.now;
        const boxes = f.faces.map((l) => faceBox(l, f.map));
        if (faceCountRef.current !== boxes.length) {
          faceCountRef.current = boxes.length;
          setFaceCount(boxes.length);
        }

        if (boxes.length) {
          s.missing = 0;
          // keep following the locked face; otherwise pick the one closest to the centre
          let idx = -1;
          const lock = s.lock;
          if (lock) {
            let best = Infinity;
            boxes.forEach((b, i) => {
              const d = Math.hypot(b.cx - lock.x * f.W, b.cy - lock.y * f.H);
              if (d < best && d < f.W * 0.2) {
                best = d;
                idx = i;
              }
            });
          }
          if (idx < 0) {
            let best = Infinity;
            boxes.forEach((b, i) => {
              const d = Math.hypot(b.cx - f.W / 2, (b.cy - f.H / 2) * 0.5);
              if (d < best) {
                best = d;
                idx = i;
              }
            });
            if (ph === "scan") sfx.lockOn();
          }
          const b = boxes[idx];
          s.lock = { x: b.cx / f.W, y: b.cy / f.H };

          if (ph === "scan") {
            s.progress = Math.min(1, s.progress + dt / CONFIG.scanMs);
            if (f.now - s.lastBlip > 180) {
              s.lastBlip = f.now;
              sfx.blip(1100 + s.progress * 1400);
            }
          }
          boxes.forEach((o, i) => i !== idx && drawOtherFace(f.ctx, o));
          drawTargetFace(f, f.faces[idx], b, s.progress, ph === "granted");
          if (ph === "scan" && s.progress >= 1) grantRef.current();
        } else {
          s.missing += dt;
          if (s.missing > 600 && s.lock) {
            s.lock = null;
            if (ph === "scan") sfx.lost();
          }
          if (ph === "scan" && s.missing > 300) s.progress = Math.max(0, s.progress - dt / 1500);
          if (ph === "scan") drawSearching(f);
        }
        scanPct.set(s.progress);
        return;
      }

      if (f.mode === "hand" && ph === "slide") {
        const palms = f.hands.map((l) => {
          const [x, y] = f.map(l[9].x, l[9].y);
          return { x: x / f.W, y: y / f.H };
        });
        // the hand we follow: continuity while grabbed, else nearest to the verified person
        let idx = -1;
        let best = Infinity;
        const ref = lastPalmRef.current;
        palms.forEach((p, i) => {
          const d = ref ? Math.hypot(p.x - ref.x, p.y - ref.y) : Math.abs(p.x - verifiedXRef.current);
          if (d < best) {
            best = d;
            idx = i;
          }
        });

        drawGrabZone(f, CONFIG.grabZone, grabbedRef.current ? 0 : 1);
        f.hands.forEach((l, i) => drawHand(f, l, i === idx, !!grabbedRef.current));

        if (idx >= 0) {
          const hand = palms[idx];
          lastSeenRef.current = f.now;
          if (grabbedRef.current === "mouse") return;
          if (!grabbedRef.current && hand.x < CONFIG.grabZone) {
            grabbedRef.current = "hand";
            setGrabbed(true);
            sfx.tick();
          }
          if (grabbedRef.current === "hand") {
            lastPalmRef.current = hand;
            const p = clamp01((hand.x - CONFIG.swipeStart) / (CONFIG.swipeEnd - CONFIG.swipeStart));
            target.set(p);
            sfx.setRiser(p);
            if (p >= OPEN_AT) openRef.current();
          }
        } else if (f.now - lastSeenRef.current > CONFIG.releaseAfterMs && grabbedRef.current === "hand") {
          release();
        }
      }
    },
    [release, scanPct, target],
  );

  const visionMode: VisionMode =
    phase === "scan" || phase === "granted" ? "face" : phase === "slide" ? "hand" : "off";
  // camera zoom: 1 = whole frame visible. Adjust live with - / = (saved in this browser)
  const [zoom, setZoom] = useState(CONFIG.cameraZoom);
  useEffect(() => {
    const saved = Number(localStorage.getItem("cameraZoom"));
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (saved > 0) setZoom(saved);
  }, []);
  const [zoomToast, setZoomToast] = useState(false);
  const changeZoom = useCallback((d: number) => {
    setZoom((z) => {
      const nz = Math.round(Math.min(2.5, Math.max(0.4, z + d)) * 100) / 100;
      localStorage.setItem("cameraZoom", String(nz));
      return nz;
    });
    setZoomToast(true);
  }, []);
  useEffect(() => {
    if (!zoomToast) return;
    const t = setTimeout(() => setZoomToast(false), 1200);
    return () => clearTimeout(t);
  }, [zoomToast, zoom]);

  const { videoRef, bgVideoRef, canvasRef, status, error, start, stop } = useVision(visionMode, onFrame, zoom);

  // ---------- phase transitions ----------
  const grant = useCallback(() => {
    if (phaseRef.current !== "scan") return;
    const s = scanRef.current;
    s.progress = 1;
    scanPct.set(1);
    verifiedXRef.current = s.lock?.x ?? 0.5;
    setPhaseBoth("granted");
    sfx.granted();
    timers.current.push(setTimeout(() => setPhaseBoth("slide"), GRANTED_HOLD_MS));
  }, [scanPct]);

  const open = useCallback(() => {
    if (phaseRef.current !== "slide") return;
    setPhaseBoth("opened");
    grabbedRef.current = false;
    setGrabbed(false);
    target.set(1);
    sfx.stopRiser(true);
    sfx.impact(1);
    sfx.whoosh(1.4);
    sfx.playMusic(2500);
    timers.current.push(setTimeout(stop, 1500));
  }, [target, stop]);

  useEffect(() => {
    openRef.current = open;
    grantRef.current = grant;
  }, [open, grant]);

  const resetState = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    scanRef.current = { lock: null, progress: 0, lastT: 0, lastBlip: 0, missing: 0 };
    scanPct.set(0);
    target.jump(0);
    progress.jump(0);
    lastPalmRef.current = null;
    grabbedRef.current = false;
    setGrabbed(false);
  }, [scanPct, target, progress]);

  const begin = useCallback(() => {
    sfx.unlock();
    resetState();
    setPhaseBoth("scan");
    void start();
  }, [start, resetState]);

  const reset = useCallback(() => {
    sfx.stopMusic();
    sfx.stopRiser(true);
    stop();
    resetState();
    setPhaseBoth("scan");
    void start();
  }, [start, stop, resetState]);

  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  // keyboard: Enter/Space start · → skip step · R reset · M music · F fullscreen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const ph = phaseRef.current;
      const next = k === "arrowright" || k === "enter" || k === " ";
      if (k === "f") toggleFullscreen();
      else if (ph === "start" && next) begin();
      else if (ph === "scan" && next) grant();
      else if (ph === "slide" && next) open();
      else if (k === "r" && ph !== "start") reset();
      else if (k === "m") sfx.toggleMusic();
      else if (k === "-" || k === "_") changeZoom(-0.05);
      else if (k === "=" || k === "+") changeZoom(0.05);
      else if (k === "0") changeZoom(1 - zoomRef.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [begin, grant, open, reset, changeZoom]);

  // mouse / touch drag fallback on the knob
  const trackRef = useRef<HTMLDivElement>(null);
  const onKnobDown = (e: React.PointerEvent) => {
    if (phaseRef.current !== "slide") return;
    e.preventDefault();
    grabbedRef.current = "mouse";
    setGrabbed(true);
    sfx.tick();
    const rect = trackRef.current!.getBoundingClientRect();
    const knob = rect.height;
    const move = (ev: PointerEvent) => {
      const p = clamp01((ev.clientX - rect.left - knob / 2) / (rect.width - knob));
      target.set(p);
      sfx.setRiser(p);
      if (p >= OPEN_AT) {
        up();
        open();
      }
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (phaseRef.current === "slide") release();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const opened = phase === "opened";
  const scanning = phase === "scan";

  return (
    <main className="fixed inset-0 overflow-hidden bg-black text-white select-none">
      {/* full-screen camera + overlay */}
      <video ref={bgVideoRef} playsInline muted className="cam-bg" />
      <video
        ref={videoRef}
        playsInline
        muted
        className="cam-full"
        style={{ transform: `scale(${zoom}) scaleX(-1)` }}
      />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      <div className="vignette" />
      {phase === "slide" && <motion.div className="edge-glow" style={{ opacity: edgeGlow }} />}
      {(scanning || phase === "granted") && <div className={`hud-frame ${phase === "granted" ? "hud-ok" : ""}`} />}

      {/* ---------- scan HUD ---------- */}
      <AnimatePresence>
        {scanning && (
          <motion.div key="scan" className="pointer-events-none absolute inset-0 z-20" exit={{ opacity: 0 }}>
            <div className="absolute left-[3vw] top-[3vw] flex items-center gap-3 font-mono text-sm tracking-[0.3em] text-white/80">
              <span className="rec-dot" /> FACE VERIFICATION
            </div>
            <div className="absolute left-[3vw] top-[calc(3vw+1.8rem)] font-thai text-[clamp(1.4rem,2.6vw,2.6rem)] font-semibold gold-text">
              {CONFIG.scanTitle}
            </div>
            <div className="absolute inset-x-0 bottom-[6vh] flex flex-col items-center gap-2 text-center">
              {faceCount === 0 ? (
                <div className="hud-pill font-thai">กำลังค้นหาใบหน้า… กรุณายืนตรงกลางเฟรม</div>
              ) : (
                <div className="hud-pill font-thai">
                  {faceCount > 1 && <span className="text-white/70">พบ {faceCount} คน · ล็อกคนตรงกลาง · </span>}
                  กำลังสแกนใบหน้า <motion.span className="font-mono text-[var(--gold)]">{scanPctText}</motion.span>
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------- access granted ---------- */}
      <AnimatePresence>
        {phase === "granted" && (
          <motion.div
            key="granted"
            className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
            exit={{ opacity: 0, scale: 1.1, transition: { duration: 0.4 } }}
          >
            <motion.div
              className="absolute inset-0 bg-[#4ade80]"
              initial={{ opacity: 0.45 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.6 }}
            />
            <motion.div
              className="granted-card"
              initial={{ scale: 0.4, opacity: 0, filter: "blur(20px)" }}
              animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
              transition={{ type: "spring", stiffness: 260, damping: 18 }}
            >
              <svg viewBox="0 0 52 52" className="h-[12vh] w-[12vh]">
                <motion.circle
                  cx="26"
                  cy="26"
                  r="24"
                  fill="none"
                  stroke="#4ade80"
                  strokeWidth="3"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.5 }}
                />
                <motion.path
                  d="M15 27 l7 7 l15 -16"
                  fill="none"
                  stroke="#4ade80"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.4, delay: 0.4 }}
                />
              </svg>
              <div className="font-mono text-sm tracking-[0.5em] text-[#4ade80]">ACCESS GRANTED</div>
              <div className="font-thai text-[clamp(1.8rem,4vw,4rem)] font-semibold leading-tight">ยืนยันตัวตนสำเร็จ</div>
              <div className="font-thai text-[clamp(1rem,2vw,2rem)] text-white/85">ยินดีต้อนรับ {CONFIG.verifiedName}</div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------- faint slider over the camera ---------- */}
      <AnimatePresence>
        {phase === "slide" && (
          <motion.div
            key="slide"
            className="absolute inset-0 z-20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.15, filter: "blur(12px)", transition: { duration: 0.35 } }}
          >
            <div className="absolute inset-x-0 top-[6vh] flex flex-col items-center gap-2 text-center">
              <h1 className="font-thai text-[clamp(1.6rem,3.6vw,3.6rem)] font-semibold gold-text">{CONFIG.promptTitle}</h1>
              <p className="font-display text-[clamp(0.8rem,1.3vw,1.3rem)] uppercase tracking-[0.25em] text-white/70 [text-shadow:0_2px_8px_#000]">
                {CONFIG.promptSub}
              </p>
            </div>
            <div className="absolute inset-x-0 bottom-[8vh] flex justify-center">
              <div ref={trackRef} className="slider-track" data-grab={grabbed || undefined}>
                <motion.div className="slider-fill" style={{ width: fillWidth }} />
                <div className="slider-chevrons font-display">
                  <span>›</span>
                  <span>›</span>
                  <span>›</span>
                  <span className="ml-4 text-[0.55em] tracking-[0.4em]">SWIPE TO OPEN</span>
                </div>
                <motion.div className="slider-knob" style={{ left: knobLeft }} onPointerDown={onKnobDown}>
                  <HandIcon />
                </motion.div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {opened && <Reveal />}

      {/* zoom indicator */}
      <AnimatePresence>
        {zoomToast && (
          <motion.div
            key="zoom"
            className="absolute right-4 top-4 z-50 rounded-full bg-black/70 px-4 py-2 font-mono text-sm"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
          >
            CAMERA ZOOM {Math.round(zoom * 100)}%
          </motion.div>
        )}
      </AnimatePresence>

      {/* camera status */}
      {!opened && phase !== "start" && status !== "ready" && (
        <div className="absolute bottom-4 left-4 z-40 rounded-full bg-black/60 px-4 py-2 font-thai text-sm">
          {status === "loading" && "กำลังเปิดกล้อง / โหลดโมเดล…"}
          {status === "error" && `กล้องใช้ไม่ได้: ${error} — กด → เพื่อข้ามขั้น`}
        </div>
      )}

      {/* ---------- start ---------- */}
      <AnimatePresence>
        {phase === "start" && (
          <motion.div
            key="start"
            className="start-bg absolute inset-0 z-50 flex flex-col items-center justify-center gap-8"
            exit={{ opacity: 0, transition: { duration: 0.5 } }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" className="h-[18vh] drop-shadow-[0_0_30px_rgba(245,212,138,.5)]" />
            <button onClick={begin} className="start-btn font-thai">
              เริ่มระบบ
            </button>
            <p className="text-center font-thai text-sm text-white/60">
              เปิดกล้อง + เสียง · F เต็มจอ · − / = ซูมกล้อง · → ข้ามขั้น (สแกน / สไลด์) · R เริ่มใหม่ · M เปิด/ปิดเพลง
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}

function toggleFullscreen() {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
}

function HandIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-[55%] w-[55%]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 11V6a2 2 0 0 0-4 0v5" />
      <path d="M14 10V4a2 2 0 0 0-4 0v6" />
      <path d="M10 10.5V6a2 2 0 0 0-4 0v8" />
      <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
    </svg>
  );
}
