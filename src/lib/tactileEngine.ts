import { Camera, ThemeSpec } from '../types/rollbook';
import { resolveCameraCustomization } from './cameraCustomizations';

export type TactileArchetypeId =
  | 'nikon_precision'
  | 'canon_electronic'
  | 'german_helicoid'
  | 'medium_format_clockwork'
  | 'vintage_cast_mechanical';

export type TactileEngineMode = 'auto' | TactileArchetypeId;

export type TactileEventKind =
  | 'detent'
  | 'advance'
  | 'depress'
  | 'release'
  | 'carousel_settle';

export interface TactileTuning {
  id: TactileArchetypeId;
  name: string;
  shortLabel: string;
  description: string;
  /** Spring stiffness (N/m equivalent) for carousel settle, spring-back & reorder glides */
  stiffness: number;
  /** Critical damping ratio (1.0 = critically damped, <1 = subtle mechanical rebound) */
  dampingRatio: number;
  /** Effective inertial mass */
  mass: number;
  /** Pointer drag coupling ratio (<1 gives viscous oil-damped or weighted crank resistance) */
  dragResistance: number;
  /** Release velocity projection weight (seconds of lookahead for flick targeting) */
  velocityLookahead: number;
  /** CSS transition duration (ms) for synced reorder & settle animations */
  glideDurationMs: number;
  /** CSS easing curve matched to the spring archetype */
  glideCurve: string;
  /** Engraved control depression travel into substrate (px) */
  pressDepthPx: number;
  /** Subtle engraved depression scale */
  pressScale: number;
  /** Press-down travel duration (ms) */
  pressMs: number;
  /** Spring-back return duration (ms) */
  releaseMs: number;
  /** Calibrated release spring-back CSS curve */
  releaseCurve: string;
  /** Calibrated Web Vibration API patterns (ms) — subtle and material-specific */
  haptics: Record<TactileEventKind, number[]>;
  /** Optional restrained procedural acoustic synthesis parameters */
  acoustic: {
    primaryHz: number;
    bodyHz: number;
    q: number;
    decayMs: number;
    gain: number;
  };
}

export const TACTILE_ARCHETYPE_ORDER: TactileArchetypeId[] = [
  'nikon_precision',
  'canon_electronic',
  'german_helicoid',
  'medium_format_clockwork',
  'vintage_cast_mechanical',
];

