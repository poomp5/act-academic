// Edit the on-screen text and tuning here.
export const CONFIG = {
  /** Camera: 1 = fill the screen edge to edge. <1 zoom out, >1 zoom in.
   *  Can also be adjusted live with the - and = keys (remembered per browser). */
  cameraZoom: 1,

  /** Face scan (fake identity check) */
  scanTitle: "ระบบยืนยันตัวตน",
  scanMs: 3500, // how long the centre face must stay in frame to pass
  verifiedName: "ประธานในพิธี", // shown after "ยืนยันตัวตนสำเร็จ"

  /** Slider prompt */
  promptTitle: "ปัดมือไปทางขวาเพื่อเปิดงาน",
  promptSub: "Raise your hand on the left, then swipe right",

  /** Shown after the logos land */
  title: "ACT Academic Day",
  subtitle: "Legacy to Future 2026",

  /** Hand-swipe tuning, as a fraction of SCREEN width */
  grabZone: 0.42, // hand must start left of this to grab the slider
  swipeStart: 0.3, // hand x that maps to 0% progress
  swipeEnd: 0.78, // hand x that maps to 100% progress
  releaseAfterMs: 500, // drop the slider if the hand is lost this long
};
