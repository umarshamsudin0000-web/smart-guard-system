'use client';

/**
 * Browser-only Face Detection & 128-D Embedding Extraction using @vladmandic/face-api.
 * Models are loaded lazily from /models on the same origin (fast, offline-friendly, zero paid APIs).
 */

let faceApiModule: any = null;
let modelsLoadPromise: Promise<void> | null = null;

async function getFaceApi() {
  if (!faceApiModule) {
    faceApiModule = await import('@vladmandic/face-api');
  }
  return faceApiModule;
}

export async function loadFaceModels(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (!modelsLoadPromise) {
    modelsLoadPromise = (async () => {
      const faceapi = await getFaceApi();
      const modelUrl = '/models';
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelUrl),
        faceapi.nets.faceRecognitionNet.loadFromUri(modelUrl),
      ]);
    })().catch((err) => {
      modelsLoadPromise = null;
      throw err;
    });
  }
  return modelsLoadPromise;
}

export interface FaceExtractionResult {
  detected: boolean;
  faceCount: number;
  descriptor: number[] | null;
}

/**
 * Extracts a 128-dimensional face signature from a live video frame, image, or canvas.
 */
export async function extractFaceDescriptor(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
): Promise<FaceExtractionResult> {
  await loadFaceModels();
  const faceapi = await getFaceApi();

  // Pass 1: Fast standard resolution
  let detections = await faceapi
    .detectAllFaces(input, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.45 }))
    .withFaceLandmarks(true)
    .withFaceDescriptors();

  // Pass 2: Higher resolution fallback for slightly darker or smaller faces
  if (!detections || detections.length === 0) {
    detections = await faceapi
      .detectAllFaces(input, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.35 }))
      .withFaceLandmarks(true)
      .withFaceDescriptors();
  }

  if (!detections || detections.length === 0) {
    return { detected: false, faceCount: 0, descriptor: null };
  }

  // Pick the largest (closest to camera) face if more than one is in background
  const sorted = [...detections].sort((a: any, b: any) => {
    const areaA = a.detection.box.width * a.detection.box.height;
    const areaB = b.detection.box.width * b.detection.box.height;
    return areaB - areaA;
  });

  const descriptorArray = Array.from(sorted[0].descriptor as Float32Array).map(
    (v) => Math.round(v * 100000) / 100000
  );

  return {
    detected: true,
    faceCount: detections.length,
    descriptor: descriptorArray,
  };
}

/**
 * Compresses an image or video frame into a crisp, small JPEG thumbnail for storage in Supabase.
 */
export function compressFacePhoto(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  maxDim: number = 320
): string {
  const srcW =
    source instanceof HTMLVideoElement
      ? source.videoWidth || 640
      : source instanceof HTMLImageElement
      ? source.naturalWidth || source.width || 320
      : source.width;
  const srcH =
    source instanceof HTMLVideoElement
      ? source.videoHeight || 480
      : source instanceof HTMLImageElement
      ? source.naturalHeight || source.height || 320
      : source.height;

  const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
  const outW = Math.max(1, Math.round(srcW * scale));
  const outH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.drawImage(source, 0, 0, outW, outH);
  return canvas.toDataURL('image/jpeg', 0.8);
}

/**
 * Loads a File or data URL into an HTMLImageElement for face extraction.
 */
export function loadImageFromDataUrl(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image for face analysis.'));
    img.src = dataUrl;
  });
}