export const TACTILE_ARCHETYPES: Record<TactileArchetypeId, TactileTuning> = {
  nikon_precision: {
    id: 'nikon_precision',
    name: 'Nikon Mechanical Precision',
    shortLabel: 'Nikon',
    description: 'Taut, crisp metallic detents with decisive acceleration and clean spring-back.',
    stiffness: 420,
    dampingRatio: 0.86,
    mass: 0.92,
    dragResistance: 0.95,
    velocityLookahead: 0.19,
    glideDurationMs: 410,
    glideCurve: 'cubic-bezier(0.20, 1.06, 0.34, 1)',
    pressDepthPx: 1.25,
    pressScale: 0.982,
    pressMs: 52,
    releaseMs: 165,
    releaseCurve: 'cubic-bezier(0.22, 1.14, 0.36, 1)',
    haptics: {
      detent: [6],
      advance: [7, 18, 5],
      depress: [5],
      release: [4],
      carousel_settle: [6],
    },
    acoustic: {
      primaryHz: 2780,
      bodyHz: 640,
      q: 4.8,
      decayMs: 11,
      gain: 0.048,
    },
  },
  canon_electronic: {
    id: 'canon_electronic',
    name: 'Canon Velvet-Dampened',
    shortLabel: 'Canon',
    description: 'Silky, fluid acceleration with quiet soft-click wheel detents and smooth settling.',
    stiffness: 315,
    dampingRatio: 0.95,
    mass: 1.02,
    dragResistance: 1.0,
    velocityLookahead: 0.24,
    glideDurationMs: 440,
    glideCurve: 'cubic-bezier(0.22, 1, 0.36, 1)',
    pressDepthPx: 0.95,
    pressScale: 0.988,
    pressMs: 70,
    releaseMs: 205,
    releaseCurve: 'cubic-bezier(0.22, 1, 0.36, 1)',
    haptics: {
      detent: [5],
      advance: [6],
      depress: [4],
      release: [3],
      carousel_settle: [5],
    },
    acoustic: {
      primaryHz: 1460,
      bodyHz: 420,
      q: 2.6,
      decayMs: 9,
      gain: 0.036,
    },
  },
  german_helicoid: {
    id: 'german_helicoid',
    name: 'German Oiled Helicoid',
    shortLabel: 'Helicoid',
    description: 'Viscous brass-helicoid damping with deliberate mass and zero-bounce settling.',
    stiffness: 265,
    dampingRatio: 0.98,
    mass: 1.18,
    dragResistance: 0.85,
    velocityLookahead: 0.16,
    glideDurationMs: 510,
    glideCurve: 'cubic-bezier(0.25, 0.96, 0.32, 1)',
    pressDepthPx: 1.45,
    pressScale: 0.978,
    pressMs: 92,
    releaseMs: 255,
    releaseCurve: 'cubic-bezier(0.24, 1, 0.36, 1)',
    haptics: {
      detent: [8],
      advance: [10, 24, 5],
      depress: [7],
      release: [4],
      carousel_settle: [7],
    },
    acoustic: {
      primaryHz: 1880,
      bodyHz: 370,
      q: 3.4,
      decayMs: 14,
      gain: 0.04,
    },
  },
  medium_format_clockwork: {
    id: 'medium_format_clockwork',
    name: 'Medium Format Clockwork',
    shortLabel: 'Med. Format',
    description: 'Weighted winding-crank inertia with deeper leaf-shutter cadence and spring-back.',
    stiffness: 235,
    dampingRatio: 0.82,
    mass: 1.32,
    dragResistance: 0.80,
    velocityLookahead: 0.28,
    glideDurationMs: 540,
    glideCurve: 'cubic-bezier(0.24, 1.08, 0.34, 1)',
    pressDepthPx: 1.6,
    pressScale: 0.975,
    pressMs: 102,
    releaseMs: 280,
    releaseCurve: 'cubic-bezier(0.24, 1.18, 0.38, 1)',
    haptics: {
      detent: [10],
      advance: [13, 26, 8],
      depress: [9],
      release: [6],
      carousel_settle: [9],
    },
    acoustic: {
      primaryHz: 940,
      bodyHz: 235,
      q: 3.8,
      decayMs: 18,
      gain: 0.052,
    },
  },
  vintage_cast_mechanical: {
    id: 'vintage_cast_mechanical',
    name: 'Vintage Cast Alloy',
    shortLabel: 'Cast Alloy',
    description: 'Direct unlubricated rotary latch with brisk spring-back and dry alloy detents.',
    stiffness: 475,
    dampingRatio: 0.74,
    mass: 0.86,
    dragResistance: 0.92,
    velocityLookahead: 0.18,
    glideDurationMs: 375,
    glideCurve: 'cubic-bezier(0.24, 1.16, 0.36, 1)',
    pressDepthPx: 1.35,
    pressScale: 0.980,
    pressMs: 46,
    releaseMs: 175,
    releaseCurve: 'cubic-bezier(0.28, 1.28, 0.42, 1)',
    haptics: {
      detent: [7],
      advance: [8, 14, 7],
      depress: [6],
      release: [5],
      carousel_settle: [7],
    },
    acoustic: {
      primaryHz: 3340,
      bodyHz: 780,
      q: 5.4,
      decayMs: 10,
      gain: 0.046,
    },
  },
};

/**
 * Resolve the active tactile tuning from either an explicit manual engine override,
 * the active camera's mechanical family, or the active theme's material substrate.
 */
