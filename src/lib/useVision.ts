"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { FaceLandmarker, HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";

export type VisionMode = "off" | "face" | "hand";
export type Connection = { start: number; end: number };

export type VisionFrame = {
  mode: VisionMode;
  faces: NormalizedLandmark[][];
  hands: NormalizedLandmark[][];
  ctx: CanvasRenderingContext2D;
  /** viewport size in CSS px */
  W: number;
  H: number;
  /** raw landmark (0..1, camera space) → screen px, mirrored + fitted like the <video> */
  map: (x: number, y: number) => [number, number];
  now: number;
  faceMesh: Connection[];
  handLinks: Connection[];
};

export type VisionStatus = "idle" | "loading" | "ready" | "error";

/**
 * Full-screen webcam + MediaPipe. Runs the face model or the hand model each
 * frame depending on `mode`, clears the overlay canvas and hands everything to
 * `onFrame` for logic + drawing.
 */
/**
 * `zoom` = 1 fills the screen edge to edge (object-fit: cover).
 * < 1 zooms out (blurred fill shows at the edges), > 1 zooms in.
 */
export function useVision(mode: VisionMode, onFrame: (f: VisionFrame) => void, zoom = 1) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const bgVideoRef = useRef<HTMLVideoElement>(null);
  const zoomRef = useRef(zoom);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<VisionStatus>("idle");
  const [error, setError] = useState<string | null>(null);

  const modeRef = useRef(mode);
  const onFrameRef = useRef(onFrame);
  useEffect(() => {
    modeRef.current = mode;
    onFrameRef.current = onFrame;
    zoomRef.current = zoom;
  }, [mode, onFrame, zoom]);

  const faceRef = useRef<FaceLandmarker | null>(null);
  const handRef = useRef<HandLandmarker | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const runningRef = useRef(false);

  const stop = useCallback(() => {
    runningRef.current = false;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    faceRef.current?.close();
    handRef.current?.close();
    faceRef.current = handRef.current = null;
    setStatus("idle");
  }, []);

  const start = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setStatus("loading");
    setError(null);
    try {
      const streamP = navigator.mediaDevices.getUserMedia({
        // 16:9 to match the projector, so "cover" crops as little as possible
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: "user" },
        audio: false,
      });

      const vision = await import("@mediapipe/tasks-vision");
      const { FilesetResolver, FaceLandmarker, HandLandmarker } = vision;
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");

      const withFallback = async <T,>(make: (d: "GPU" | "CPU") => Promise<T>) => {
        try {
          return await make("GPU");
        } catch {
          return await make("CPU");
        }
      };
      const [face, hand] = await Promise.all([
        withFallback((delegate) =>
          FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: "/mediapipe/face_landmarker.task", delegate },
            runningMode: "VIDEO",
            numFaces: 6,
            minFaceDetectionConfidence: 0.5,
          }),
        ),
        withFallback((delegate) =>
          HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: "/mediapipe/hand_landmarker.task", delegate },
            runningMode: "VIDEO",
            numHands: 2,
            minHandDetectionConfidence: 0.5,
          }),
        ),
      ]);

      const stream = await streamP;
      if (!runningRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        face.close();
        hand.close();
        return;
      }
      faceRef.current = face;
      handRef.current = hand;
      streamRef.current = stream;

      const video = videoRef.current!;
      video.srcObject = stream;
      await video.play();
      const bg = bgVideoRef.current;
      if (bg) {
        bg.srcObject = stream;
        void bg.play().catch(() => {});
      }
      setStatus("ready");

      const faceMesh = FaceLandmarker.FACE_LANDMARKS_TESSELATION;
      const handLinks = HandLandmarker.HAND_CONNECTIONS;
      let lastTime = -1;

      const loop = () => {
        if (!runningRef.current) return;
        rafRef.current = requestAnimationFrame(loop);
        const canvas = canvasRef.current;
        if (!canvas || video.readyState < 2 || video.currentTime === lastTime) return;
        lastTime = video.currentTime;

        // canvas = viewport size (crisp text)
        const dpr = window.devicePixelRatio || 1;
        const W = window.innerWidth;
        const H = window.innerHeight;
        if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
          canvas.width = Math.round(W * dpr);
          canvas.height = Math.round(H * dpr);
        }
        const ctx = canvas.getContext("2d")!;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, W, H);

        const vw = video.videoWidth;
        const vh = video.videoHeight;
        // must match the CSS on the <video>: object-fit: cover + scale(zoom)
        const s = Math.max(W / vw, H / vh) * zoomRef.current;
        const ox = (W - vw * s) / 2;
        const oy = (H - vh * s) / 2;
        const map = (x: number, y: number): [number, number] => [ox + (1 - x) * vw * s, oy + y * vh * s];

        const now = performance.now();
        const m = modeRef.current;
        let faces: NormalizedLandmark[][] = [];
        let hands: NormalizedLandmark[][] = [];
        if (m === "face") faces = face.detectForVideo(video, now).faceLandmarks;
        else if (m === "hand") hands = hand.detectForVideo(video, now).landmarks;

        onFrameRef.current({ mode: m, faces, hands, ctx, W, H, map, now, faceMesh, handLinks });
      };
      loop();
    } catch (e) {
      runningRef.current = false;
      setStatus("error");
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => stop, [stop]);

  return { videoRef, bgVideoRef, canvasRef, status, error, start, stop };
}
