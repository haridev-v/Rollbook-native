/** Direct port of ExposureMath.java — Exposure values are EV100; compensation is in thirds of a stop. */
export function targetEv(readingEv100: number, ei: number, thirds: number): number {
  return readingEv100 + Math.log2(ei / 100) - thirds / 3;
}

export function apertureFor(seconds: number, target: number): number {
  return Math.sqrt(seconds * Math.pow(2, target));
}

export function secondsFor(aperture: number, target: number): number {
  return (aperture * aperture) / Math.pow(2, target);
}

export function previewOffset(
  liveSensorEv100: number,
  ei: number,
  aperture: number,
  seconds: number,
): number {
  return liveSensorEv100 + Math.log2(ei / 100) - Math.log2((aperture * aperture) / seconds);
}

export const APERTURE_STOPS = [
  1.4, 1.8, 2, 2.8, 3.5, 4, 5.6, 8, 11, 16, 22, 32,
];

export const SHUTTER_STOPS: number[] = [
  8, 4, 2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 15, 1 / 30, 1 / 60, 1 / 125, 1 / 250, 1 / 500, 1 / 1000,
  1 / 2000, 1 / 4000,
];

export const ISO_STOPS = [25, 50, 100, 125, 160, 200, 250, 320, 400, 500, 800, 1600, 3200, 6400];

export interface ScenePreset {
  label: string;
  ev100: number;
  note: string;
}

export const SCENE_PRESETS: ScenePreset[] = [
  { label: 'Snow / Bright Sand', ev100: 16, note: 'Sharp shadows, intense glare' },
  { label: 'Direct Sunlight (Sunny 16)', ev100: 15, note: 'Clear sky, crisp shadows' },
  { label: 'Hazy Sun / Light Cloud', ev100: 14, note: 'Soft-edged shadows' },
  { label: 'Bright Overcast / Open Shade', ev100: 13, note: 'Even light, no hard shadows' },
  { label: 'Heavy Overcast / Sunset', ev100: 12, note: 'Deep shade or golden hour' },
  { label: 'Blue Hour / Bright Window', ev100: 10, note: 'Just after sunset or sunlit room' },
  { label: 'Bright Indoor / Neon Street', ev100: 8, note: 'Lit storefront or museum gallery' },
  { label: 'Dim Interior / Night Street', ev100: 6, note: 'Sodium lamps, café interior' },
  { label: 'Candlelight / Late Night', ev100: 4, note: 'Tripod recommended, check reciprocity' },
];

export function formatShutter(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const rem = Math.round(seconds % 60);
    return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
  }
  if (seconds >= 0.75) {
    return `${seconds >= 10 ? Math.round(seconds) : seconds.toFixed(1).replace(/\.0$/, '')}s`;
  }
  const denom = Math.max(1, Math.round(1 / seconds));
  return `1/${denom}`;
}

export function formatAperture(f: number): string {
  if (!Number.isFinite(f) || f <= 0) return '—';
  return `f/${f >= 10 ? Math.round(f) : f.toFixed(1).replace(/\.0$/, '')}`;
}

export function nearestStop(value: number, stops: number[]): number {
  let best = stops[0];
  let bestDist = Infinity;
  for (const s of stops) {
    const dist = Math.abs(Math.log2(value) - Math.log2(s));
    if (dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }
  return best;
}

/** Basic Schwarzschild reciprocity estimate for metered exposures > 1s (default p ≈ 1.26 for classic B&W/color neg). */
export function reciprocityAdjustedSeconds(meteredSeconds: number, exponent = 1.26): number {
  if (meteredSeconds <= 1) return meteredSeconds;
  return Math.pow(meteredSeconds, exponent);
}