export function resolveTactileTuning(
  mode: TactileEngineMode,
  camera: Camera | null | undefined,
  theme: ThemeSpec,
): TactileTuning {
  if (mode !== 'auto' && mode in TACTILE_ARCHETYPES) {
    return TACTILE_ARCHETYPES[mode];
  }

  const base = resolveBaseTactileArchetype(camera, theme);
  const delta = resolveCameraCustomization(camera)?.tactile;
  if (!delta) return base;

  const stiffness = Math.max(180, Math.min(540, Math.round(base.stiffness * (delta.stiffnessMul ?? 1.0))));
  const dampingRatio = Math.max(0.68, Math.min(1.0, Number((base.dampingRatio + (delta.dampingDelta ?? 0)).toFixed(3))));
  const dragResistance = Math.max(0.72, Math.min(1.04, Number((base.dragResistance + (delta.dragDelta ?? 0)).toFixed(3))));
  const pressDepthPx = Math.max(0.7, Math.min(1.95, Number((base.pressDepthPx + (delta.pressDepthDeltaPx ?? 0)).toFixed(2))));
  const pitchMul = delta.acousticPitchMul ?? 1.0;

  return {
    ...base,
    stiffness,
    dampingRatio,
    dragResistance,
    pressDepthPx,
    acoustic: {
      ...base.acoustic,
      primaryHz: Math.round(base.acoustic.primaryHz * pitchMul),
      bodyHz: Math.round(base.acoustic.bodyHz * (0.5 + 0.5 * pitchMul)),
    },
  };
}

function resolveBaseTactileArchetype(
  camera: Camera | null | undefined,
  theme: ThemeSpec,
): TactileTuning {
  if (camera) {
    const n = `${camera.name} ${camera.format || ''}`.toLowerCase();

    // 1. Canon family — unified velvet-dampened electronic/FD tuning
    if (
      n.includes('canon') ||
      n.includes('eos') ||
      n.includes('ae-1') ||
      n.includes('a-1') ||
      n.includes('ftb') ||
      n.includes('powershot') ||
      n.includes('sure shot')
    ) {
      return TACTILE_ARCHETYPES.canon_electronic;
    }

    // 2. Nikon family — crisp metallic precision mechanics
    if (
      n.includes('nikon') ||
      n.includes('fm2') ||
      n.includes('fm3a') ||
      n.includes('fe2') ||
      n.includes('nikonos') ||
      n.includes('35ti') ||
      n.includes('28ti') ||
      n.includes('z fc')
    ) {
      return TACTILE_ARCHETYPES.nikon_precision;
    }

    // 3. Medium format & TLR clockwork leaf-shutter bodies
    if (
      n.includes('rolleiflex') ||
      n.includes('rolleicord') ||
      n.includes('hasselblad') ||
      n.includes('mamiya') ||
      n.includes('pentax 67') ||
      n.includes('pentax 645') ||
      n.includes('bronica') ||
      n.includes('mat-124') ||
      n.includes('gw690') ||
      n.includes('120')
    ) {
      return TACTILE_ARCHETYPES.medium_format_clockwork;
    }

    // 4. Leica & German precision oiled helicoids
    if (
      n.includes('leica') ||
      n.includes('retina') ||
      n.includes('voigt') ||
      n.includes('bessa') ||
      n.includes('zeiss') ||
      n.includes('contaflex') ||
      n.includes('vitessa') ||
      n.includes('rollei 35')
    ) {
      return TACTILE_ARCHETYPES.german_helicoid;
    }

    // 5. Vintage cast alloy & compact direct-geared mechanicals
    if (
      n.includes('mercury') ||
      n.includes('zorki') ||
      n.includes('fed') ||
      n.includes('zenit') ||
      n.includes('argus') ||
      n.includes('trip 35') ||
      n.includes('pen ee') ||
      n.includes('pen d') ||
      n.includes('pen f') ||
      n.includes('demi') ||
      n.includes('ektar')
    ) {
      return TACTILE_ARCHETYPES.vintage_cast_mechanical;
    }

    // 6. Modern electronic/AF bodies & digital bodies -> velvet-dampened electronic feel
    if (
      camera.digital ||
      n.includes('contax') ||
      n.includes('minolta x-') ||
      n.includes('dynax') ||
      n.includes('maxxum') ||
      n.includes('hexar') ||
      n.includes('mju') ||
      n.includes('sony') ||
      n.includes('lumix') ||
      n.includes('fujifilm')
    ) {
      return TACTILE_ARCHETYPES.canon_electronic;
    }

    // 7. Classic Japanese mechanical SLRs (Pentax MX/K1000/Spotmatic, Olympus OM-1/2, Minolta SRT)
    return TACTILE_ARCHETYPES.nikon_precision;
  }

  // Fallback by material substrate when no camera is active
  if (theme.headerSubstrate === 'brushed_champagne' || theme.headerSubstrate === 'anodized') {
    return TACTILE_ARCHETYPES.canon_electronic;
  }
  if (theme.headerSubstrate === 'oxidized_aluminium' || theme.id === 'petrol_stone') {
    return TACTILE_ARCHETYPES.vintage_cast_mechanical;
  }
  if (
    theme.headerSubstrate === 'brassed_lacquer' ||
    theme.headerSubstrate === 'selenium_cell' ||
    theme.id === 'heritage_oxblood'
  ) {
    return TACTILE_ARCHETYPES.german_helicoid;
  }
  if (theme.headerSubstrate === 'knurled_dial' || theme.id === 'film_velvia_50') {
    return TACTILE_ARCHETYPES.medium_format_clockwork;
  }
  return TACTILE_ARCHETYPES.nikon_precision;
}

