import {
  Camera,
  DockSubstrateKind,
  HardwareUiProfile,
  HeaderSubstrateKind,
  StudioLightKind,
  ThemeSpec,
} from '../types/rollbook';
import { BackgroundMaterialKind, resolveThemeOptics } from './theme';
import { resolveCameraCustomization } from './cameraCustomizations';

export type Vec3 = [number, number, number];

/**
 * Layer 1 — Optical properties: spectral complex refractive index (n + ik) & transmission.
 * Evaluated at Fraunhofer C (656nm), d (552nm), F (486nm) wavelengths.
 */
export interface OpticalLayer {
  iorRgb: Vec3;
  extinctionRgb: Vec3;
  transmission: number; // 0 = opaque solid, 1 = optical crystal/lacquer
}

/**
 * Layer 2 — Surface finish: microfacet roughness, directional anisotropy & polishing geometry.
 */
export interface SurfaceFinishLayer {
  roughness: number; // 0.02..0.95
  anisotropy: number; // 0 = isotropic, 1 = strongly anisotropic
  polishDirectionRad: number; // linear brushing orientation
  radialPolish: number; // 0 = linear/isotropic, 1 = concentric lathe-turned
}

/**
 * Layer 3 — Microstructure: physical relief & particulate suspension descriptors.
 * All weights are continuous [0..1] so materials smoothly transform without discrete mode pops.
 */
export interface MicrostructureLayer {
  grainAmp: number; // isotropic satin bead / cast grain normal amplitude
  grainFreq: number; // spatial frequency (cycles per dp)
  brushAmp: number; // fine linear satin polish trace
  leatherRelief: number; // 2D Voronoi vulcanite pebble domes (0..1)
  polymerRibRelief: number; // moulded USM vertical elastomer ribs (0..1)
  knurlAmp: number; // 45-deg truncated diamond knurling (0..1)
  bakeliteFlow: number; // compression-moulded phenolic resin flow & wood flour (0..1)
  flakeDensity: number; // two-depth metallic clearcoat flake suspension (0..1)
  seleniumGrid: number; // honeycomb photoelectric selenium baffle grid (0..1)
}

/**
 * Layer 4 — Coating: thin-film interference, clearcoat overlay, Beer-Lambert absorption & inlays.
 */
export interface CoatingLayer {
  thicknessNm: number; // optical thickness nd in nm (e.g. 138nm MgF2 quarter-wave)
  ior: number; // coating refractive index (1.38 MgF2, 1.52 clearcoat)
  absorptionRgb: Vec3; // spectral absorption sigma
  clearcoatWeight: number; // dielectric topcoat / lacquer layer strength (0..1)
  inlayGold: number; // anodized gold USM ring / hairline inlay (0..1)
}

/**
 * Layer 5 — Geometry: macro-machining profile (bevel width, chamfer sharpness, fillet & engraving).
 */
export interface GeometryLayer {
  bevelWidthDp: number; // width of bevel / rolled edge in dp
  chamferSharpness: number; // 1.0 = razor 2-facet diamond chamfer, 0.25 = soft organic rounded fillet
  filletRadiusDp: number; // outer corner fillet radius in dp (15dp classic SLR -> 24dp organic EOS)
  engravingDepth: number; // CNC parting groove & pantograph engraving depth (0.3..1.0)
}

/**
 * Layer 6 — Pigmentation: diffuse reflectance, conductor tint & angular metallic flop.
 */
export interface PigmentationLayer {
  diffuseRgb: Vec3; // sRGB base reflectance [0..1]
  metallicTintRgb: Vec3; // conductor Fresnel spectral multiplier
  spectralAbsorptionRgb: Vec3; // candy-coat chromatic dye filter
  flopStrength: number; // angular velvet flop darkening (0..1)
}

/**
 * Layer 7 — Ageing: atmospheric oxide patina, chalky oxidation shift & edge wear polishing.
 */
export interface AgeingLayer {
  patina: number; // large-scale organic oxide bloom & micro-pitting (0..1)
  oxidation: number; // Oren-Nayar chalky diffuse / roughness shift (0..1)
  wearPolishing: number; // edge brassing / shoulder burnishing through handling (0..1)
  metallicWeight: number; // 0 = dielectric polymer/enamel, 1 = bare conductor
}

/**
 * Pure, renderer-agnostic 7-layer physical material specification.
 * Contains zero shader uniforms, WebGL handles, or CSS rules.
 */
export interface ParametricMaterial {
  id: string;
  label: string;
  optical: OpticalLayer;
  finish: SurfaceFinishLayer;
  microstructure: MicrostructureLayer;
  coating: CoatingLayer;
  geometry: GeometryLayer;
  pigmentation: PigmentationLayer;
  ageing: AgeingLayer;
}

export interface ParametricMaterialPatch {
  id?: string;
  label?: string;
  optical?: Partial<OpticalLayer>;
  finish?: Partial<SurfaceFinishLayer>;
  surfaceFinish?: Partial<SurfaceFinishLayer>;
  microstructure?: Partial<MicrostructureLayer>;
  coating?: Partial<CoatingLayer>;
  geometry?: Partial<GeometryLayer>;
  pigmentation?: Partial<PigmentationLayer>;
  ageing?: Partial<AgeingLayer>;
}

export interface StudioLightingSpec {
  kind: StudioLightKind;
  color: Vec3;
  direction: Vec3;
  envContrast: number;
}

