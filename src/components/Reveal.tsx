"use client";

import { useEffect, useMemo, useState } from "react";
import { motion, useAnimationControls } from "motion/react";
import confetti from "canvas-confetti";
import { sfx } from "@/lib/sfx";
import { CONFIG } from "@/config";

const COLORS = ["#f5d48a", "#c8a675", "#ffffff", "#c0242f", "#2e3a8f", "#ffe9b0"];

// deterministic pseudo-random so render stays pure
function rng(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function graphemes(s: string) {
  const seg = new Intl.Segmenter("th", { granularity: "grapheme" });
  return Array.from(seg.segment(s), (x) => x.segment);
}

export default function Reveal() {
  const [step, setStep] = useState(0); // 0 flash, 1 ACT landed, 2 125 in, 3 title
  const shake = useAnimationControls();

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const at = (ms: number, fn: () => void) => timers.push(setTimeout(fn, ms));
    let fireworkTimer: ReturnType<typeof setTimeout>;

    // t=0 : side cannons
    cannons(1);

    at(700, () => {
      setStep(1);
      sfx.impact(0.7);
      void shake.start({
        x: [0, -28, 24, -16, 12, -6, 3, 0],
        y: [0, 14, -12, 8, -6, 3, 0, 0],
        transition: { duration: 0.6 },
      });
      burst(0.5, 0.5, 160, 55);
    });

    at(2000, () => {
      setStep(2);
      sfx.whoosh(0.9);
      sfx.shimmer();
    });
    at(2700, () => {
      sfx.impact(0.45);
      void shake.start({ x: [0, -12, 10, -6, 3, 0], transition: { duration: 0.45 } });
      stars();
    });
    at(3300, () => {
      setStep(3);
      sfx.shimmer();
      cannons(0.8);
    });

    // continuous fireworks
    const r = rng(7);
    let count = 0;
    const loop = () => {
      count++;
      const x = 0.1 + r() * 0.8;
      const y = 0.1 + r() * 0.35;
      confetti({
        particleCount: 90 + Math.floor(r() * 60),
        spread: 360,
        startVelocity: 28 + r() * 14,
        gravity: 0.7,
        ticks: 220,
        decay: 0.92,
        scalar: 1.1,
        origin: { x, y },
        colors: [COLORS[Math.floor(r() * COLORS.length)], "#ffffff", "#f5d48a"],
        shapes: ["circle", "star"],
        zIndex: 40,
      });
      sfx.firework(count < 12 ? 0.45 : 0.22);
      // busy at first, then calmer
      fireworkTimer = setTimeout(loop, count < 12 ? 450 + r() * 600 : 1800 + r() * 2200);
    };
    at(3900, loop);

    return () => {
      timers.forEach(clearTimeout);
      clearTimeout(fireworkTimer);
      confetti.reset();
    };
  }, [shake]);

  const sparkles = useMemo(() => {
    const r = rng(42);
    return Array.from({ length: 70 }, (_, i) => ({
      id: i,
      left: r() * 100,
      size: 2 + r() * 5,
      delay: r() * 8,
      dur: 6 + r() * 8,
      drift: (r() - 0.5) * 120,
    }));
  }, []);

  return (
    <motion.div animate={shake} className="fixed inset-0 overflow-hidden stage-bg">
      {/* rotating god rays */}
      <motion.div
        className="rays"
        initial={{ opacity: 0, scale: 0.3 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1] }}
      />
      <motion.div
        className="rays rays-2"
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.7 }}
        transition={{ duration: 2, delay: 0.4 }}
      />

      {/* floating sparkles */}
      <div className="pointer-events-none absolute inset-0">
        {sparkles.map((s) => (
          <span
            key={s.id}
            className="sparkle"
            style={
              {
                left: `${s.left}%`,
                width: s.size,
                height: s.size,
                animationDelay: `${s.delay}s`,
                animationDuration: `${s.dur}s`,
                "--drift": `${s.drift}px`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* shockwaves */}
      <Shockwaves key="sw0" delay={0} />
      {step >= 1 && <Shockwaves key="sw1" delay={0} color="rgba(245,212,138,0.9)" />}
      {step >= 2 && <Shockwaves key="sw2" delay={0.7} color="rgba(120,150,255,0.8)" />}

      {/* logos */}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-[3vh]">
        <div className="flex items-center justify-center gap-[5vw]">
          <motion.div layout transition={{ layout: { type: "spring", stiffness: 120, damping: 18 } }}>
            <motion.div
              initial={{ scale: 5, opacity: 0, rotate: -25, filter: "blur(40px)" }}
              animate={{ scale: 1, opacity: 1, rotate: 0, filter: "blur(0px)" }}
              transition={{ delay: 0.25, type: "spring", stiffness: 160, damping: 13, mass: 1.1 }}
            >
              <Logo src="/act.png" ratio={1396 / 1732} h="min(50vh, 32vw)" alt="ACT" />
            </motion.div>
          </motion.div>

          {step >= 2 && (
            <motion.div
              layout
              initial={{ scale: 0, rotateY: 900, opacity: 0, filter: "blur(30px)" }}
              animate={{ scale: 1, rotateY: 0, opacity: 1, filter: "blur(0px)" }}
              transition={{ duration: 1.3, ease: [0.2, 0.9, 0.25, 1.15] }}
              style={{ perspective: 1200 }}
            >
              <Logo src="/125year.png" ratio={1708 / 1709} h="min(54vh, 36vw)" alt="125 Anniversary" round />
            </motion.div>
          )}
        </div>

        {step >= 3 && <Title />}
      </div>

      {/* white flash */}
      <motion.div
        className="pointer-events-none absolute inset-0 bg-white"
        initial={{ opacity: 1 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 1.1, ease: "easeOut" }}
      />
      {step === 1 && (
        <motion.div
          className="pointer-events-none absolute inset-0 bg-[#fff3d6]"
          initial={{ opacity: 0.8 }}
          animate={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
        />
      )}
    </motion.div>
  );
}

function Logo({
  src,
  ratio,
  h,
  alt,
  round,
}: {
  src: string;
  ratio: number;
  h: string;
  alt: string;
  round?: boolean;
}) {
  return (
    <div className="logo-glow relative" style={{ height: h, aspectRatio: ratio }}>
      {round && <div className="halo" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} className="relative h-full w-full select-none" draggable={false} />
      <div
        className="shine"
        style={{ maskImage: `url(${src})`, WebkitMaskImage: `url(${src})` }}
      />
    </div>
  );
}

function Shockwaves({ delay, color = "rgba(255,255,255,0.9)" }: { delay: number; color?: string }) {
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {[0, 0.15, 0.3].map((d) => (
        <motion.div
          key={d}
          className="absolute rounded-full"
          style={{ width: "20vmin", height: "20vmin", border: `6px solid ${color}`, boxShadow: `0 0 60px ${color}` }}
          initial={{ scale: 0, opacity: 1 }}
          animate={{ scale: 9, opacity: 0, borderWidth: 1 }}
          transition={{ duration: 1.6, delay: delay + d, ease: [0.1, 0.8, 0.3, 1] }}
        />
      ))}
    </div>
  );
}

function Title() {
  const letters = graphemes(CONFIG.title);
  return (
    <div className="flex flex-col items-center gap-[1.2vh] text-center">
      <div className="flex flex-wrap justify-center font-display text-[clamp(2rem,5.2vw,6rem)] font-bold leading-none tracking-[0.08em]">
        {letters.map((ch, i) => (
          <motion.span
            key={i}
            className="gold-text inline-block"
            initial={{ y: -120, opacity: 0, rotateX: 90, scale: 2 }}
            animate={{ y: 0, opacity: 1, rotateX: 0, scale: 1 }}
            transition={{ delay: i * 0.045, type: "spring", stiffness: 260, damping: 14 }}
          >
            {ch === " " ? " " : ch}
          </motion.span>
        ))}
      </div>
      <motion.div
        className="font-thai text-[clamp(1rem,2.2vw,2.4rem)] font-light text-white/90"
        initial={{ opacity: 0, y: 30, scale: 1.3, filter: "blur(16px)" }}
        animate={{ opacity: 1, y: 0, scale: 1, filter: "blur(0px)" }}
        transition={{ delay: letters.length * 0.045 + 0.2, duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
      >
        {CONFIG.subtitle}
      </motion.div>
    </div>
  );
}

function cannons(power: number) {
  const base = {
    particleCount: Math.round(220 * power),
    spread: 70,
    startVelocity: 80 * power,
    ticks: 300,
    gravity: 0.9,
    scalar: 1.2,
    colors: COLORS,
    zIndex: 40,
  };
  confetti({ ...base, angle: 60, origin: { x: 0, y: 1 } });
  confetti({ ...base, angle: 120, origin: { x: 1, y: 1 } });
  confetti({ ...base, angle: 75, origin: { x: 0.2, y: 1 }, particleCount: base.particleCount / 2 });
  confetti({ ...base, angle: 105, origin: { x: 0.8, y: 1 }, particleCount: base.particleCount / 2 });
}

function burst(x: number, y: number, n: number, v: number) {
  confetti({
    particleCount: n,
    spread: 360,
    startVelocity: v,
    origin: { x, y },
    colors: COLORS,
    ticks: 250,
    scalar: 1.3,
    zIndex: 40,
  });
}

function stars() {
  confetti({
    particleCount: 80,
    spread: 360,
    startVelocity: 45,
    shapes: ["star"],
    colors: ["#f5d48a", "#ffe9b0", "#ffffff"],
    scalar: 1.8,
    ticks: 260,
    gravity: 0.5,
    origin: { x: 0.62, y: 0.42 },
    zIndex: 40,
  });
}