/** Sync active tactile physics variables into CSS custom properties on :root */
export function applyTactileTuningToDocument(tuning: TactileTuning): void {
  const root = document.documentElement;
  root.style.setProperty('--rb-press-depth', `${tuning.pressDepthPx}px`);
  root.style.setProperty('--rb-press-scale', `${tuning.pressScale}`);
  root.style.setProperty('--rb-press-ms', `${tuning.pressMs}ms`);
  root.style.setProperty('--rb-release-ms', `${tuning.releaseMs}ms`);
  root.style.setProperty('--rb-release-curve', tuning.releaseCurve);
  root.style.setProperty('--rb-glide-ms', `${tuning.glideDurationMs}ms`);
  root.style.setProperty('--rb-glide-curve', tuning.glideCurve);
  root.dataset.tactileEngine = tuning.id;
}

/**
 * Calibrated damped harmonic oscillator spring animator.
 * Uses symplectic Euler with 2 substeps per frame for unconditionally smooth,
 * archetype-authentic acceleration, damping, and spring-back.
 */
export function runSpringAnimation(opts: {
  from: number;
  to: number;
  initialVelocity?: number;
  tuning: TactileTuning;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
  precision?: number;
}): () => void {
  const {
    from,
    to,
    initialVelocity = 0,
    tuning,
    onUpdate,
    onComplete,
    precision = 0.45,
  } = opts;

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion || Math.abs(to - from) < precision) {
    onUpdate(to);
    onComplete?.();
    return () => {};
  }

  let x = from;
  let v = initialVelocity;
  const k = tuning.stiffness;
  const m = tuning.mass;
  const c = 2 * tuning.dampingRatio * Math.sqrt(k * m);

  let rafId = 0;
  let lastTime = performance.now();
  let cancelled = false;

  const step = (now: number) => {
    if (cancelled) return;
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(0.032, Math.max(0.001, rawDt));
    const subDt = dt * 0.5;

    for (let s = 0; s < 2; s++) {
      const disp = x - to;
      const accel = (-k * disp - c * v) / m;
      v += accel * subDt;
      x += v * subDt;
    }

    if (Math.abs(x - to) < precision && Math.abs(v) < 6) {
      onUpdate(to);
      onComplete?.();
      return;
    }

    onUpdate(x);
    rafId = requestAnimationFrame(step);
  };

  rafId = requestAnimationFrame(step);
  return () => {
    cancelled = true;
    cancelAnimationFrame(rafId);
  };
}

