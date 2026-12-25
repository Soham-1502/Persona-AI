// Shared by the Confidence Coach screen and the AI prompt, so both judge speed the same way.
// Conversation is usually 120-160 words per minute, and presentations are a little slower.
const PACES = [
  { below: 1, label: "No Speech", score: 0 },
  { below: 70, label: "Too Slow", score: 0.3 },
  { below: 100, label: "Slow", score: 0.7 },
  { below: 171, label: "Good", score: 1 },
  { below: 201, label: "Fast", score: 0.7 },
  { below: Infinity, label: "Too Fast", score: 0.3 },
];

export function paceOf(wpm) {
  return PACES.find((pace) => (Number(wpm) || 0) < pace.below);
}

export const PACE_GUIDE =
  "under 70 too slow, 70-100 slow, 100-170 good, 170-200 fast, over 200 too fast. Don't criticise a good pace.";

/** The main expression of a session, from counted video frames. */
export function dominantExpression({ faceFrames, positiveFrames, tenseFrames }) {
  if (!faceFrames) return "Neutral";
  if (positiveFrames / faceFrames > 0.08) return "Confident";
  if (tenseFrames / faceFrames > 0.1) return "Tense";
  return "Neutral";
}

const DEGREES = 180 / Math.PI;

/**
 * Whether the person looks towards the camera, from a MediaPipe face result.
 * Head angle and eye direction are added, so a turned head with the eyes on the
 * camera still counts. Returns null during a blink, when the eyes can't be read.
 */
export function isLookingAtCamera(face) {
  const shapes = face?.faceBlendshapes?.[0]?.categories;
  const matrix = face?.facialTransformationMatrixes?.[0]?.data;
  if (!shapes || !matrix) return false;

  const s = Object.fromEntries(shapes.map(({ categoryName, score }) => [categoryName, score]));
  if (s.eyeBlinkLeft > 0.5 && s.eyeBlinkRight > 0.5) return null;

  const headSideways = Math.atan2(matrix[8], matrix[10]) * DEGREES;
  const headDown = Math.asin(Math.max(-1, Math.min(1, -matrix[9]))) * DEGREES;
  const eyesSideways = (s.eyeLookOutLeft + s.eyeLookInRight - s.eyeLookInLeft - s.eyeLookOutRight) / 2;
  const eyesDown = (s.eyeLookDownLeft + s.eyeLookDownRight - s.eyeLookUpLeft - s.eyeLookUpRight) / 2;

  // Eye scores run from 0 to 1, about 35 degrees sideways and 30 down.
  // More is allowed up and down, because the camera is usually above the screen.
  return Math.abs(headSideways + eyesSideways * 35) < 20 && Math.abs(headDown + eyesDown * 30) < 28;
}
