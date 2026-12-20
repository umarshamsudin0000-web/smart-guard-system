/**
 * Pure Face Descriptor Matching Math (Server & Browser Safe)
 * Compares 128-dimensional face embeddings extracted by @vladmandic/face-api.
 */

// Euclidean distance threshold for ResNet-34 128-D embeddings:
// Same person typically scores 0.25 - 0.50; different person typically scores 0.65 - 1.05.
export const FACE_MATCH_THRESHOLD = 0.55;

export interface FaceComparisonResult {
  isMatch: boolean;
  distance: number;
  similarityPct: number;
  threshold: number;
}

export function isValidFaceDescriptor(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length === 128 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

export function calculateFaceDistance(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 999;
  let sumSq = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sumSq += diff * diff;
  }
  return Math.round(Math.sqrt(sumSq) * 1000) / 1000;
}

/**
 * Compares a live 128-D face descriptor against a guard's enrolled reference descriptor.
 */
export function compareFaceDescriptors(
  liveDescriptor: number[],
  referenceDescriptor: number[],
  threshold: number = FACE_MATCH_THRESHOLD
): FaceComparisonResult {
  const distance = calculateFaceDistance(liveDescriptor, referenceDescriptor);
  // Cosine-equivalent similarity percentage for unit-normalized embeddings: cos = 1 - d^2 / 2
  const similarityPct = Math.round(Math.max(0, Math.min(100, (1 - (distance * distance) / 2) * 100)));

  return {
    isMatch: distance <= threshold,
    distance,
    similarityPct,
    threshold,
  };
}
