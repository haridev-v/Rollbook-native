import {
  CameraMaterialComposition,
  ParametricMaterial,
  Vec3,
  interpolateComposition,
} from './materialLibrary';

export type Vec4 = [number, number, number, number];

/**
 * Decoupled numerical evaluation tier.
 * The same ParametricMaterial definitions can be evaluated with full physical fidelity,
 * a cheaper Schlick/single-pass approximation, or zero-shader CSS tokens without
 * modifying any material definition.
 */
export type EvaluationFidelity = 'full_spectral' | 'balanced_approx' | 'lightweight_css';

/**
 * Compact continuous GPU uniform packet produced by the Numerical Material Evaluator.
 * Eliminates all discrete mode integers / `step(uMode)` branching inside shaders so
 * every transition renders genuine intermediate physical states.
 */
export interface PackedMaterialUniforms {
  optN: Vec3; // optical.iorRgb
  optK: Vec3; // optical.extinctionRgb
  finish: Vec4; // [roughness, anisotropy, polishDirectionRad, radialPolish]
  microA: Vec4; // [grainAmp, grainFreq, brushAmp, leatherRelief]
  microB: Vec4; // [polymerRibRelief, knurlAmp, flakeDensity, seleniumGrid]
  coating: Vec4; // [thicknessNm, ior, clearcoatWeight, inlayGold]
  geom: Vec4; // [bevelWidthDp, chamferSharpness, filletRadiusDp, engravingDepth]
  pigmentTint: Vec3; // pigmentation.metallicTintRgb
  pigmentMeta: Vec4; // [flopStrength, bakeliteFlow, transmission, metallicWeight]
  ageing: Vec4; // [patina, oxidation, wearPolishing, evalQuality]
}

export interface MaterialGeometryCssTokens {
  deckRadiusPx: number;
  headerRadiusPx: number;
  bevelSoftness: number; // 0 = crisp machined, 1 = organic Canon fillet
  engravingShadow: string;
  engravingHighlight: string;
}

/**
 * Translates a pure ParametricMaterial descriptor into packed continuous numerical
 * parameters for a given evaluation fidelity tier.
 */
export function packMaterialForGpu(
  mat: ParametricMaterial,
  fidelity: EvaluationFidelity = 'full_spectral',
): PackedMaterialUniforms {
  const evalQuality = fidelity === 'full_spectral' ? 1.0 : fidelity === 'balanced_approx' ? 0.5 : 0.0;
  return {
    optN: [mat.optical.iorRgb[0], mat.optical.iorRgb[1], mat.optical.iorRgb[2]],
    optK: [mat.optical.extinctionRgb[0], mat.optical.extinctionRgb[1], mat.optical.extinctionRgb[2]],
    finish: [
      mat.finish.roughness,
      mat.finish.anisotropy,
      mat.finish.polishDirectionRad,
      mat.finish.radialPolish,
    ],
    microA: [
      mat.microstructure.grainAmp,
      mat.microstructure.grainFreq,
      mat.microstructure.brushAmp,
      mat.microstructure.leatherRelief,
    ],
    microB: [
      mat.microstructure.polymerRibRelief,
      mat.microstructure.knurlAmp,
      mat.microstructure.flakeDensity,
      mat.microstructure.seleniumGrid,
    ],
    coating: [
      mat.coating.thicknessNm,
      mat.coating.ior,
      mat.coating.clearcoatWeight,
      mat.coating.inlayGold,
    ],
    geom: [
      mat.geometry.bevelWidthDp,
      mat.geometry.chamferSharpness,
      mat.geometry.filletRadiusDp,
      mat.geometry.engravingDepth,
    ],
    pigmentTint: [
      mat.pigmentation.metallicTintRgb[0],
      mat.pigmentation.metallicTintRgb[1],
      mat.pigmentation.metallicTintRgb[2],
    ],
    pigmentMeta: [
      mat.pigmentation.flopStrength,
      mat.microstructure.bakeliteFlow,
      mat.optical.transmission,
      mat.ageing.metallicWeight,
    ],
    ageing: [
      mat.ageing.patina,
      mat.ageing.oxidation,
      mat.ageing.wearPolishing,
      evalQuality,
    ],
  };
}

/**
 * Computes frame-rate-independent smooth exponential interpolation step for
 * continuous physical material morphing (~760ms tactile transformation).
 */
export function stepCompositionMorph(
  current: CameraMaterialComposition | null,
  target: CameraMaterialComposition,
  dtSec: number,
  rate = 4.2,
): CameraMaterialComposition {
  if (!current) return target;
  const alpha = 1 - Math.exp(-Math.max(0.001, dtSec) * rate);
  return interpolateComposition(current, target, alpha);
}

/**
 * Evaluates synchronized DOM geometry & pantograph-engraving CSS tokens from the
 * material's GeometryLayer so container corner fillets and engraved typography
 * physically soften/sharpen in lockstep with the WebGL SDF shaders.
 */
export function evaluateCssGeometryTokens(
  comp: CameraMaterialComposition,
): MaterialGeometryCssTokens {
  const deckGeom = comp.deck.geometry;
  const headerGeom = comp.header.geometry;
  const depth = Math.max(0.25, Math.min(1.0, deckGeom.engravingDepth));
  const shadowAlpha = (0.14 + 0.24 * depth).toFixed(3);
  const hiAlpha = (0.58 + 0.30 * depth).toFixed(3);
  const dx = (-0.22 - 0.16 * depth).toFixed(2);
  const dy = (-0.32 - 0.22 * depth).toFixed(2);
  const hdx = (0.36 + 0.22 * depth).toFixed(2);
  const hdy = (0.62 + 0.34 * depth).toFixed(2);

  return {
    deckRadiusPx: Math.round(deckGeom.filletRadiusDp * 10) / 10,
    headerRadiusPx: Math.round(headerGeom.filletRadiusDp * 10) / 10,
    bevelSoftness: Math.max(0, Math.min(1, 1 - deckGeom.chamferSharpness)),
    engravingShadow: `${dx}px ${dy}px 0px rgba(10, 14, 16, ${shadowAlpha})`,
    engravingHighlight: `${hdx}px ${hdy}px 0px rgba(244, 248, 252, ${hiAlpha})`,
  };
}

/**
 * Applies material geometry CSS custom properties to :root so DOM card radii,
 * carousel bed radii, and engraved typography smoothly morph alongside WebGL geometry.
 */
export function applyMaterialGeometryToDocument(comp: CameraMaterialComposition): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const tokens = evaluateCssGeometryTokens(comp);
  root.style.setProperty('--rb-deck-radius', `${tokens.deckRadiusPx}px`);
  root.style.setProperty('--rb-header-radius', `${tokens.headerRadiusPx}px`);
  root.style.setProperty('--rb-carousel-radius', `${Math.round(tokens.deckRadiusPx + 4)}px`);
  root.style.setProperty(
    '--rb-engraving-text-shadow',
    `${tokens.engravingShadow}, ${tokens.engravingHighlight}`,
  );
}

/**
 * Selects the optimal numerical evaluation fidelity for the current device/mode
 * without altering any material definition.
 */
export function resolveEvaluationFidelity(lightweight: boolean): EvaluationFidelity {
  if (lightweight) return 'lightweight_css';
  if (typeof navigator !== 'undefined') {
    const cores = navigator.hardwareConcurrency ?? 8;
    const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    if (cores <= 4 || mem <= 2) {
      return 'balanced_approx';
    }
  }
  return 'full_spectral';
}
