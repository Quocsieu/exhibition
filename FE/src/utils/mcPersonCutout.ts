/**
 * Automatic browser-side person background removal for AI Live MC portraits & talking videos.
 * Uses MediaPipe Tasks Vision (selfie_segmenter.tflite, ~250KB) for lightweight real-time
 * person segmentation on normal backgrounds without requiring CapCut or green screens.
 */

import type { ImageSegmenter } from '@mediapipe/tasks-vision';

const MEDIAPIPE_WASM_URL =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.17/wasm';
const SELFIE_SEGMENTER_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

let segmenterPromise: Promise<ImageSegmenter | null> | null = null;
let segmenterInstance: ImageSegmenter | null = null;

/**
 * Lazily loads a singleton MediaPipe ImageSegmenter (selfie_segmenter.tflite).
 * Returns null gracefully if the browser/network cannot load WASM or the model.
 */
export async function getMcPersonSegmenter(): Promise<ImageSegmenter | null> {
  if (segmenterInstance) return segmenterInstance;
  if (segmenterPromise) return segmenterPromise;

  segmenterPromise = (async () => {
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);
      let seg: ImageSegmenter;
      try {
        seg = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      } catch {
        // Fallback cleanly to CPU delegate if WebGL GPU delegate is unavailable
        seg = await vision.ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: false,
          outputConfidenceMasks: true,
        });
      }
      segmenterInstance = seg;
      return seg;
    } catch (err) {
      console.warn('[mcPersonCutout] Could not initialize MediaPipe Selfie Segmenter:', err);
      segmenterPromise = null;
      return null;
    }
  })();

  return segmenterPromise;
}

/**
 * Segments a portrait image or video frame into an RGBA cutout drawn onto `destCanvas`.
 * Uses confidence mask with smoothstep feathering so hair and shoulders blend naturally into the 3D booth backdrop.
 */
export function renderSegmentedPersonFrame(
  segmenter: ImageSegmenter,
  source: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement,
  destCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  targetW = 360,
  targetH = 480
): boolean {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;
  if (!srcW || !srcH) return false;

  if (destCanvas.width !== targetW || destCanvas.height !== targetH) {
    destCanvas.width = targetW;
    destCanvas.height = targetH;
  }
  const dCtx = destCanvas.getContext('2d', { willReadFrequently: true });
  if (!dCtx) return false;

  // Center-crop source to match target portrait aspect ratio (cover fit)
  const srcRatio = srcW / srcH;
  const dstRatio = targetW / targetH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) * 0.2; // Bias slightly upward so head/hair never clips
  }

  dCtx.clearRect(0, 0, targetW, targetH);
  dCtx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);

  let ok = false;
  segmenter.segment(destCanvas, (result) => {
    const masks = result.confidenceMasks;
    if (!masks || masks.length === 0) return;
    // selfie_segmenter returns 1 mask (person confidence in [0..1]) or [bg, person]
    const personMask = masks.length > 1 ? masks[1] : masks[0];
    const mW = personMask.width;
    const mH = personMask.height;
    const conf = personMask.getAsFloat32Array();

    if (maskCanvas.width !== mW || maskCanvas.height !== mH) {
      maskCanvas.width = mW;
      maskCanvas.height = mH;
    }
    const mCtx = maskCanvas.getContext('2d');
    if (!mCtx) return;

    const imgData = mCtx.createImageData(mW, mH);
    const out = imgData.data;
    const len = mW * mH;
    for (let i = 0; i < len; i++) {
      const c = conf[i];
      // Smoothstep feather between 0.30 and 0.62 to avoid jagged halo or losing hair
      let a = (c - 0.30) / (0.62 - 0.30);
      if (a < 0) a = 0;
      else if (a > 1) a = 1;
      a = a * a * (3 - 2 * a);
      const o = i * 4;
      out[o] = 255;
      out[o + 1] = 255;
      out[o + 2] = 255;
      out[o + 3] = Math.round(a * 255);
    }
    mCtx.putImageData(imgData, 0, 0);

    // Apply feathered alpha mask onto destCanvas
    dCtx.save();
    dCtx.globalCompositeOperation = 'destination-in';
    dCtx.imageSmoothingEnabled = true;
    dCtx.imageSmoothingQuality = 'high';
    dCtx.filter = 'blur(1.2px)';
    dCtx.drawImage(maskCanvas, 0, 0, mW, mH, 0, 0, targetW, targetH);
    dCtx.restore();
    ok = true;
  });

  return ok;
}
