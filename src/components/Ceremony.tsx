"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useHandTracker, type HandPoint } from "@/lib/useHandTracker";
import { sfx } from "@/lib/sfx";
import { CONFIG } from "@/config";
import Reveal from "./Reveal";

type Phase = "start" | "ready" | "opened";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const OPEN_AT = 0.97;

export default function Ceremony() {
  const [phase, setPhase] = useState<Phase>("start");
  const phaseRef = useRef<Phase>("start");
  const [grabbed, setGrabbed] = useState(false);
  const [handSeen, setHandSeen] = useState(false);

  const grabbedRef = useRef<false | "hand" | "mouse">(false);
  const lastSeenRef = useRef(0);
  const handSeenRef = useRef(false);
  const openRef = useRef<() => void>(() => {});

  const target = useMotionValue(0);
  const progress = useSpring(target, { stiffness: 320, damping: 32 });
  const cursorX = useMotionValue(0.5);
  const cursorY = useMotionValue(0.5);
  const cursorLeft = useTransform(cursorX, (v) => `${v * 100}%`);
  const cursorTop = useTransform(cursorY, (v) => `${v * 100}%`);

  const knobLeft = useTransform(progress, (p) => `calc(${p} * (100% - var(--knob)))`);
  const fillWidth = useTransform(progress, (p) => `calc(${p} * (100% - var(--knob)) + var(--knob))`);
  const curtainL = useTransform(progress, (p) => `${-p * 6}vw`);
  const curtainR = useTransform(progress, (p) => `${p * 6}vw`);
  const gapGlow = useTransform(progress, (p) => p);
  const hintOpacity = useTransform(progress, (p) => 1 - p * 1.4);

  const setPhaseBoth = (p: Phase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const release = useCallback(() => {
    if (!grabbedRef.current) return;
    grabbedRef.current = false;
    setGrabbed(false);
    target.set(0);
    sfx.stopRiser();
  }, [target]);

  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const {
    videoRef,
    canvasRef,
    status: camStatus,
    error: camError,
    start: startTracker,
    stop: stopTracker,
  } = useHandTracker(
    useCallback(
      (hand: HandPoint | null) => {
        if (phaseRef.current !== "ready") return;
        const now = performance.now();
        if (hand) {
          lastSeenRef.current = now;
          cursorX.set(hand.x);
          cursorY.set(hand.y);
          if (!handSeenRef.current) {
            handSeenRef.current = true;
            setHandSeen(true);
          }
          if (grabbedRef.current === "mouse") return;
          if (!grabbedRef.current && hand.x < CONFIG.grabZone) {
            grabbedRef.current = "hand";
            setGrabbed(true);
            sfx.tick();
          }
          if (grabbedRef.current === "hand") {
            const p = clamp01((hand.x - CONFIG.swipeStart) / (CONFIG.swipeEnd - CONFIG.swipeStart));
            target.set(p);
            sfx.setRiser(p);
            if (p >= OPEN_AT) openRef.current();
          }
        } else if (now - lastSeenRef.current > CONFIG.releaseAfterMs) {
          if (handSeenRef.current) {
            handSeenRef.current = false;
            setHandSeen(false);
          }
          if (grabbedRef.current === "hand") release();
        }
      },
      [cursorX, cursorY, target, release],
    ),
  );

  const open = useCallback(() => {
    if (phaseRef.current !== "ready") return;
    setPhaseBoth("opened");
    grabbedRef.current = false;
    setGrabbed(false);
    target.set(1);
    sfx.stopRiser(true);
    sfx.impact(1);
    sfx.whoosh(1.4);
    sfx.playMusic(2500);
    stopTimer.current = setTimeout(stopTracker, 1500);
  }, [target, stopTracker]);
  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const begin = useCallback(() => {
    sfx.unlock();
    setPhaseBoth("ready");
    void startTracker();
  }, [startTracker]);

  const reset = useCallback(() => {
    if (stopTimer.current) clearTimeout(stopTimer.current);
    stopTracker();
    sfx.stopMusic();
    target.jump(0);
    progress.jump(0);
    handSeenRef.current = false;
    setHandSeen(false);
    setPhaseBoth("ready");
    void startTracker();
  }, [target, progress, startTracker, stopTracker]);

  // keyboard: → / Space / Enter = open, R = reset, M = music, F = fullscreen
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (k === "f") toggleFullscreen();
      else if (phaseRef.current === "start" && (k === "enter" || k === " ")) begin();
      else if (phaseRef.current === "ready" && (k === "arrowright" || k === " " || k === "enter")) open();
      else if (k === "r" && phaseRef.current === "opened") reset();
      else if (k === "m") sfx.toggleMusic();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [begin, open, reset]);

  // mouse / touch drag fallback on the knob
  const trackRef = useRef<HTMLDivElement>(null);
  const onKnobDown = (e: React.PointerEvent) => {
    if (phaseRef.current !== "ready") return;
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
      if (phaseRef.current === "ready") release();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const opened = phase === "opened";

  return (
    <main className="fixed inset-0 overflow-hidden bg-black text-white select-none">
      {opened && <Reveal />}

      {/* curtains: outer animates the big open, inner follows slider progress */}
      <motion.div
        className="curtain-wrap curtain-left"
        animate={{ x: opened ? "-105%" : "0%" }}
        transition={{ duration: opened ? 1.5 : 0, ease: [0.7, 0, 0.2, 1] }}
      >
        <motion.div className="curtain" style={{ x: curtainL }} />
      </motion.div>
      <motion.div
        className="curtain-wrap curtain-right"
        animate={{ x: opened ? "105%" : "0%" }}
        transition={{ duration: opened ? 1.5 : 0, ease: [0.7, 0, 0.2, 1] }}
      >
        <motion.div className="curtain" style={{ x: curtainR }} />
      </motion.div>
      {!opened && <motion.div className="gap-glow" style={{ opacity: gapGlow }} />}

      <AnimatePresence>
        {phase === "ready" && (
          <motion.div
            key="ready"
            className="absolute inset-0 z-20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.15, filter: "blur(12px)", transition: { duration: 0.35 } }}
          >
            {/* hand cursor */}
            {handSeen && (
              <motion.div
                className="hand-cursor"
                style={{ left: cursorLeft, top: cursorTop }}
                data-grab={grabbed || undefined}
              />
            )}

            <div className="absolute inset-x-0 top-[14vh] flex flex-col items-center gap-3 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/act.png" alt="" className="h-[14vh] opacity-90 drop-shadow-[0_0_30px_rgba(245,212,138,.5)]" />
              <motion.h1
                className="font-thai mt-4 text-[clamp(1.6rem,4vw,4rem)] font-semibold gold-text"
                style={{ opacity: hintOpacity }}
              >
                {CONFIG.promptTitle}
              </motion.h1>
              <motion.p
                className="font-display text-[clamp(0.9rem,1.5vw,1.5rem)] tracking-[0.25em] text-white/60 uppercase"
                style={{ opacity: hintOpacity }}
              >
                {CONFIG.promptSub}
              </motion.p>
            </div>

            {/* slider */}
            <div className="absolute inset-x-0 bottom-[22vh] flex justify-center">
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

            {/* camera preview */}
            <div className="cam">
              <video ref={videoRef} playsInline muted className="cam-video" />
              <canvas ref={canvasRef} className="cam-video" />
              <div className="cam-zone" style={{ width: `${CONFIG.grabZone * 100}%` }} />
              <div className="cam-status font-thai">
                <span className={`dot ${handSeen ? "dot-on" : ""}`} />
                {camStatus === "loading" && "กำลังเปิดกล้อง / โหลดโมเดล…"}
                {camStatus === "ready" && (handSeen ? (grabbed ? "จับแล้ว! ปัดไปทางขวา" : "เจอมือแล้ว — ยกไปทางซ้าย") : "ยกมือขึ้นหน้ากล้อง")}
                {camStatus === "error" && `กล้องใช้ไม่ได้: ${camError} (ใช้เมาส์ลาก / กด →)`}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {phase === "start" && (
          <motion.div
            key="start"
            className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-8 bg-black/60 backdrop-blur-sm"
            exit={{ opacity: 0, transition: { duration: 0.5 } }}
          >
            <button onClick={begin} className="start-btn font-thai">
              เริ่มระบบ
            </button>
            <p className="font-thai text-center text-sm text-white/60">
              เปิดกล้อง + เสียง · กด F เต็มจอ · → เปิดงานด้วยคีย์บอร์ด · R รีเซ็ต · M เปิด/ปิดเพลง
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