// ---------------------------------------------------------------------------
// Subtle, Restrained Material-Specific Haptics & Optional Mechanical Acoustics
// ---------------------------------------------------------------------------
let sharedAudioCtx: AudioContext | null = null;
let lastFeedbackAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playSubtleMechanicalTransient(tuning: TactileTuning, kind: TactileEventKind): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const a = tuning.acoustic;

  // Scale level subtly by interaction kind — calibrated, never intrusive
  const kindScale =
    kind === 'advance'
      ? 1.15
      : kind === 'detent'
        ? 0.92
        : kind === 'carousel_settle'
          ? 0.72
          : kind === 'depress'
            ? 0.8
            : 0.55;
  const pitchMul =
    kind === 'advance'
      ? 0.92
      : kind === 'release'
        ? 1.14
        : kind === 'carousel_settle'
          ? 0.84
          : 1.0;

  const gainPeak = Math.min(0.068, a.gain * kindScale);
  const decaySec = (a.decayMs * (kind === 'advance' ? 1.35 : 1.0)) / 1000;

  // 1. Short bandpass-filtered micro-impulse (crisp metallic/pawl detent transient)
  const bufLen = Math.max(64, Math.floor(ctx.sampleRate * Math.max(0.016, decaySec * 1.4)));
  const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  for (let i = 0; i < bufLen; i++) {
    const env = Math.exp(-i / (ctx.sampleRate * decaySec * 0.35));
    ch[i] = (Math.random() * 2 - 1) * env;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(a.primaryHz * pitchMul, now);
  bp.Q.setValueAtTime(a.q, now);

  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.0001, now);
  clickGain.gain.linearRampToValueAtTime(gainPeak, now + 0.0012);
  clickGain.gain.exponentialRampToValueAtTime(0.0001, now + decaySec);

  noise.connect(bp);
  bp.connect(clickGain);
  clickGain.connect(ctx.destination);
  noise.start(now);
  noise.stop(now + decaySec + 0.004);

  // 2. Quiet chassis cavity resonance (subtle body weight, especially on Medium Format & Helicoid)
  const bodyOsc = ctx.createOscillator();
  bodyOsc.type = 'triangle';
  bodyOsc.frequency.setValueAtTime(a.bodyHz * pitchMul, now);
  bodyOsc.frequency.exponentialRampToValueAtTime(a.bodyHz * 0.62, now + decaySec * 1.2);

  const bodyGain = ctx.createGain();
  bodyGain.gain.setValueAtTime(0.0001, now);
  bodyGain.gain.linearRampToValueAtTime(gainPeak * 0.48, now + 0.0018);
  bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + decaySec * 1.25);

  bodyOsc.connect(bodyGain);
  bodyGain.connect(ctx.destination);
  bodyOsc.start(now);
  bodyOsc.stop(now + decaySec * 1.3);
}

export interface TactileFeedbackOptions {
  hapticsEnabled: boolean;
  soundEnabled: boolean;
}

export function triggerTactileFeedback(
  tuning: TactileTuning,
  kind: TactileEventKind,
  opts: TactileFeedbackOptions,
): void {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // Rate-limit rapid slider drags so consecutive stops read as distinct mechanical detents
  if (now - lastFeedbackAt < 26) return;
  lastFeedbackAt = now;

  if (opts.hapticsEnabled && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(tuning.haptics[kind]);
    } catch {
      // Gracefully ignore when browser blocks vibration without gesture
    }
  }

  if (opts.soundEnabled) {
    playSubtleMechanicalTransient(tuning, kind);
  }
}