export interface GlassOpticsSpec {
  iorRgb: Vec3;
  sigmaRgb: Vec3;
  chamferMatte: number;
  arCoatingAmount: number;
  topFaceReflection: number;
}

/**
 * A complete camera or theme identity expressed purely as a composition of
 * reusable ParametricMaterials across the three hardware surfaces + lighting.
 */
export interface CameraMaterialComposition {
  id: string;
  label: string;
  deck: ParametricMaterial;
  header: ParametricMaterial;
  dock: ParametricMaterial;
  lighting: StudioLightingSpec;
  glass: GlassOpticsSpec;
  hardwareProfile: HardwareUiProfile;
  bgMaterial: BackgroundMaterialKind;
  carouselSurface: 'continuous' | 'segmented';
  paperRgb: Vec3;
  headerRgb: Vec3;
  dockRgb: Vec3;
  accentRgb: Vec3;
  highlightRgb: Vec3;
}

// ---------------------------------------------------------------------------
// Composition & Pure Mathematical Interpolation Helpers
// ---------------------------------------------------------------------------

export function composeMaterial(
  base: ParametricMaterial,
  patch: ParametricMaterialPatch = {},
): ParametricMaterial {
  return {
    id: patch.id ?? base.id,
    label: patch.label ?? base.label,
    optical: { ...base.optical, ...patch.optical },
    finish: { ...base.finish, ...patch.surfaceFinish, ...patch.finish },
    microstructure: { ...base.microstructure, ...patch.microstructure },
    coating: { ...base.coating, ...patch.coating },
    geometry: { ...base.geometry, ...patch.geometry },
    pigmentation: { ...base.pigmentation, ...patch.pigmentation },
    ageing: { ...base.ageing, ...patch.ageing },
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export function hexToRgb01(hex: string): Vec3 {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.78, 0.80, 0.81];
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/**
 * Continuously interpolates all 7 physical layers between two materials so
 * the renderer evaluates true intermediate physical states (no crossfade).
 */
export function interpolateMaterial(
  a: ParametricMaterial,
  b: ParametricMaterial,
  tRaw: number,
): ParametricMaterial {
  const t = Math.max(0, Math.min(1, tRaw));
  return {
    id: t < 0.5 ? a.id : b.id,
    label: t < 0.5 ? a.label : b.label,
    optical: {
      iorRgb: lerpVec3(a.optical.iorRgb, b.optical.iorRgb, t),
      extinctionRgb: lerpVec3(a.optical.extinctionRgb, b.optical.extinctionRgb, t),
      transmission: lerp(a.optical.transmission, b.optical.transmission, t),
    },
    finish: {
      roughness: lerp(a.finish.roughness, b.finish.roughness, t),
      anisotropy: lerp(a.finish.anisotropy, b.finish.anisotropy, t),
      polishDirectionRad: lerp(a.finish.polishDirectionRad, b.finish.polishDirectionRad, t),
      radialPolish: lerp(a.finish.radialPolish, b.finish.radialPolish, t),
    },
    microstructure: {
      grainAmp: lerp(a.microstructure.grainAmp, b.microstructure.grainAmp, t),
      // Never lerp spatial frequency: changing freq scales coordinates and makes texture fly/zoom in
      grainFreq: b.microstructure.grainFreq,
      brushAmp: lerp(a.microstructure.brushAmp, b.microstructure.brushAmp, t),
      leatherRelief: lerp(a.microstructure.leatherRelief, b.microstructure.leatherRelief, t),
      polymerRibRelief: lerp(a.microstructure.polymerRibRelief, b.microstructure.polymerRibRelief, t),
      knurlAmp: lerp(a.microstructure.knurlAmp, b.microstructure.knurlAmp, t),
      bakeliteFlow: lerp(a.microstructure.bakeliteFlow, b.microstructure.bakeliteFlow, t),
      flakeDensity: lerp(a.microstructure.flakeDensity, b.microstructure.flakeDensity, t),
      seleniumGrid: lerp(a.microstructure.seleniumGrid, b.microstructure.seleniumGrid, t),
    },
    coating: {
      thicknessNm: lerp(a.coating.thicknessNm, b.coating.thicknessNm, t),
      ior: lerp(a.coating.ior, b.coating.ior, t),
      absorptionRgb: lerpVec3(a.coating.absorptionRgb, b.coating.absorptionRgb, t),
      clearcoatWeight: lerp(a.coating.clearcoatWeight, b.coating.clearcoatWeight, t),
      inlayGold: lerp(a.coating.inlayGold, b.coating.inlayGold, t),
    },
    geometry: {
      bevelWidthDp: lerp(a.geometry.bevelWidthDp, b.geometry.bevelWidthDp, t),
      chamferSharpness: lerp(a.geometry.chamferSharpness, b.geometry.chamferSharpness, t),
      filletRadiusDp: lerp(a.geometry.filletRadiusDp, b.geometry.filletRadiusDp, t),
      engravingDepth: lerp(a.geometry.engravingDepth, b.geometry.engravingDepth, t),
    },
    pigmentation: {
      diffuseRgb: lerpVec3(a.pigmentation.diffuseRgb, b.pigmentation.diffuseRgb, t),
      metallicTintRgb: lerpVec3(a.pigmentation.metallicTintRgb, b.pigmentation.metallicTintRgb, t),
      spectralAbsorptionRgb: lerpVec3(
        a.pigmentation.spectralAbsorptionRgb,
        b.pigmentation.spectralAbsorptionRgb,
        t,
      ),
      flopStrength: lerp(a.pigmentation.flopStrength, b.pigmentation.flopStrength, t),
    },
    ageing: {
      patina: lerp(a.ageing.patina, b.ageing.patina, t),
      oxidation: lerp(a.ageing.oxidation, b.ageing.oxidation, t),
      wearPolishing: lerp(a.ageing.wearPolishing, b.ageing.wearPolishing, t),
      metallicWeight: lerp(a.ageing.metallicWeight, b.ageing.metallicWeight, t),
    },
  };
}

export function interpolateComposition(
  a: CameraMaterialComposition,
  b: CameraMaterialComposition,
  tRaw: number,
): CameraMaterialComposition {
  const t = Math.max(0, Math.min(1, tRaw));
  return {
    id: t < 0.5 ? a.id : b.id,
    label: t < 0.5 ? a.label : b.label,
    deck: interpolateMaterial(a.deck, b.deck, t),
    header: interpolateMaterial(a.header, b.header, t),
    dock: interpolateMaterial(a.dock, b.dock, t),
    lighting: {
      kind: t < 0.5 ? a.lighting.kind : b.lighting.kind,
      color: lerpVec3(a.lighting.color, b.lighting.color, t),
      direction: lerpVec3(a.lighting.direction, b.lighting.direction, t),
      envContrast: lerp(a.lighting.envContrast, b.lighting.envContrast, t),
    },
    glass: {
      iorRgb: lerpVec3(a.glass.iorRgb, b.glass.iorRgb, t),
      sigmaRgb: lerpVec3(a.glass.sigmaRgb, b.glass.sigmaRgb, t),
      chamferMatte: lerp(a.glass.chamferMatte, b.glass.chamferMatte, t),
      arCoatingAmount: lerp(a.glass.arCoatingAmount, b.glass.arCoatingAmount, t),
      topFaceReflection: lerp(a.glass.topFaceReflection, b.glass.topFaceReflection, t),
    },
    hardwareProfile: t < 0.5 ? a.hardwareProfile : b.hardwareProfile,
    bgMaterial: t < 0.5 ? a.bgMaterial : b.bgMaterial,
    carouselSurface: t < 0.5 ? a.carouselSurface : b.carouselSurface,
    paperRgb: lerpVec3(a.paperRgb, b.paperRgb, t),
    headerRgb: lerpVec3(a.headerRgb, b.headerRgb, t),
    dockRgb: lerpVec3(a.dockRgb, b.dockRgb, t),
    accentRgb: lerpVec3(a.accentRgb, b.accentRgb, t),
    highlightRgb: lerpVec3(a.highlightRgb, b.highlightRgb, t),
  };
}

// ---------------------------------------------------------------------------
// Reusable Physical Material Library (Single Source of Truth)
// ---------------------------------------------------------------------------

export const MATERIALS = {
  // === METALS & TOP-PLATE HOUSINGS ===
  satin_chromium: {
    id: 'satin_chromium',
    label: 'Electroplated Satin Chromium (Cr)',
    optical: { iorRgb: [3.18, 3.18, 2.52], extinctionRgb: [4.42, 4.46, 4.24], transmission: 0.0 },
    finish: { roughness: 0.19, anisotropy: 0.64, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.028,
      grainFreq: 2.20,
      brushAmp: 0.72,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.52,
      absorptionRgb: [0.02, 0.015, 0.02],
      clearcoatWeight: 0.0,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 2.55,
      chamferSharpness: 0.96,
      filletRadiusDp: 16.0,
      engravingDepth: 0.98,
    },
    pigmentation: {
      diffuseRgb: [0.81, 0.83, 0.85],
      metallicTintRgb: [1.00, 1.01, 1.03],
      spectralAbsorptionRgb: [0.82, 0.84, 0.86],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.0, oxidation: 0.0, wearPolishing: 0.12, metallicWeight: 1.0 },
  } as ParametricMaterial,

  satin_champagne_aluminium: {
    id: 'satin_champagne_aluminium',
    label: 'Very Fine Matte Champagne-Silver Anodised Aluminium',
    optical: { iorRgb: [1.50, 1.24, 0.96], extinctionRgb: [6.85, 6.20, 5.45], transmission: 0.0 },
    finish: { roughness: 0.36, anisotropy: 0.05, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.115,
      grainFreq: 1.32,
      brushAmp: 0.0, // authentic very fine isotropic matte anodised Al — zero directional brushing
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 138.0,
      ior: 1.38,
      absorptionRgb: [0.02, 0.01, 0.02],
      clearcoatWeight: 0.14,
      inlayGold: 0.85,
    },
    geometry: {
      // Organic Canon EOS 50e geometry: softer rounded bevel & wider fillet radius
      bevelWidthDp: 3.65,
      chamferSharpness: 0.28,
      filletRadiusDp: 24.0,
      engravingDepth: 0.50,
    },
    pigmentation: {
      diffuseRgb: [0.78, 0.76, 0.72],
      metallicTintRgb: [0.95, 0.93, 0.88],
      spectralAbsorptionRgb: [0.84, 0.80, 0.72],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.0, oxidation: 0.06, wearPolishing: 0.05, metallicWeight: 1.0 },
  } as ParametricMaterial,

  oxidized_cast_aluminium: {
    id: 'oxidized_cast_aluminium',
    label: 'Oxidised Sand-Cast Aluminium (Al₂O₃)',
    optical: { iorRgb: [1.44, 1.02, 0.72], extinctionRgb: [6.95, 6.20, 5.45], transmission: 0.0 },
    finish: { roughness: 0.44, anisotropy: 0.08, polishDirectionRad: 0.0, radialPolish: 0.06 },
    microstructure: {
      grainAmp: 0.15,
      grainFreq: 0.58,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.62,
      absorptionRgb: [0.08, 0.04, 0.06],
      clearcoatWeight: 0.0,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 3.0,
      chamferSharpness: 0.62,
      filletRadiusDp: 18.0,
      engravingDepth: 0.84,
    },
    pigmentation: {
      diffuseRgb: [0.73, 0.72, 0.69],
      metallicTintRgb: [0.87, 0.875, 0.885],
      spectralAbsorptionRgb: [0.74, 0.74, 0.72],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.92, oxidation: 0.86, wearPolishing: 0.52, metallicWeight: 0.88 },
  } as ParametricMaterial,

  turned_nickel_brass: {
    id: 'turned_nickel_brass',
    label: 'High-Precision Satin Silver Chrome (Cr/Ni)',
    optical: { iorRgb: [3.18, 3.22, 2.68], extinctionRgb: [4.46, 4.52, 4.38], transmission: 0.0 },
    finish: { roughness: 0.20, anisotropy: 0.72, polishDirectionRad: 0.0, radialPolish: 0.88 },
    microstructure: {
      grainAmp: 0.038,
      grainFreq: 0.86,
      brushAmp: 0.16,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.52,
      absorptionRgb: [0.015, 0.015, 0.018],
      clearcoatWeight: 0.06,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 2.45,
      chamferSharpness: 0.96,
      filletRadiusDp: 15.0,
      engravingDepth: 1.0,
    },
    pigmentation: {
      diffuseRgb: [0.84, 0.85, 0.87],
      metallicTintRgb: [0.98, 0.99, 1.01],
      spectralAbsorptionRgb: [0.86, 0.87, 0.89],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.0, oxidation: 0.02, wearPolishing: 0.08, metallicWeight: 1.0 },
  } as ParametricMaterial,

  bead_blasted_titanium: {
    id: 'bead_blasted_titanium',
    label: 'Bead-Blasted Grade-5 Titanium (Ti-6Al-4V)',
    optical: { iorRgb: [2.26, 2.02, 1.82], extinctionRgb: [3.20, 2.94, 2.68], transmission: 0.0 },
    finish: { roughness: 0.34, anisotropy: 0.08, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.125,
      grainFreq: 0.82,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 138.0,
      ior: 1.38,
      absorptionRgb: [0.01, 0.01, 0.01],
      clearcoatWeight: 0.0,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 2.60,
      chamferSharpness: 0.84,
      filletRadiusDp: 19.0,
      engravingDepth: 0.78,
    },
    pigmentation: {
      diffuseRgb: [0.67, 0.66, 0.63],
      metallicTintRgb: [0.92, 0.89, 0.85],
      spectralAbsorptionRgb: [0.72, 0.70, 0.66],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.0, oxidation: 0.05, wearPolishing: 0.08, metallicWeight: 1.0 },
  } as ParametricMaterial,

  aged_camera_brass: {
    id: 'aged_camera_brass',
    label: 'Aged Turned Camera Brass (CuZn37)',
    optical: { iorRgb: [0.44, 0.56, 1.18], extinctionRgb: [3.55, 2.55, 1.92], transmission: 0.0 },
    finish: { roughness: 0.26, anisotropy: 0.55, polishDirectionRad: 0.0, radialPolish: 0.12 },
    microstructure: {
      grainAmp: 0.06,
      grainFreq: 0.74,
      brushAmp: 0.42,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.52,
      absorptionRgb: [0.02, 0.02, 0.03],
      clearcoatWeight: 0.08,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 2.55,
      chamferSharpness: 0.92,
      filletRadiusDp: 16.0,
      engravingDepth: 0.96,
    },
    pigmentation: {
      diffuseRgb: [0.73, 0.59, 0.36],
      metallicTintRgb: [0.98, 0.89, 0.68],
      spectralAbsorptionRgb: [0.85, 0.68, 0.34],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.16, oxidation: 0.08, wearPolishing: 0.36, metallicWeight: 1.0 },
  } as ParametricMaterial,

  brassed_black_lacquer: {
    id: 'brassed_black_lacquer',
    label: 'Hand-Rubbed Black Lacquer over Brass',
    optical: { iorRgb: [0.44, 0.56, 1.18], extinctionRgb: [3.55, 2.55, 1.92], transmission: 0.0 },
    finish: { roughness: 0.14, anisotropy: 0.12, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.022,
      grainFreq: 0.85,
      brushAmp: 0.12,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.54,
      absorptionRgb: [0.02, 0.02, 0.03],
      clearcoatWeight: 0.88,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 2.45,
      chamferSharpness: 0.94,
      filletRadiusDp: 15.0,
      engravingDepth: 0.98,
    },
    pigmentation: {
      diffuseRgb: [0.12, 0.115, 0.105],
      metallicTintRgb: [0.96, 0.84, 0.54],
      spectralAbsorptionRgb: [0.22, 0.18, 0.14],
      flopStrength: 0.12,
    },
    ageing: { patina: 0.10, oxidation: 0.04, wearPolishing: 0.94, metallicWeight: 0.24 },
  } as ParametricMaterial,

  anodized_magnesium: {
    id: 'anodized_magnesium',
    label: 'Type-III Bead-Blasted Anodised Magnesium',
    optical: { iorRgb: [2.10, 1.98, 1.88], extinctionRgb: [3.10, 2.95, 2.82], transmission: 0.0 },
    finish: { roughness: 0.34, anisotropy: 0.04, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.135,
      grainFreq: 0.80,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 138.0,
      ior: 1.38,
      absorptionRgb: [0.01, 0.01, 0.01],
      clearcoatWeight: 0.08,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 3.35,
      chamferSharpness: 0.42,
      filletRadiusDp: 22.0,
      engravingDepth: 0.58,
    },
    pigmentation: {
      diffuseRgb: [0.19, 0.21, 0.23],
      metallicTintRgb: [0.88, 0.90, 0.93],
      spectralAbsorptionRgb: [0.35, 0.38, 0.42],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.0, oxidation: 0.12, wearPolishing: 0.06, metallicWeight: 0.46 },
  } as ParametricMaterial,

  selenium_chrome_housing: {
    id: 'selenium_chrome_housing',
    label: 'Honeycomb Selenium Meter & Machined Chrome',
    optical: { iorRgb: [3.12, 3.18, 2.55], extinctionRgb: [4.38, 4.44, 4.18], transmission: 0.0 },
    finish: { roughness: 0.18, anisotropy: 0.12, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.04,
      grainFreq: 0.72,
      brushAmp: 0.08,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 1.0,
    },
    coating: {
      thicknessNm: 138.0,
      ior: 1.38,
      absorptionRgb: [0.015, 0.018, 0.048],
      clearcoatWeight: 0.24,
      inlayGold: 0.0,
    },
    geometry: {
      // Crisp Stuttgart machined Leica/Retina edges
      bevelWidthDp: 2.35,
      chamferSharpness: 0.98,
      filletRadiusDp: 14.5,
      engravingDepth: 1.0,
    },
    pigmentation: {
      diffuseRgb: [0.13, 0.15, 0.17],
      metallicTintRgb: [0.98, 1.00, 1.04],
      spectralAbsorptionRgb: [0.16, 0.24, 0.36],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.04, oxidation: 0.08, wearPolishing: 0.12, metallicWeight: 0.32 },
  } as ParametricMaterial,

  metallic_enamel: {
    id: 'metallic_enamel',
    label: 'Deep Automotive Metallic Enamel',
    optical: { iorRgb: [1.52, 1.52, 1.53], extinctionRgb: [0.0, 0.0, 0.0], transmission: 0.18 },
    finish: { roughness: 0.12, anisotropy: 0.0, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.02,
      grainFreq: 0.72,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.88,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.52,
      absorptionRgb: [0.09, 0.04, 0.06],
      clearcoatWeight: 0.94,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 3.1,
      chamferSharpness: 0.72,
      filletRadiusDp: 20.0,
      engravingDepth: 0.76,
    },
    pigmentation: {
      diffuseRgb: [0.42, 0.56, 0.51],
      metallicTintRgb: [1.0, 0.98, 0.95],
      spectralAbsorptionRgb: [0.48, 0.64, 0.58],
      flopStrength: 0.78,
    },
    ageing: { patina: 0.0, oxidation: 0.0, wearPolishing: 0.0, metallicWeight: 0.0 },
  } as ParametricMaterial,

  // === GRIPS, LEATHERETTES & LOWER CHASSIS ===
  stuttgart_vulcanite: {
    id: 'stuttgart_vulcanite',
    label: 'Stuttgart Pebbled Vulcanite Ebonite',
    optical: { iorRgb: [1.54, 1.54, 1.54], extinctionRgb: [0.0, 0.0, 0.0], transmission: 0.0 },
    finish: { roughness: 0.50, anisotropy: 0.0, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.08,
      grainFreq: 1.45,
      brushAmp: 0.0,
      leatherRelief: 1.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.52,
      absorptionRgb: [0.02, 0.02, 0.02],
      clearcoatWeight: 0.14,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 2.5,
      chamferSharpness: 0.92,
      filletRadiusDp: 15.0,
      engravingDepth: 0.94,
    },
    pigmentation: {
      diffuseRgb: [0.11, 0.12, 0.13],
      metallicTintRgb: [0.85, 0.85, 0.86],
      spectralAbsorptionRgb: [0.14, 0.14, 0.15],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.08, oxidation: 0.78, wearPolishing: 0.24, metallicWeight: 0.0 },
  } as ParametricMaterial,

  moulded_usm_polymer: {
    id: 'moulded_usm_polymer',
    label: 'Moulded USM Ribbed Elastomer Polymer',
    optical: { iorRgb: [1.49, 1.49, 1.49], extinctionRgb: [0.0, 0.0, 0.0], transmission: 0.0 },
    finish: { roughness: 0.52, anisotropy: 0.15, polishDirectionRad: Math.PI * 0.5, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.10,
      grainFreq: 1.35,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 1.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 138.0,
      ior: 1.38,
      absorptionRgb: [0.02, 0.015, 0.02],
      clearcoatWeight: 0.06,
      inlayGold: 0.88,
    },
    geometry: {
      bevelWidthDp: 3.65,
      chamferSharpness: 0.28,
      filletRadiusDp: 24.0,
      engravingDepth: 0.50,
    },
    pigmentation: {
      diffuseRgb: [0.11, 0.12, 0.135],
      metallicTintRgb: [0.84, 0.85, 0.88],
      spectralAbsorptionRgb: [0.14, 0.15, 0.17],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.0, oxidation: 0.76, wearPolishing: 0.04, metallicWeight: 0.0 },
  } as ParametricMaterial,

  bakelite_phenolic: {
    id: 'bakelite_phenolic',
    label: 'Compression-Moulded Phenolic Bakelite',
    optical: { iorRgb: [1.56, 1.56, 1.56], extinctionRgb: [0.0, 0.0, 0.0], transmission: 0.0 },
    finish: { roughness: 0.25, anisotropy: 0.14, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.075,
      grainFreq: 1.08,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 1.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.56,
      absorptionRgb: [0.04, 0.03, 0.02],
      clearcoatWeight: 0.48,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 2.6,
      chamferSharpness: 0.82,
      filletRadiusDp: 16.0,
      engravingDepth: 0.90,
    },
    pigmentation: {
      diffuseRgb: [0.10, 0.09, 0.08],
      metallicTintRgb: [0.92, 0.80, 0.65],
      spectralAbsorptionRgb: [0.20, 0.14, 0.10],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.14, oxidation: 0.16, wearPolishing: 0.28, metallicWeight: 0.0 },
  } as ParametricMaterial,

  knurled_blued_steel: {
    id: 'knurled_blued_steel',
    label: 'Diamond-Knurled Blued Gunmetal Steel',
    optical: { iorRgb: [2.82, 2.74, 2.62], extinctionRgb: [3.20, 3.11, 2.98], transmission: 0.0 },
    finish: { roughness: 0.22, anisotropy: 0.28, polishDirectionRad: Math.PI * 0.25, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.04,
      grainFreq: 0.90,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 1.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.85,
      absorptionRgb: [0.02, 0.02, 0.03],
      clearcoatWeight: 0.10,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 2.45,
      chamferSharpness: 0.96,
      filletRadiusDp: 15.0,
      engravingDepth: 1.0,
    },
    pigmentation: {
      diffuseRgb: [0.115, 0.13, 0.15],
      metallicTintRgb: [0.84, 0.88, 0.95],
      spectralAbsorptionRgb: [0.18, 0.22, 0.28],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.04, oxidation: 0.06, wearPolishing: 0.34, metallicWeight: 0.88 },
  } as ParametricMaterial,

  oxidized_alloy_grip: {
    id: 'oxidized_alloy_grip',
    label: 'Weathered Dark Magnesium-Aluminium Base',
    optical: { iorRgb: [1.58, 1.32, 1.08], extinctionRgb: [4.80, 4.40, 3.95], transmission: 0.0 },
    finish: { roughness: 0.44, anisotropy: 0.04, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.145,
      grainFreq: 0.62,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 0.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.62,
      absorptionRgb: [0.04, 0.03, 0.03],
      clearcoatWeight: 0.0,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 3.0,
      chamferSharpness: 0.62,
      filletRadiusDp: 18.0,
      engravingDepth: 0.84,
    },
    pigmentation: {
      diffuseRgb: [0.145, 0.16, 0.175],
      metallicTintRgb: [0.86, 0.88, 0.90],
      spectralAbsorptionRgb: [0.22, 0.24, 0.26],
      flopStrength: 0.0,
    },
    ageing: { patina: 0.86, oxidation: 0.66, wearPolishing: 0.48, metallicWeight: 0.42 },
  } as ParametricMaterial,

  candy_metallic_lacquer: {
    id: 'candy_metallic_lacquer',
    label: 'Two-Depth Candy Metallic Automotive Lacquer',
    optical: { iorRgb: [1.52, 1.52, 1.53], extinctionRgb: [0.0, 0.0, 0.0], transmission: 0.22 },
    finish: { roughness: 0.10, anisotropy: 0.0, polishDirectionRad: 0.0, radialPolish: 0.0 },
    microstructure: {
      grainAmp: 0.015,
      grainFreq: 0.72,
      brushAmp: 0.0,
      leatherRelief: 0.0,
      polymerRibRelief: 0.0,
      knurlAmp: 0.0,
      bakeliteFlow: 0.0,
      flakeDensity: 1.0,
      seleniumGrid: 0.0,
    },
    coating: {
      thicknessNm: 0.0,
      ior: 1.52,
      absorptionRgb: [0.12, 0.05, 0.08],
      clearcoatWeight: 1.0,
      inlayGold: 0.0,
    },
    geometry: {
      bevelWidthDp: 3.1,
      chamferSharpness: 0.74,
      filletRadiusDp: 20.0,
      engravingDepth: 0.76,
    },
    pigmentation: {
      diffuseRgb: [0.30, 0.08, 0.125],
      metallicTintRgb: [1.0, 0.96, 0.90],
      spectralAbsorptionRgb: [0.55, 0.14, 0.22],
      flopStrength: 0.86,
    },
    ageing: { patina: 0.0, oxidation: 0.0, wearPolishing: 0.0, metallicWeight: 0.0 },
  } as ParametricMaterial,
} as const;

export type MaterialId = keyof typeof MATERIALS;

// ---------------------------------------------------------------------------
// Glass Optical Presets (Fraunhofer C, d, F dispersion & Beer-Lambert sigma)
// ---------------------------------------------------------------------------

export const GLASS_OPTICS_LIBRARY: Record<
  'crown' | 'float' | 'flint' | 'sapphire',
  { iorRgb: Vec3; sigmaRgb: Vec3 }
> = {
  crown: {
    iorRgb: [1.5143, 1.5168, 1.5224],
    sigmaRgb: [0.020, 0.010, 0.020],
  },
  float: {
    iorRgb: [1.5171, 1.5200, 1.5260],
    sigmaRgb: [0.157, 0.057, 0.089],
  },
  flint: {
    iorRgb: [1.7760, 1.7847, 1.8065],
    sigmaRgb: [0.015, 0.018, 0.048],
  },
  sapphire: {
    iorRgb: [1.7649, 1.7682, 1.7755],
    sigmaRgb: [0.008, 0.008, 0.010],
  },
};

// ---------------------------------------------------------------------------
// Composition Resolver: Maps Any Theme + User Optical Overrides into a Pure
// 7-Layer CameraMaterialComposition (Zero Hardcoded Renderer Switches)
// ---------------------------------------------------------------------------

function resolveHeaderBaseMaterial(kind: HeaderSubstrateKind): ParametricMaterial {
  switch (kind) {
    case 'chrome':
      return MATERIALS.satin_chromium;
    case 'brushed_champagne':
      return MATERIALS.satin_champagne_aluminium;
    case 'oxidized_aluminium':
      return MATERIALS.oxidized_cast_aluminium;
    case 'brass':
      return MATERIALS.aged_camera_brass;
    case 'knurled_dial':
      return composeMaterial(MATERIALS.turned_nickel_brass, {
        id: 'knurled_shutter_dial',
        label: 'Precision Satin Silver Chrome & Knurled Dial',
        microstructure: { knurlAmp: 0.84 },
        optical: { iorRgb: [3.18, 3.22, 2.68], extinctionRgb: [4.46, 4.52, 4.38] },
        pigmentation: {
          diffuseRgb: [0.84, 0.85, 0.87],
          metallicTintRgb: [0.98, 0.99, 1.01],
          spectralAbsorptionRgb: [0.86, 0.87, 0.89],
        },
      });
    case 'titanium':
      return MATERIALS.bead_blasted_titanium;
    case 'brassed_lacquer':
      return MATERIALS.brassed_black_lacquer;
    case 'anodized':
      return MATERIALS.anodized_magnesium;
    case 'selenium_cell':
      return MATERIALS.selenium_chrome_housing;
    case 'enamel':
    default:
      return MATERIALS.metallic_enamel;
  }
}

function resolveDeckBaseMaterial(kind: HeaderSubstrateKind, hardwareProfile: HardwareUiProfile): ParametricMaterial {
  if (kind === 'brushed_champagne') {
    return MATERIALS.satin_champagne_aluminium;
  }
  if (kind === 'oxidized_aluminium') {
    return MATERIALS.oxidized_cast_aluminium;
  }
  if (kind === 'brass') {
    return MATERIALS.aged_camera_brass;
  }
  if (kind === 'knurled_dial') {
    return MATERIALS.turned_nickel_brass;
  }
  if (kind === 'brassed_lacquer') {
    return composeMaterial(MATERIALS.satin_chromium, {
      id: 'black_enamel_machined_deck',
      label: 'Satin Gunmetal Chrome Deck',
      finish: { roughness: 0.26, anisotropy: 0.20, radialPolish: 0.0 },
      pigmentation: {
        diffuseRgb: [0.76, 0.77, 0.79],
        metallicTintRgb: [0.95, 0.96, 0.98],
      },
      ageing: { wearPolishing: 0.14 },
    });
  }
  if (kind === 'titanium' || kind === 'anodized') {
    return composeMaterial(MATERIALS.bead_blasted_titanium, {
      geometry:
        hardwareProfile === 'eos_electronic'
          ? { bevelWidthDp: 3.45, chamferSharpness: 0.36, filletRadiusDp: 23.0, engravingDepth: 0.56 }
          : MATERIALS.bead_blasted_titanium.geometry,
    });
  }
  if (kind === 'selenium_cell') {
    // Kodak Retina Reflex III: razor-crisp electroplated satin Chromium deck with Stuttgart geometry
    return composeMaterial(MATERIALS.satin_chromium, {
      id: 'retina_satin_chromium',
      label: 'Stuttgart Machined Satin Chromium',
      geometry: {
        bevelWidthDp: 2.35,
        chamferSharpness: 0.98,
        filletRadiusDp: 14.5,
        engravingDepth: 1.0,
      },
    });
  }
  return MATERIALS.satin_chromium;
}

function resolveDockBaseMaterial(kind: DockSubstrateKind, headerGeom: GeometryLayer): ParametricMaterial {
  switch (kind) {
    case 'vulcanite':
      return composeMaterial(MATERIALS.stuttgart_vulcanite, { geometry: headerGeom });
    case 'usm_ribbed_grip':
      return composeMaterial(MATERIALS.moulded_usm_polymer, { geometry: headerGeom });
    case 'bakelite':
      return composeMaterial(MATERIALS.bakelite_phenolic, { geometry: headerGeom });
    case 'knurled_metal':
      return composeMaterial(MATERIALS.knurled_blued_steel, { geometry: headerGeom });
    case 'oxidized_alloy':
      return composeMaterial(MATERIALS.oxidized_alloy_grip, { geometry: headerGeom });
    case 'anodized':
      return composeMaterial(MATERIALS.anodized_magnesium, { geometry: headerGeom });
    case 'piano_lacquer':
      return composeMaterial(MATERIALS.brassed_black_lacquer, {
        id: 'piano_black_lacquer',
        label: 'Piano Black Lacquer over Brass',
        ageing: { wearPolishing: 0.42, metallicWeight: 0.08 },
        geometry: headerGeom,
      });
    case 'metallic_paint':
    default:
      return composeMaterial(MATERIALS.candy_metallic_lacquer, { geometry: headerGeom });
  }
}

export interface MaterialResolutionOverrides {
  glassMaterial?: 'crown' | 'float' | 'flint' | 'sapphire';
  chamferFinish?: 'glossy' | 'satin' | 'matte';
  arCoatingEnabled?: boolean;
  topFaceReflection?: boolean;
  camera?: Pick<Camera, 'name' | 'format' | 'digital'> | null;
}

/**
 * Resolves any Rollbook theme (automatic camera edition, manual preset, or custom)
 * into a unified, renderer-agnostic CameraMaterialComposition.
 */
export function resolveMaterialComposition(
  theme: ThemeSpec,
  overrides: MaterialResolutionOverrides = {},
): CameraMaterialComposition {
  const optics = resolveThemeOptics(theme);
  const paperRgb = hexToRgb01(theme.paperHex);
  const headerRgb = hexToRgb01(theme.headerHex);
  const dockRgb = hexToRgb01(theme.dockHex);
  const accentRgb = hexToRgb01(theme.accentHex);
  const highlightRgb = hexToRgb01(theme.highlightHex);

  const glassKind = overrides.glassMaterial ?? optics.defaultGlass;
  const chamferKind = overrides.chamferFinish ?? optics.defaultChamfer;
  const arEnabled = overrides.arCoatingEnabled ?? optics.defaultArCoating;
  const topRefl = overrides.topFaceReflection ?? optics.defaultTopFaceReflection;
  const glassOptics = GLASS_OPTICS_LIBRARY[glassKind] ?? GLASS_OPTICS_LIBRARY.float;
  const chamferMatte = chamferKind === 'matte' ? 1.0 : chamferKind === 'satin' ? 0.35 : 0.0;

  const headerBase = resolveHeaderBaseMaterial(optics.headerSubstrate);
  const deckBase = resolveDeckBaseMaterial(optics.headerSubstrate, optics.hardwareProfile);
  const dockBase = resolveDockBaseMaterial(optics.dockSubstrate, deckBase.geometry);

  // Apply per-camera physical customizations (roughness, rib spacing, knurl pitch, patina, geometry)
  const camCustom = resolveCameraCustomization(overrides.camera);
  const deckCustomized = camCustom?.deck ? composeMaterial(deckBase, camCustom.deck) : deckBase;
  const headerCustomized = camCustom?.header
    ? composeMaterial(headerBase, {
        ...camCustom.header,
        geometry: {
          ...deckCustomized.geometry,
          ...(camCustom.header.geometry ?? {}),
        },
      })
    : composeMaterial(headerBase, { geometry: deckCustomized.geometry });
  const dockCustomized = camCustom?.dock
    ? composeMaterial(dockBase, {
        ...camCustom.dock,
        geometry: {
          ...deckCustomized.geometry,
          ...(camCustom.dock.geometry ?? {}),
        },
      })
    : composeMaterial(dockBase, { geometry: deckCustomized.geometry });

  // Harmonize base pigmentation RGB with the theme's color identity while keeping all physical layers intact
  const header = composeMaterial(headerCustomized, {
    coating: {
      thicknessNm: arEnabled ? 138.0 : 0.0,
      absorptionRgb: glassOptics.sigmaRgb,
    },
    pigmentation: {
      diffuseRgb: headerRgb,
    },
  });

  const deck = composeMaterial(deckCustomized, {
    coating: {
      thicknessNm: arEnabled ? 138.0 : 0.0,
    },
  });

  const dock = composeMaterial(dockCustomized, {
    coating: {
      thicknessNm: arEnabled ? 138.0 : 0.0,
      absorptionRgb: glassOptics.sigmaRgb,
    },
    pigmentation: {
      diffuseRgb: dockRgb,
    },
  });

  return {
    id: camCustom ? `${theme.id}__${camCustom.profileId}` : theme.id,
    label: overrides.camera?.name ? `${overrides.camera.name} · ${theme.name}` : theme.name,
    deck,
    header,
    dock,
    lighting: {
      kind: optics.studioLight,
      color: optics.lightColor,
      direction: optics.lightDir,
      envContrast: optics.envContrast,
    },
    glass: {
      iorRgb: glassOptics.iorRgb,
      sigmaRgb: glassOptics.sigmaRgb,
      chamferMatte,
      arCoatingAmount: arEnabled ? 1.0 : 0.0,
      topFaceReflection: topRefl ? 1.0 : 0.0,
    },
    hardwareProfile: optics.hardwareProfile,
    bgMaterial: optics.bgMaterial,
    carouselSurface: optics.carouselSurface,
    paperRgb,
    headerRgb,
    dockRgb,
    accentRgb,
    highlightRgb,
  };
}
