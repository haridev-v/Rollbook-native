import { Camera, StudioLightKind } from '../types/rollbook';
import { ParametricMaterialPatch } from './materialLibrary';

export interface TactileDelta {
  /** Multiplier on archetype spring stiffness (e.g. 0.90 = softer, 1.12 = snappier) */
  stiffnessMul?: number;
  /** Additive damping ratio shift (clamped to [0.68, 1.0]) */
  dampingDelta?: number;
  /** Additive drag resistance shift (clamped to [0.72, 1.05]) */
  dragDelta?: number;
  /** Additive engraved press depth shift in px */
  pressDepthDeltaPx?: number;
  /** Multiplier on primary mechanical acoustic frequency */
  acousticPitchMul?: number;
}

export interface CameraCustomization {
  /** Short slug identifying this individual camera profile */
  profileId: string;
  /** Human-readable material subtitle reflecting the real camera's construction */
  subtitle?: string;
  /** Compact material summary badge */
  opticsBadge?: string;
  /** Individualized surface palette (harmonized & contrast-verified) */
  palette?: {
    dockHex?: string;
    headerHex?: string;
    paperHex?: string;
    accentHex?: string;
    highlightHex?: string;
    studioLight?: StudioLightKind;
  };
  /** 7-layer physical deltas for deck plate, header glass/metal, and dock grip/chassis */
  deck?: ParametricMaterialPatch;
  header?: ParametricMaterialPatch;
  dock?: ParametricMaterialPatch;
  /** Subtle tactile acceleration, damping & acoustic tuning */
  tactile?: TactileDelta;
}

interface CameraRule {
  match: (normalizedName: string, digital?: boolean) => boolean;
  customization: CameraCustomization;
}

const has = (n: string, ...tokens: string[]): boolean => tokens.some((t) => n.includes(t));

/**
 * Historically researched per-camera material, color, texture, roughness, rib-spacing,
 * knurl-pitch, geometry, and tactile customizations across all 8 shared base themes.
 * Each entry customizes only what physically distinguishes that camera body.
 */
const CAMERA_RULES: CameraRule[] = [
  // =========================================================================
  // 1. LATHE-TURNED DIAL & DIAMOND KNURL FAMILY
  // =========================================================================
  {
    match: (n) => has(n, 'rolleiflex'),
    customization: {
      profileId: 'rolleiflex_tlr',
      subtitle: 'Braunschweig satin German aluminium, fine pebble leatherette & Synchro-Compur dial',
      opticsBadge: 'German Al · Fine Knurl · Compur',
      palette: {
        headerHex: '#CFD2D4',
        dockHex: '#1B1F22',
        paperHex: '#F0EFEA',
        accentHex: '#284252',
        highlightHex: '#845419',
      },
      deck: {
        surfaceFinish: { roughness: 0.132, anisotropy: 0.44 },
        microstructure: { grainFreq: 1.40, grainAmp: 0.026, brushAmp: 0.26 },
        pigmentation: { metallicTintRgb: [0.93, 0.95, 0.97] },
        geometry: { filletRadiusDp: 15.0, chamferSharpness: 0.94, bevelWidthDp: 2.35 },
      },
      header: {
        surfaceFinish: { roughness: 0.23, radialPolish: 0.46 },
        microstructure: { grainFreq: 0.96, knurlAmp: 0.68, brushAmp: 0.36 },
        pigmentation: { metallicTintRgb: [0.87, 0.89, 0.90] },
        geometry: { filletRadiusDp: 15.0, chamferSharpness: 0.92 },
      },
      dock: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 1.30, leatherRelief: 0.0, knurlAmp: 0.92 },
      },
      tactile: { stiffnessMul: 0.94, dampingDelta: 0.08, dragDelta: -0.04, acousticPitchMul: 1.08 },
    },
  },
  {
    match: (n) => has(n, 'rolleicord'),
    customization: {
      profileId: 'rolleicord_tlr',
      subtitle: 'Warm utilitarian pewter-nickel plate, espresso leatherette & bold focus knob',
      opticsBadge: 'Pewter Nickel · Coarse Knurl',
      palette: {
        headerHex: '#C1BCB1',
        dockHex: '#1E1B18',
        paperHex: '#F1ECE2',
        accentHex: '#4E3F24',
        highlightHex: '#7D481B',
      },
      deck: {
        surfaceFinish: { roughness: 0.33, anisotropy: 0.34 },
        microstructure: { grainFreq: 0.66, brushAmp: 0.32 },
        pigmentation: { metallicTintRgb: [0.84, 0.81, 0.76] },
        ageing: { patina: 0.24 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.84 },
      },
      header: {
        surfaceFinish: { roughness: 0.32, radialPolish: 0.52 },
        microstructure: { grainFreq: 0.64, knurlAmp: 0.84 },
        pigmentation: { metallicTintRgb: [0.84, 0.81, 0.76] },
      },
      dock: {
        surfaceFinish: { roughness: 0.66 },
        microstructure: { grainFreq: 0.64, leatherRelief: 0.66, knurlAmp: 0.46 },
      },
      tactile: { stiffnessMul: 1.06, dampingDelta: -0.02, acousticPitchMul: 1.16 },
    },
  },
  {
    match: (n) => has(n, 'rollei 35'),
    customization: {
      profileId: 'rollei_35',
      subtitle: 'Jewel-milled compact German chrome, micro-knurled twin dials & jet vulcanite',
      opticsBadge: 'Micro-Knurl · Compur · Chrome',
      palette: {
        headerHex: '#D4D7DA',
        dockHex: '#181A1C',
        paperHex: '#EFEFED',
        accentHex: '#233D58',
        highlightHex: '#8C2C1E',
      },
      deck: {
        surfaceFinish: { roughness: 0.112, anisotropy: 0.38 },
        microstructure: { grainFreq: 1.46, grainAmp: 0.022, brushAmp: 0.20 },
        pigmentation: { metallicTintRgb: [0.95, 0.96, 0.97] },
        geometry: { filletRadiusDp: 12.5, chamferSharpness: 0.98, bevelWidthDp: 2.15 },
      },
      header: {
        surfaceFinish: { roughness: 0.19, radialPolish: 0.68 },
        microstructure: { grainFreq: 1.32, knurlAmp: 0.94 },
        pigmentation: { metallicTintRgb: [0.91, 0.93, 0.94] },
        geometry: { filletRadiusDp: 12.5, chamferSharpness: 0.98 },
      },
      dock: {
        surfaceFinish: { roughness: 0.34 },
        microstructure: { grainFreq: 1.55, knurlAmp: 0.98, leatherRelief: 0.0 },
      },
      tactile: { stiffnessMul: 1.16, dampingDelta: -0.03, pressDepthDeltaPx: -0.15, acousticPitchMul: 1.32 },
    },
  },
  {
    match: (n) => has(n, 'hasselblad 500'),
    customization: {
      profileId: 'hasselblad_500',
      subtitle: 'Swedish mirror-bevel chrome trim, matte black leatherette & bold coarse diamond knurl',
      opticsBadge: 'Swedish Chrome · Bold Knurl',
      palette: {
        headerHex: '#D7DADE',
        dockHex: '#17191B',
        paperHex: '#EFEFED',
        accentHex: '#253B4E',
        highlightHex: '#7A501C',
      },
      deck: {
        surfaceFinish: { roughness: 0.088, anisotropy: 0.34 },
        microstructure: { grainFreq: 1.52, grainAmp: 0.018, brushAmp: 0.14 },
        pigmentation: { metallicTintRgb: [0.97, 0.98, 1.00] },
        geometry: { filletRadiusDp: 13.5, chamferSharpness: 0.99, bevelWidthDp: 2.45 },
      },
      header: {
        surfaceFinish: { roughness: 0.18, radialPolish: 0.78 },
        microstructure: { grainFreq: 0.48, knurlAmp: 0.96 },
        pigmentation: { metallicTintRgb: [0.92, 0.93, 0.95] },
        geometry: { filletRadiusDp: 13.5, chamferSharpness: 0.97 },
      },
      dock: {
        surfaceFinish: { roughness: 0.36 },
        microstructure: { grainFreq: 1.25, knurlAmp: 0.94, leatherRelief: 0.0 },
      },
      tactile: { stiffnessMul: 0.88, dampingDelta: -0.04, dragDelta: -0.06, pressDepthDeltaPx: 0.22, acousticPitchMul: 0.82 },
    },
  },
  {
    match: (n) => has(n, 'mamiya c330'),
    customization: {
      profileId: 'mamiya_c330',
      subtitle: 'Bead-blasted studio alloy, heavy rack-focus coarse knurling & matte TLR wrap',
      opticsBadge: 'Studio Alloy · Heavy Knurl',
      palette: {
        headerHex: '#C5C8CA',
        dockHex: '#1A1D20',
        paperHex: '#ECEEEB',
        accentHex: '#23464A',
        highlightHex: '#7B4C1A',
      },
      deck: {
        surfaceFinish: { roughness: 0.35, anisotropy: 0.24 },
        microstructure: { grainFreq: 0.46, grainAmp: 0.54, brushAmp: 0.22 },
        pigmentation: { metallicTintRgb: [0.85, 0.86, 0.87] },
        geometry: { filletRadiusDp: 14.0, chamferSharpness: 0.90 },
      },
      header: {
        surfaceFinish: { roughness: 0.34, radialPolish: 0.42 },
        microstructure: { grainFreq: 0.44, knurlAmp: 0.92 },
        pigmentation: { metallicTintRgb: [0.85, 0.86, 0.87] },
      },
      dock: {
        surfaceFinish: { roughness: 0.62 },
        microstructure: { grainFreq: 0.44, knurlAmp: 0.72, leatherRelief: 0.44, polymerRibRelief: 0.20 },
      },
      tactile: { stiffnessMul: 0.84, dampingDelta: 0.04, dragDelta: -0.08, pressDepthDeltaPx: 0.25, acousticPitchMul: 0.78 },
    },
  },
  {
    match: (n) => has(n, 'leica m3'),
    customization: {
      profileId: 'leica_m3',
      subtitle: 'Wetzlar high-precision anodized silver-chrome sheen & black sharkskin vulcanite',
      opticsBadge: 'Wetzlar Anodized Silver · Vulcanite',
      palette: {
        headerHex: '#181A1C',
        dockHex: '#262A30',
        paperHex: '#ECEFF2',
        accentHex: '#2A3C4E',
        highlightHex: '#7A2926',
      },
      deck: {
        surfaceFinish: { roughness: 0.22, anisotropy: 0.48, radialPolish: 0.12 },
        microstructure: { grainFreq: 0.78, grainAmp: 0.168, brushAmp: 0.42 },
        pigmentation: { metallicTintRgb: [0.96, 0.97, 1.00] },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.82, bevelWidthDp: 2.55 },
      },
      header: {
        surfaceFinish: { roughness: 0.18, radialPolish: 0.30 },
        microstructure: { grainFreq: 1.18, knurlAmp: 0.0 },
        pigmentation: { metallicTintRgb: [0.96, 0.97, 1.00] },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.78 },
      },
      dock: {
        surfaceFinish: { roughness: 0.56 },
        microstructure: { grainFreq: 1.18, leatherRelief: 0.78, knurlAmp: 0.0 },
      },
      tactile: { stiffnessMul: 0.92, dampingDelta: 0.02, dragDelta: -0.03, acousticPitchMul: 0.92 },
    },
  },
  {
    match: (n) => has(n, 'leica m2'),
    customization: {
      profileId: 'leica_m2',
      subtitle: 'Dry-satin Wetzlar silver chrome, tight fine vulcanite & crisp knurled dials',
      opticsBadge: 'Wetzlar Satin · Tight Vulcanite',
      palette: {
        headerHex: '#CCD0D2',
        dockHex: '#191B1C',
        paperHex: '#EFF0EC',
        accentHex: '#2B3F52',
        highlightHex: '#7D2B24',
      },
      deck: {
        surfaceFinish: { roughness: 0.23, anisotropy: 0.50 },
        microstructure: { grainFreq: 0.76, grainAmp: 0.172, brushAmp: 0.44 },
        pigmentation: { metallicTintRgb: [0.93, 0.95, 0.97] },
        geometry: { filletRadiusDp: 19.0, chamferSharpness: 0.84 },
      },
      header: {
        surfaceFinish: { roughness: 0.22, radialPolish: 0.52 },
        microstructure: { grainFreq: 1.08, knurlAmp: 0.72 },
        pigmentation: { metallicTintRgb: [0.88, 0.90, 0.91] },
        geometry: { filletRadiusDp: 19.0, chamferSharpness: 0.80 },
      },
      dock: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 1.38, leatherRelief: 0.0, knurlAmp: 0.90 },
      },
      tactile: { stiffnessMul: 1.02, dampingDelta: 0.0, acousticPitchMul: 1.02 },
    },
  },
  {
    match: (n) => n === 'nikon f' || has(n, 'nikon f '),
    customization: {
      profileId: 'nikon_f',
      subtitle: 'Nippon Kogaku brushed satin chrome, razor prism edges & industrial knurled collar',
      opticsBadge: 'Brushed Chrome · Crisp Knurl',
      palette: {
        headerHex: '#C8CDD1',
        dockHex: '#1A1C1E',
        paperHex: '#EEEFEA',
        accentHex: '#2E3D4B',
        highlightHex: '#8C281E',
      },
      deck: {
        surfaceFinish: { roughness: 0.20, anisotropy: 0.78 },
        microstructure: { grainFreq: 0.84, grainAmp: 0.152, brushAmp: 0.86 },
        pigmentation: { metallicTintRgb: [0.94, 0.96, 0.98] },
        geometry: { filletRadiusDp: 13.0, chamferSharpness: 0.98, bevelWidthDp: 2.30 },
      },
      header: {
        surfaceFinish: { roughness: 0.26, radialPolish: 0.60 },
        microstructure: { grainFreq: 0.68, knurlAmp: 0.86, brushAmp: 0.46 },
        pigmentation: { metallicTintRgb: [0.87, 0.89, 0.91] },
        geometry: { filletRadiusDp: 13.0, chamferSharpness: 0.98 },
      },
      dock: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 1.28, knurlAmp: 0.90, leatherRelief: 0.0 },
      },
      tactile: { stiffnessMul: 1.12, dampingDelta: -0.05, acousticPitchMul: 1.18 },
    },
  },
  {
    match: (n) => has(n, 'nikon f2'),
    customization: {
      profileId: 'nikon_f2',
      subtitle: 'Warm-satin precision chrome, milled concentric shutter dial & crisp diamond knurl',
      opticsBadge: 'Precision Chrome · Milled Dial',
      palette: {
        headerHex: '#CFCFC9',
        dockHex: '#181A1C',
        paperHex: '#F0EFE9',
        accentHex: '#263A4D',
        highlightHex: '#8A3C1C',
      },
      deck: {
        surfaceFinish: { roughness: 0.19, anisotropy: 0.68 },
        microstructure: { grainFreq: 0.86, grainAmp: 0.148, brushAmp: 0.68 },
        pigmentation: { metallicTintRgb: [0.94, 0.95, 0.94] },
        geometry: { filletRadiusDp: 14.5, chamferSharpness: 0.96 },
      },
      header: {
        surfaceFinish: { roughness: 0.22, radialPolish: 0.72 },
        microstructure: { grainFreq: 0.78, knurlAmp: 0.88 },
        pigmentation: { metallicTintRgb: [0.89, 0.89, 0.87] },
        geometry: { filletRadiusDp: 14.5, chamferSharpness: 0.95 },
      },
      dock: {
        surfaceFinish: { roughness: 0.36 },
        microstructure: { grainFreq: 1.32, knurlAmp: 0.94, leatherRelief: 0.0 },
      },
      tactile: { stiffnessMul: 1.08, dampingDelta: -0.02, acousticPitchMul: 1.10 },
    },
  },
  {
    match: (n) => has(n, 'pen f'),
    customization: {
      profileId: 'olympus_pen_f',
      subtitle: 'Maitani Gothic satin silver, fine rotary-shutter knurl & smooth slate pebble wrap',
      opticsBadge: 'Maitani Silver · Fine Rotary',
      palette: {
        headerHex: '#CED2D6',
        dockHex: '#1C1F24',
        paperHex: '#EFF0EE',
        accentHex: '#2A3B56',
        highlightHex: '#80571B',
      },
      deck: {
        surfaceFinish: { roughness: 0.21, anisotropy: 0.46 },
        microstructure: { grainFreq: 0.82, grainAmp: 0.158, brushAmp: 0.44 },
        pigmentation: { metallicTintRgb: [0.92, 0.94, 0.96] },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.90 },
      },
      header: {
        surfaceFinish: { roughness: 0.21, radialPolish: 0.64 },
        microstructure: { grainFreq: 1.12, knurlAmp: 0.74 },
        pigmentation: { metallicTintRgb: [0.89, 0.91, 0.93] },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.90 },
      },
      dock: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 1.40, knurlAmp: 0.90, leatherRelief: 0.0 },
      },
      tactile: { stiffnessMul: 1.10, dampingDelta: 0.02, pressDepthDeltaPx: -0.10, acousticPitchMul: 1.24 },
    },
  },
  {
    match: (n) => has(n, 'auto s2'),
    customization: {
      profileId: 'konica_auto_s2',
      subtitle: 'Warm nickel-champagne chrome, ribbed focus collar & espresso-black pebble wrap',
      opticsBadge: 'Nickel Chrome · Ribbed Focus',
      palette: {
        headerHex: '#CEC7B8',
        dockHex: '#1E1B18',
        paperHex: '#F1EDE3',
        accentHex: '#374837',
        highlightHex: '#84491D',
      },
      deck: {
        surfaceFinish: { roughness: 0.28, anisotropy: 0.38 },
        microstructure: { grainFreq: 0.88, brushAmp: 0.34 },
        pigmentation: { metallicTintRgb: [0.88, 0.84, 0.77] },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.82 },
      },
      header: {
        surfaceFinish: { roughness: 0.27, radialPolish: 0.58 },
        microstructure: { grainFreq: 0.88, knurlAmp: 0.70 },
        pigmentation: { metallicTintRgb: [0.88, 0.84, 0.77] },
      },
      dock: {
        surfaceFinish: { roughness: 0.60 },
        microstructure: { grainFreq: 0.88, knurlAmp: 0.54, polymerRibRelief: 0.34, leatherRelief: 0.34 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.04, acousticPitchMul: 0.94 },
    },
  },
  {
    match: (n) => has(n, 'spotmatic'),
    customization: {
      profileId: 'pentax_spotmatic',
      subtitle: 'Warm Asahi nickel-tinted chrome, deep concentric shutter dial & classic cross-knurl',
      opticsBadge: 'Asahi Nickel · Concentric Dial',
      palette: {
        headerHex: '#D1CBBF',
        dockHex: '#1B1917',
        paperHex: '#F2EDE2',
        accentHex: '#2B453B',
        highlightHex: '#82521B',
      },
      deck: {
        surfaceFinish: { roughness: 0.23, anisotropy: 0.48 },
        microstructure: { grainFreq: 0.78, grainAmp: 0.164, brushAmp: 0.46 },
        pigmentation: { metallicTintRgb: [0.92, 0.89, 0.83] },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.88 },
      },
      header: {
        surfaceFinish: { roughness: 0.25, radialPolish: 0.76 },
        microstructure: { grainFreq: 0.80, knurlAmp: 0.82 },
        pigmentation: { metallicTintRgb: [0.90, 0.86, 0.79] },
      },
      dock: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 1.26, knurlAmp: 0.88, leatherRelief: 0.0 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: 0.0, acousticPitchMul: 1.05 },
    },
  },

  // =========================================================================
  // 2. SATIN CHAMPAGNE AL & USM GRIP FAMILY
  // =========================================================================
  {
    match: (n) => has(n, 'eos 50e', 'elan ii'),
    customization: {
      profileId: 'canon_eos_50e',
      subtitle: 'Satin champagne-silver anodised Al, USM gold ring & tight 2.8mm elastomer ribs',
      opticsBadge: 'Champagne Al · Fine USM Ribs',
      palette: {
        headerHex: '#CAC4B8',
        dockHex: '#1C1E21',
        paperHex: '#EFECE5',
        accentHex: '#2B3E54',
        highlightHex: '#825B14',
      },
      deck: {
        surfaceFinish: { roughness: 0.36, anisotropy: 0.05 },
        microstructure: { grainFreq: 1.32, grainAmp: 0.115, brushAmp: 0.0 },
        coating: { inlayGold: 1.0 },
        geometry: { filletRadiusDp: 23.5, chamferSharpness: 0.30, bevelWidthDp: 3.45 },
      },
      header: {
        surfaceFinish: { roughness: 0.27 },
        microstructure: { grainFreq: 1.04, brushAmp: 0.16 },
        coating: { inlayGold: 1.0 },
        geometry: { filletRadiusDp: 23.5, chamferSharpness: 0.30 },
      },
      dock: {
        surfaceFinish: { roughness: 0.70 },
        microstructure: { grainFreq: 1.04, polymerRibRelief: 0.94 },
        coating: { inlayGold: 1.0 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.02, acousticPitchMul: 0.96 },
    },
  },
  {
    match: (n) => has(n, 'eos 30', 'elan 7'),
    customization: {
      profileId: 'canon_eos_30',
      subtitle: 'Matte anodized black aluminum deck, whisper-drive & dense micro-grooved elastomer grip',
      opticsBadge: 'Matte Black Al · Micro Ribs',
      palette: {
        headerHex: '#25282C',
        dockHex: '#1A1D21',
        paperHex: '#EDEEEB',
        accentHex: '#263E57',
        highlightHex: '#7A581B',
      },
      deck: {
        surfaceFinish: { roughness: 0.35, anisotropy: 0.05 },
        microstructure: { grainFreq: 1.30, grainAmp: 0.115, brushAmp: 0.0 },
        pigmentation: { metallicTintRgb: [0.85, 0.85, 0.83] },
        coating: { inlayGold: 0.80 },
        geometry: { filletRadiusDp: 24.0, chamferSharpness: 0.28 },
      },
      header: {
        surfaceFinish: { roughness: 0.25 },
        microstructure: { grainFreq: 1.24, brushAmp: 0.14 },
        pigmentation: { metallicTintRgb: [0.85, 0.85, 0.83] },
        coating: { inlayGold: 0.80 },
        geometry: { filletRadiusDp: 24.0, chamferSharpness: 0.28 },
      },
      dock: {
        surfaceFinish: { roughness: 0.68 },
        microstructure: { grainFreq: 1.24, polymerRibRelief: 0.88 },
        coating: { inlayGold: 0.80 },
      },
      tactile: { stiffnessMul: 0.92, dampingDelta: 0.03, acousticPitchMul: 0.86 },
    },
  },
  {
    match: (n) => has(n, 'eos 300', 'eos 500'),
    customization: {
      profileId: 'canon_eos_300',
      subtitle: 'Bright satin silver polymer-alloy, soft wide grip ribs & featherweight sculpted edges',
      opticsBadge: 'Satin Silver · Soft Wide Ribs',
      palette: {
        headerHex: '#CFD1D2',
        dockHex: '#212428',
        paperHex: '#EFEFEF',
        accentHex: '#2D4359',
        highlightHex: '#7C4F1F',
      },
      deck: {
        surfaceFinish: { roughness: 0.38, anisotropy: 0.04 },
        microstructure: { grainFreq: 1.28, grainAmp: 0.125, brushAmp: 0.0 },
        pigmentation: { metallicTintRgb: [0.87, 0.88, 0.89] },
        coating: { inlayGold: 0.32 },
        geometry: { filletRadiusDp: 25.0, chamferSharpness: 0.24 },
      },
      header: {
        surfaceFinish: { roughness: 0.36 },
        microstructure: { grainFreq: 0.78 },
        pigmentation: { metallicTintRgb: [0.87, 0.88, 0.89] },
        coating: { inlayGold: 0.32 },
        geometry: { filletRadiusDp: 25.0, chamferSharpness: 0.24 },
      },
      dock: {
        surfaceFinish: { roughness: 0.74 },
        microstructure: { grainFreq: 0.78, polymerRibRelief: 0.76 },
        coating: { inlayGold: 0.32 },
      },
      tactile: { stiffnessMul: 1.06, dampingDelta: -0.02, pressDepthDeltaPx: -0.10, acousticPitchMul: 1.12 },
    },
  },
  {
    match: (n) => has(n, 'nikon f80'),
    customization: {
      profileId: 'nikon_f80',
      subtitle: 'Matte black composite-alloy chassis, deep bold 4.2mm rubber grip ribs & Nikon red stripe',
      opticsBadge: 'Matte Black · Bold Rubber Ribs',
      palette: {
        headerHex: '#22252A',
        dockHex: '#17191C',
        paperHex: '#ECEEF0',
        accentHex: '#243B52',
        highlightHex: '#92251E',
      },
      deck: {
        surfaceFinish: { roughness: 0.37, anisotropy: 0.06 },
        microstructure: { grainFreq: 1.26, grainAmp: 0.125, brushAmp: 0.0 },
        pigmentation: { metallicTintRgb: [0.80, 0.82, 0.84] },
        coating: { inlayGold: 0.0 },
        geometry: { filletRadiusDp: 21.5, chamferSharpness: 0.44 },
      },
      header: {
        surfaceFinish: { roughness: 0.34 },
        microstructure: { grainFreq: 0.62 },
        pigmentation: { metallicTintRgb: [0.80, 0.82, 0.84] },
        coating: { inlayGold: 0.0 },
        geometry: { filletRadiusDp: 21.5, chamferSharpness: 0.44 },
      },
      dock: {
        surfaceFinish: { roughness: 0.76 },
        microstructure: { grainFreq: 0.62, polymerRibRelief: 0.98 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.14, dampingDelta: -0.06, acousticPitchMul: 1.24 },
    },
  },
  {
    match: (n) => has(n, 'nikon f65', 'nikon f75'),
    customization: {
      profileId: 'nikon_f75',
      subtitle: 'Cool bright satin silver, medium-wide rubberized grip & crisp Nikon command detents',
      opticsBadge: 'Cool Silver · Medium Ribs',
      palette: {
        headerHex: '#CBCED2',
        dockHex: '#1E2126',
        paperHex: '#EEF0F2',
        accentHex: '#2A4056',
        highlightHex: '#8E2820',
      },
      deck: {
        surfaceFinish: { roughness: 0.37, anisotropy: 0.06 },
        microstructure: { grainFreq: 1.26, grainAmp: 0.125, brushAmp: 0.0 },
        pigmentation: { metallicTintRgb: [0.86, 0.88, 0.90] },
        coating: { inlayGold: 0.0 },
        geometry: { filletRadiusDp: 22.5, chamferSharpness: 0.38 },
      },
      header: {
        surfaceFinish: { roughness: 0.35 },
        microstructure: { grainFreq: 0.72 },
        pigmentation: { metallicTintRgb: [0.86, 0.88, 0.90] },
        coating: { inlayGold: 0.0 },
        geometry: { filletRadiusDp: 22.5, chamferSharpness: 0.38 },
      },
      dock: {
        surfaceFinish: { roughness: 0.72 },
        microstructure: { grainFreq: 0.72, polymerRibRelief: 0.86 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.08, dampingDelta: -0.04, acousticPitchMul: 1.18 },
    },
  },
  {
    match: (n) => has(n, 'dynax 7', 'maxxum 7'),
    customization: {
      profileId: 'minolta_dynax_7',
      subtitle: 'Matte charcoal-black pro body, tight cross-ribbed elastomer & amber LCD accent',
      opticsBadge: 'Matte Black · Tight Cross-Ribs',
      palette: {
        headerHex: '#26272B',
        dockHex: '#1A1B1E',
        paperHex: '#EEEDE8',
        accentHex: '#283B54',
        highlightHex: '#885416',
      },
      deck: {
        surfaceFinish: { roughness: 0.34, anisotropy: 0.06 },
        microstructure: { grainFreq: 1.30, grainAmp: 0.120, brushAmp: 0.0 },
        pigmentation: { metallicTintRgb: [0.78, 0.76, 0.73] },
        coating: { inlayGold: 0.45 },
        geometry: { filletRadiusDp: 20.0, chamferSharpness: 0.52 },
      },
      header: {
        surfaceFinish: { roughness: 0.29 },
        microstructure: { grainFreq: 1.34, knurlAmp: 0.22 },
        pigmentation: { metallicTintRgb: [0.78, 0.76, 0.73] },
        coating: { inlayGold: 0.45 },
        geometry: { filletRadiusDp: 20.0, chamferSharpness: 0.52 },
      },
      dock: {
        surfaceFinish: { roughness: 0.66 },
        microstructure: { grainFreq: 1.34, polymerRibRelief: 0.86, knurlAmp: 0.24 },
        coating: { inlayGold: 0.45 },
      },
      tactile: { stiffnessMul: 1.06, dampingDelta: -0.02, acousticPitchMul: 1.10 },
    },
  },
  {
    match: (n) => has(n, 'dynax 5', 'maxxum 5'),
    customization: {
      profileId: 'minolta_dynax_5',
      subtitle: 'Light platinum-silver satin finish, fine gentle grip grooves & compact rounded shell',
      opticsBadge: 'Platinum Silver · Fine Ribs',
      palette: {
        headerHex: '#CFD2D5',
        dockHex: '#202327',
        paperHex: '#EFF1F2',
        accentHex: '#2B4357',
        highlightHex: '#83511B',
      },
      deck: {
        surfaceFinish: { roughness: 0.36, anisotropy: 0.05 },
        microstructure: { grainFreq: 1.30, grainAmp: 0.120, brushAmp: 0.0 },
        pigmentation: { metallicTintRgb: [0.87, 0.89, 0.90] },
        coating: { inlayGold: 0.24 },
        geometry: { filletRadiusDp: 23.5, chamferSharpness: 0.32 },
      },
      header: {
        surfaceFinish: { roughness: 0.34 },
        microstructure: { grainFreq: 1.14 },
        pigmentation: { metallicTintRgb: [0.87, 0.89, 0.90] },
        coating: { inlayGold: 0.24 },
      },
      dock: {
        surfaceFinish: { roughness: 0.70 },
        microstructure: { grainFreq: 1.14, polymerRibRelief: 0.72 },
        coating: { inlayGold: 0.24 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: 0.0, acousticPitchMul: 1.14 },
    },
  },
  {
    match: (n) => has(n, 'klasse'),
    customization: {
      profileId: 'fujifilm_klasse',
      subtitle: 'Warm champagne-titanium aluminium, olive-charcoal leatherette & milled exposure dial',
      opticsBadge: 'Champagne Ti-Al · Leatherette',
      palette: {
        headerHex: '#CCC4B2',
        dockHex: '#202320',
        paperHex: '#F1EFE7',
        accentHex: '#2A473C',
        highlightHex: '#845E19',
      },
      deck: {
        surfaceFinish: { roughness: 0.24, anisotropy: 0.28 },
        microstructure: { grainFreq: 1.18, brushAmp: 0.22 },
        pigmentation: { metallicTintRgb: [0.89, 0.85, 0.77] },
        coating: { inlayGold: 0.52 },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.64 },
      },
      header: {
        surfaceFinish: { roughness: 0.23 },
        microstructure: { grainFreq: 1.18, knurlAmp: 0.18 },
        pigmentation: { metallicTintRgb: [0.89, 0.85, 0.77] },
        coating: { inlayGold: 0.52 },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.64 },
      },
      dock: {
        surfaceFinish: { roughness: 0.62 },
        microstructure: { grainFreq: 1.18, leatherRelief: 0.78, polymerRibRelief: 0.14 },
        coating: { inlayGold: 0.52 },
      },
      tactile: { stiffnessMul: 1.05, dampingDelta: 0.02, acousticPitchMul: 1.06 },
    },
  },
  {
    match: (n) => has(n, 'pentax 17'),
    customization: {
      profileId: 'pentax_17',
      subtitle: 'Dark warm magnesium-titanium top, slate-olive leatherette & crisp manual half-frame wind',
      opticsBadge: 'Magnesium-Ti · Half-Frame',
      palette: {
        headerHex: '#474B49',
        dockHex: '#1B201F',
        paperHex: '#EEEDE7',
        accentHex: '#1E4945',
        highlightHex: '#8B421D',
      },
      deck: {
        surfaceFinish: { roughness: 0.33, anisotropy: 0.26 },
        microstructure: { grainFreq: 1.06, grainAmp: 0.48, brushAmp: 0.20 },
        pigmentation: { metallicTintRgb: [0.78, 0.76, 0.72] },
        coating: { inlayGold: 0.15 },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.74 },
      },
      header: {
        surfaceFinish: { roughness: 0.32 },
        microstructure: { grainFreq: 1.06, grainAmp: 0.48 },
        pigmentation: { metallicTintRgb: [0.78, 0.76, 0.72] },
        coating: { inlayGold: 0.15 },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.74 },
      },
      dock: {
        surfaceFinish: { roughness: 0.66 },
        microstructure: { grainFreq: 1.06, leatherRelief: 0.64, polymerRibRelief: 0.30 },
        coating: { inlayGold: 0.15 },
      },
      tactile: { stiffnessMul: 1.16, dampingDelta: -0.05, acousticPitchMul: 1.22 },
    },
  },

  // =========================================================================
  // 3. SELENIUM METER & STUTTGART VULCANITE FAMILY
  // =========================================================================
  {
    match: (n) => has(n, 'retina'),
    customization: {
      profileId: 'kodak_retina',
      subtitle: 'Stuttgart honeycomb selenium meter, razor-milled satin chrome & tight vulcanite',
      opticsBadge: 'Stuttgart Selenium · Vulcanite',
      palette: {
        headerHex: '#22262A',
        dockHex: '#1C1E20',
        paperHex: '#EEEAE0',
        accentHex: '#2F3E4A',
        highlightHex: '#873D1D',
      },
      deck: {
        surfaceFinish: { roughness: 0.22, anisotropy: 0.56 },
        microstructure: { grainFreq: 0.74, grainAmp: 0.175, brushAmp: 0.52 },
        geometry: { filletRadiusDp: 14.5, chamferSharpness: 0.98, bevelWidthDp: 2.35 },
      },
      header: {
        microstructure: { grainFreq: 0.92, seleniumGrid: 1.0 },
        geometry: { filletRadiusDp: 14.5, chamferSharpness: 0.98 },
      },
      dock: {
        surfaceFinish: { roughness: 0.62 },
        microstructure: { grainFreq: 0.92, leatherRelief: 0.96, knurlAmp: 0.0 },
      },
      tactile: { stiffnessMul: 0.98, dampingDelta: 0.01, acousticPitchMul: 0.98 },
    },
  },
  {
    match: (n) => has(n, 'trip 35'),
    customization: {
      profileId: 'olympus_trip_35',
      subtitle: 'Surrounding lens-barrel selenium ring, medium-grain leatherette & iconic red-flag lock',
      opticsBadge: 'Selenium Ring · Red-Flag',
      palette: {
        headerHex: '#2F363D',
        dockHex: '#1A1C1E',
        paperHex: '#EFF0EC',
        accentHex: '#2A4150',
        highlightHex: '#962520',
      },
      deck: {
        surfaceFinish: { roughness: 0.25 },
        microstructure: { grainFreq: 0.74, brushAmp: 0.34 },
        pigmentation: { metallicTintRgb: [0.88, 0.90, 0.92] },
        geometry: { filletRadiusDp: 18.0, chamferSharpness: 0.76 },
      },
      header: {
        microstructure: { grainFreq: 0.74, seleniumGrid: 0.88 },
        geometry: { filletRadiusDp: 18.0, chamferSharpness: 0.76 },
      },
      dock: {
        surfaceFinish: { roughness: 0.65 },
        microstructure: { grainFreq: 0.74, leatherRelief: 0.90 },
      },
      tactile: { stiffnessMul: 1.10, dampingDelta: -0.04, pressDepthDeltaPx: -0.10, acousticPitchMul: 1.18 },
    },
  },
  {
    match: (n) => has(n, 'pen ee'),
    customization: {
      profileId: 'olympus_pen_ee',
      subtitle: 'Compact half-frame selenium eye, vintage teal-charcoal leatherette & brisk thumb-wheel',
      opticsBadge: 'Half-Frame Selenium · Teal',
      palette: {
        headerHex: '#2B333A',
        dockHex: '#1A2326',
        paperHex: '#EDF0EE',
        accentHex: '#22474D',
        highlightHex: '#922922',
      },
      deck: {
        surfaceFinish: { roughness: 0.24 },
        microstructure: { grainFreq: 1.08, brushAmp: 0.30 },
        pigmentation: { metallicTintRgb: [0.87, 0.90, 0.91] },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.78 },
      },
      header: {
        microstructure: { grainFreq: 1.08, seleniumGrid: 0.90 },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.78 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 1.08, leatherRelief: 0.88 },
      },
      tactile: { stiffnessMul: 1.14, dampingDelta: -0.05, pressDepthDeltaPx: -0.14, acousticPitchMul: 1.24 },
    },
  },
  {
    match: (n) => has(n, 'pen d'),
    customization: {
      profileId: 'olympus_pen_d',
      subtitle: 'Gunmetal selenium window, dense fine-pebble leatherette & crisp EV aperture detents',
      opticsBadge: 'Gunmetal Selenium · Fine Pebble',
      palette: {
        headerHex: '#25292E',
        dockHex: '#181A1C',
        paperHex: '#EEEEEA',
        accentHex: '#283B50',
        highlightHex: '#82501A',
      },
      deck: {
        surfaceFinish: { roughness: 0.23 },
        microstructure: { grainFreq: 1.18, brushAmp: 0.32 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.86 },
      },
      header: {
        microstructure: { grainFreq: 1.18, seleniumGrid: 0.92 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.86 },
      },
      dock: {
        surfaceFinish: { roughness: 0.60 },
        microstructure: { grainFreq: 1.18, leatherRelief: 0.92 },
      },
      tactile: { stiffnessMul: 1.08, dampingDelta: -0.02, acousticPitchMul: 1.16 },
    },
  },
  {
    match: (n) => has(n, 'demi ee'),
    customization: {
      profileId: 'canon_demi_ee',
      subtitle: 'Mid-century warm pewter selenium cell, espresso leatherette & rounded 60s shoulders',
      opticsBadge: 'Warm Selenium · Espresso Wrap',
      palette: {
        headerHex: '#2D2F31',
        dockHex: '#201B18',
        paperHex: '#F1EDE5',
        accentHex: '#3C3933',
        highlightHex: '#8A2B20',
      },
      deck: {
        surfaceFinish: { roughness: 0.26 },
        microstructure: { grainFreq: 0.86, brushAmp: 0.28 },
        pigmentation: { metallicTintRgb: [0.89, 0.87, 0.83] },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.66 },
      },
      header: {
        microstructure: { grainFreq: 0.86, seleniumGrid: 0.86 },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.66 },
      },
      dock: {
        surfaceFinish: { roughness: 0.63 },
        microstructure: { grainFreq: 0.86, leatherRelief: 0.86 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.02, acousticPitchMul: 1.04 },
    },
  },
  {
    match: (n) => has(n, 'vitessa'),
    customization: {
      profileId: 'voigtlander_vitessa',
      subtitle: 'Braunschweig bright-chrome barn doors, Prussian-slate & deep German vulcanite',
      opticsBadge: 'Braunschweig · Plunger Chrome',
      palette: {
        headerHex: '#282C31',
        dockHex: '#1A1B1D',
        paperHex: '#F0EDE5',
        accentHex: '#243B54',
        highlightHex: '#825618',
      },
      deck: {
        surfaceFinish: { roughness: 0.20 },
        microstructure: { grainFreq: 1.02, brushAmp: 0.24 },
        pigmentation: { metallicTintRgb: [0.91, 0.92, 0.93] },
        geometry: { filletRadiusDp: 14.0, chamferSharpness: 0.96 },
      },
      header: {
        microstructure: { grainFreq: 1.02, seleniumGrid: 0.94 },
        geometry: { filletRadiusDp: 14.0, chamferSharpness: 0.96 },
      },
      dock: {
        surfaceFinish: { roughness: 0.60 },
        microstructure: { grainFreq: 1.02, leatherRelief: 0.98 },
      },
      tactile: { stiffnessMul: 0.92, dampingDelta: 0.03, pressDepthDeltaPx: 0.18, acousticPitchMul: 0.90 },
    },
  },
  {
    match: (n) => has(n, 'contaflex'),
    customization: {
      profileId: 'zeiss_contaflex',
      subtitle: 'Oberkochen heavy chrome, recessed selenium meter & coarse Zeiss pebble leatherette',
      opticsBadge: 'Oberkochen · Coarse Vulcanite',
      palette: {
        headerHex: '#24282D',
        dockHex: '#191B1E',
        paperHex: '#EFECE4',
        accentHex: '#233B55',
        highlightHex: '#844B1B',
      },
      deck: {
        surfaceFinish: { roughness: 0.24 },
        microstructure: { grainFreq: 0.68, brushAmp: 0.32 },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.94 },
      },
      header: {
        microstructure: { grainFreq: 0.68, seleniumGrid: 0.96 },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.94 },
      },
      dock: {
        surfaceFinish: { roughness: 0.66 },
        microstructure: { grainFreq: 0.68, leatherRelief: 1.0 },
      },
      tactile: { stiffnessMul: 0.88, dampingDelta: 0.02, dragDelta: -0.05, acousticPitchMul: 0.86 },
    },
  },

  // =========================================================================
  // 4. OXIDISED CAST ALUMINIUM & ROTARY SHUTTER FAMILY
  // =========================================================================
  {
    match: (n) => has(n, 'mercury'),
    customization: {
      profileId: 'univex_mercury',
      subtitle: 'Weathered Al₂O₃ tumbled-cast patina, silky oxide bloom & brisk rotary shutter',
      opticsBadge: 'Cast Al₂O₃ · Rotary Shutter',
      palette: {
        headerHex: '#C3C1B8',
        dockHex: '#25292C',
        paperHex: '#ECEAE4',
        accentHex: '#32454B',
        highlightHex: '#7A3924',
      },
      deck: {
        surfaceFinish: { roughness: 0.44 },
        microstructure: { grainFreq: 0.82 },
        ageing: { patina: 0.88, oxidation: 0.84 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.72 },
      },
      header: {
        surfaceFinish: { roughness: 0.44 },
        microstructure: { grainFreq: 0.82 },
        ageing: { patina: 0.88, oxidation: 0.84 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.72 },
      },
      dock: {
        surfaceFinish: { roughness: 0.56 },
        microstructure: { grainFreq: 0.82 },
        ageing: { patina: 0.86, oxidation: 0.82 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: -0.02, acousticPitchMul: 1.06 },
    },
  },
  {
    match: (n) => has(n, 'zorki'),
    customization: {
      profileId: 'zorki_rangefinder',
      subtitle: 'Raw machined Krasnogorsk dull-silver alloy, coarse vulcanite & dry cloth shutter',
      opticsBadge: 'Krasnogorsk Al · Coarse Wrap',
      palette: {
        headerHex: '#C2C1BB',
        dockHex: '#1F201F',
        paperHex: '#EEEDE7',
        accentHex: '#2B3E4D',
        highlightHex: '#862922',
      },
      deck: {
        surfaceFinish: { roughness: 0.36, anisotropy: 0.32 },
        microstructure: { grainFreq: 0.66, brushAmp: 0.34 },
        ageing: { patina: 0.56, oxidation: 0.52 },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.64 },
      },
      header: {
        surfaceFinish: { roughness: 0.35 },
        microstructure: { grainFreq: 0.66, brushAmp: 0.34 },
        ageing: { patina: 0.56, oxidation: 0.52 },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.64 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 0.66, leatherRelief: 0.72 },
        ageing: { patina: 0.42 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.02, acousticPitchMul: 0.94 },
    },
  },
  {
    match: (n) => has(n, 'fed 2'),
    customization: {
      profileId: 'fed_2',
      subtitle: 'Warm Kharkiv pewter-champagne raw alloy, olive-charcoal wrap & crisp shutter release',
      opticsBadge: 'Kharkiv Alloy · Olive Wrap',
      palette: {
        headerHex: '#BFB9AC',
        dockHex: '#21231F',
        paperHex: '#EFECE3',
        accentHex: '#384635',
        highlightHex: '#843920',
      },
      deck: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 0.74, brushAmp: 0.28 },
        pigmentation: { metallicTintRgb: [0.83, 0.80, 0.75] },
        ageing: { patina: 0.64, oxidation: 0.60 },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.68 },
      },
      header: {
        surfaceFinish: { roughness: 0.37 },
        microstructure: { grainFreq: 0.74 },
        pigmentation: { metallicTintRgb: [0.83, 0.80, 0.75] },
        ageing: { patina: 0.64, oxidation: 0.60 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 0.74, leatherRelief: 0.76 },
        ageing: { patina: 0.46 },
      },
      tactile: { stiffnessMul: 0.92, dampingDelta: 0.0, pressDepthDeltaPx: 0.14, acousticPitchMul: 0.90 },
    },
  },
  {
    match: (n) => has(n, 'zenit'),
    customization: {
      profileId: 'zenit_slr',
      subtitle: 'Heavy cast Soviet SLR alloy, deep coarse vinyl wrap & emphatic mirror-slap clack',
      opticsBadge: 'Cast SLR Alloy · Heavy Clack',
      palette: {
        headerHex: '#C0C3C6',
        dockHex: '#1B1D1F',
        paperHex: '#ECEEEB',
        accentHex: '#283B4E',
        highlightHex: '#8A2820',
      },
      deck: {
        surfaceFinish: { roughness: 0.40 },
        microstructure: { grainFreq: 0.60, grainAmp: 0.56 },
        pigmentation: { metallicTintRgb: [0.80, 0.82, 0.84] },
        ageing: { patina: 0.48, oxidation: 0.46 },
        geometry: { filletRadiusDp: 13.5, chamferSharpness: 0.90 },
      },
      header: {
        surfaceFinish: { roughness: 0.40 },
        microstructure: { grainFreq: 0.60 },
        ageing: { patina: 0.48, oxidation: 0.46 },
        geometry: { filletRadiusDp: 13.5, chamferSharpness: 0.90 },
      },
      dock: {
        surfaceFinish: { roughness: 0.66 },
        microstructure: { grainFreq: 0.60, leatherRelief: 0.84 },
        ageing: { patina: 0.32 },
      },
      tactile: { stiffnessMul: 1.08, dampingDelta: -0.06, pressDepthDeltaPx: 0.20, acousticPitchMul: 0.84 },
    },
  },
  {
    match: (n) => has(n, 'bessa ii'),
    customization: {
      profileId: 'voigtlander_bessa_ii',
      subtitle: 'Oxidized German folder nickel-silver, aged medium-format bellows leather & Compur feel',
      opticsBadge: 'Nickel Folder · Aged Leather',
      palette: {
        headerHex: '#C6C2B8',
        dockHex: '#1D1B19',
        paperHex: '#F0ECE3',
        accentHex: '#273E52',
        highlightHex: '#7F4D1D',
      },
      deck: {
        surfaceFinish: { roughness: 0.34 },
        microstructure: { grainFreq: 0.70, brushAmp: 0.30 },
        pigmentation: { metallicTintRgb: [0.86, 0.84, 0.79] },
        ageing: { patina: 0.52, oxidation: 0.48 },
        geometry: { filletRadiusDp: 15.0, chamferSharpness: 0.84 },
      },
      header: {
        surfaceFinish: { roughness: 0.33 },
        microstructure: { grainFreq: 0.70 },
        ageing: { patina: 0.52, oxidation: 0.48 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 0.70, leatherRelief: 0.94 },
        ageing: { patina: 0.34 },
      },
      tactile: { stiffnessMul: 0.84, dampingDelta: 0.08, dragDelta: -0.06, acousticPitchMul: 0.82 },
    },
  },
  {
    match: (n) => has(n, 'argus'),
    customization: {
      profileId: 'argus_brick',
      subtitle: 'Ann Arbor cast alloy & ribbed Bakelite "Brick" with boxy corners and dry rotary click',
      opticsBadge: 'Cast Brick · Ribbed Bakelite',
      palette: {
        headerHex: '#C2BDB0',
        dockHex: '#231F1C',
        paperHex: '#EFECE3',
        accentHex: '#30463E',
        highlightHex: '#84431C',
      },
      deck: {
        surfaceFinish: { roughness: 0.43 },
        microstructure: { grainFreq: 0.56, grainAmp: 0.58 },
        pigmentation: { metallicTintRgb: [0.81, 0.79, 0.74] },
        ageing: { patina: 0.74, oxidation: 0.68 },
        geometry: { filletRadiusDp: 11.5, chamferSharpness: 0.96, bevelWidthDp: 2.20 },
      },
      header: {
        surfaceFinish: { roughness: 0.43 },
        microstructure: { grainFreq: 0.56 },
        ageing: { patina: 0.74, oxidation: 0.68 },
        geometry: { filletRadiusDp: 11.5, chamferSharpness: 0.96 },
      },
      dock: {
        surfaceFinish: { roughness: 0.42 },
        microstructure: { grainFreq: 0.56, bakeliteFlow: 0.88, polymerRibRelief: 0.38 },
        ageing: { patina: 0.50 },
      },
      tactile: { stiffnessMul: 1.12, dampingDelta: -0.04, acousticPitchMul: 1.14 },
    },
  },

  // =========================================================================
  // 5. GRADE-5 TITANIUM & SAPPHIRE FAMILY
  // =========================================================================
  {
    match: (n) => has(n, 'contax'),
    customization: {
      profileId: 'contax_titanium',
      subtitle: 'Warm champagne-titanium Porsche Design shell, fine leatherette & sapphire optics',
      opticsBadge: 'Champagne Ti · Porsche Design',
      palette: {
        headerHex: '#BEB7A8',
        dockHex: '#1F2022',
        paperHex: '#EFECE5',
        accentHex: '#283E52',
        highlightHex: '#805A1A',
      },
      deck: {
        surfaceFinish: { roughness: 0.22, anisotropy: 0.38 },
        microstructure: { grainFreq: 0.94, grainAmp: 0.135, brushAmp: 0.42 },
        pigmentation: { metallicTintRgb: [0.89, 0.86, 0.81] },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.88 },
      },
      header: {
        surfaceFinish: { roughness: 0.26 },
        microstructure: { grainFreq: 1.14 },
        pigmentation: { metallicTintRgb: [0.84, 0.81, 0.75] },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.84 },
      },
      dock: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 1.42, leatherRelief: 0.0, knurlAmp: 0.88 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: 0.02, acousticPitchMul: 1.08 },
    },
  },
  {
    match: (n) => has(n, '35ti', '28ti'),
    customization: {
      profileId: 'nikon_ti_compact',
      subtitle: 'Champagne-bronze titanium body, Seiko instrument dial & ultra-fine charcoal grip',
      opticsBadge: 'Bronze Ti · Seiko Instrument',
      palette: {
        headerHex: '#C4BBA9',
        dockHex: '#1D1F21',
        paperHex: '#F0ECE4',
        accentHex: '#23423C',
        highlightHex: '#815918',
      },
      deck: {
        surfaceFinish: { roughness: 0.25, anisotropy: 0.28 },
        microstructure: { grainFreq: 1.24, grainAmp: 0.34 },
        pigmentation: { metallicTintRgb: [0.83, 0.79, 0.72] },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.90 },
      },
      header: {
        surfaceFinish: { roughness: 0.24, radialPolish: 0.30 },
        microstructure: { grainFreq: 1.24 },
        pigmentation: { metallicTintRgb: [0.83, 0.79, 0.72] },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.90 },
      },
      dock: {
        surfaceFinish: { roughness: 0.58 },
        microstructure: { grainFreq: 1.24, leatherRelief: 0.64 },
      },
      tactile: { stiffnessMul: 1.10, dampingDelta: -0.02, acousticPitchMul: 1.22 },
    },
  },
  {
    match: (n) => has(n, 'om-4'),
    customization: {
      profileId: 'olympus_om4_ti',
      subtitle: 'Silvery-champagne industrial titanium, spot-meter precision & matte pebble wrap',
      opticsBadge: 'Industrial Ti · Spot-Meter',
      palette: {
        headerHex: '#C0C2C0',
        dockHex: '#1B1E21',
        paperHex: '#EDEEEC',
        accentHex: '#274054',
        highlightHex: '#854A1B',
      },
      deck: {
        surfaceFinish: { roughness: 0.33, anisotropy: 0.22 },
        microstructure: { grainFreq: 0.88, grainAmp: 0.48 },
        pigmentation: { metallicTintRgb: [0.80, 0.81, 0.80] },
        geometry: { filletRadiusDp: 15.0, chamferSharpness: 0.88 },
      },
      header: {
        surfaceFinish: { roughness: 0.32 },
        microstructure: { grainFreq: 0.88 },
        geometry: { filletRadiusDp: 15.0, chamferSharpness: 0.88 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 0.88, leatherRelief: 0.68 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: 0.0, acousticPitchMul: 1.04 },
    },
  },
  {
    match: (n) => has(n, 'hexar'),
    customization: {
      profileId: 'konica_hexar',
      subtitle: 'Stealth matte-black body, fine ribbed elastomer & whisper-silent shutter feel',
      opticsBadge: 'Stealth Black · Silent Shutter',
      palette: {
        headerHex: '#282B2E',
        dockHex: '#1A1D21',
        paperHex: '#EAECEF',
        accentHex: '#243C54',
        highlightHex: '#852C23',
      },
      deck: {
        surfaceFinish: { roughness: 0.30, anisotropy: 0.20 },
        microstructure: { grainFreq: 1.22, grainAmp: 0.42 },
        pigmentation: { metallicTintRgb: [0.68, 0.70, 0.72] },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.74 },
      },
      header: {
        surfaceFinish: { roughness: 0.30 },
        microstructure: { grainFreq: 1.22 },
        pigmentation: { metallicTintRgb: [0.68, 0.70, 0.72] },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.74 },
      },
      dock: {
        surfaceFinish: { roughness: 0.68 },
        microstructure: { grainFreq: 1.22, polymerRibRelief: 0.46 },
      },
      tactile: { stiffnessMul: 0.88, dampingDelta: 0.04, acousticPitchMul: 0.74 },
    },
  },
  {
    match: (n) => has(n, 'nikonos'),
    customization: {
      profileId: 'nikonos_marine',
      subtitle: 'Marine matte-black anodized alloy, wide-ribbed waterproof rubber grip & safety-orange index',
      opticsBadge: 'Marine Black · Diving Rubber',
      palette: {
        headerHex: '#222A2D',
        dockHex: '#192226',
        paperHex: '#E9EEEF',
        accentHex: '#1D4952',
        highlightHex: '#963D17',
      },
      deck: {
        surfaceFinish: { roughness: 0.42, anisotropy: 0.16 },
        microstructure: { grainFreq: 0.52, grainAmp: 0.56 },
        pigmentation: { metallicTintRgb: [0.72, 0.75, 0.77] },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.62 },
      },
      header: {
        surfaceFinish: { roughness: 0.42 },
        microstructure: { grainFreq: 0.52 },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.62 },
      },
      dock: {
        surfaceFinish: { roughness: 0.78 },
        microstructure: { grainFreq: 0.52, polymerRibRelief: 0.82 },
      },
      tactile: { stiffnessMul: 0.86, dampingDelta: 0.08, dragDelta: -0.07, pressDepthDeltaPx: 0.22, acousticPitchMul: 0.80 },
    },
  },
  {
    match: (n) => has(n, 'tc-1'),
    customization: {
      profileId: 'minolta_tc1',
      subtitle: 'Hand-finished warm jewel titanium, minimalist satin strip & crisp aperture click',
      opticsBadge: 'Jewel Ti · Ultra-Fine Satin',
      palette: {
        headerHex: '#C2BCB0',
        dockHex: '#1E2023',
        paperHex: '#F0EEE8',
        accentHex: '#2A3E56',
        highlightHex: '#825A1A',
      },
      deck: {
        surfaceFinish: { roughness: 0.22, anisotropy: 0.30 },
        microstructure: { grainFreq: 1.38, grainAmp: 0.28 },
        pigmentation: { metallicTintRgb: [0.86, 0.84, 0.79] },
        geometry: { filletRadiusDp: 14.5, chamferSharpness: 0.92 },
      },
      header: {
        surfaceFinish: { roughness: 0.21 },
        microstructure: { grainFreq: 1.38 },
        geometry: { filletRadiusDp: 14.5, chamferSharpness: 0.92 },
      },
      dock: {
        surfaceFinish: { roughness: 0.52 },
        microstructure: { grainFreq: 1.38, leatherRelief: 0.32 },
      },
      tactile: { stiffnessMul: 1.14, dampingDelta: -0.02, pressDepthDeltaPx: -0.14, acousticPitchMul: 1.28 },
    },
  },
  {
    match: (n) => has(n, 'mju'),
    customization: {
      profileId: 'olympus_mju',
      subtitle: 'Satin pearl-champagne clamshell, smooth organic shell & light capsule shutter',
      opticsBadge: 'Pearl Satin · Clamshell',
      palette: {
        headerHex: '#C4C6CA',
        dockHex: '#1F2227',
        paperHex: '#EEF0F2',
        accentHex: '#2A4256',
        highlightHex: '#7D4B1F',
      },
      deck: {
        surfaceFinish: { roughness: 0.24, anisotropy: 0.14 },
        microstructure: { grainFreq: 1.30, grainAmp: 0.24 },
        pigmentation: { metallicTintRgb: [0.83, 0.84, 0.86] },
        geometry: { filletRadiusDp: 25.0, chamferSharpness: 0.22 },
      },
      header: {
        surfaceFinish: { roughness: 0.23 },
        microstructure: { grainFreq: 1.30 },
        geometry: { filletRadiusDp: 25.0, chamferSharpness: 0.22 },
      },
      dock: {
        surfaceFinish: { roughness: 0.56 },
        microstructure: { grainFreq: 1.30, polymerRibRelief: 0.24 },
      },
      tactile: { stiffnessMul: 1.02, dampingDelta: 0.04, pressDepthDeltaPx: -0.15, acousticPitchMul: 1.16 },
    },
  },
  {
    match: (n) => has(n, 'x1d', 'x2d'),
    customization: {
      profileId: 'hasselblad_x',
      subtitle: 'CNC-milled Nordic matte aluminium-titanium, sculpted rubber grip & Hassy orange',
      opticsBadge: 'Nordic CNC · Sculpted Grip',
      palette: {
        headerHex: '#C2C5C8',
        dockHex: '#1A1D20',
        paperHex: '#ECEEF0',
        accentHex: '#243E52',
        highlightHex: '#923F18',
      },
      deck: {
        surfaceFinish: { roughness: 0.28, anisotropy: 0.18 },
        microstructure: { grainFreq: 1.18, grainAmp: 0.36 },
        pigmentation: { metallicTintRgb: [0.82, 0.84, 0.86] },
        geometry: { filletRadiusDp: 17.0, chamferSharpness: 0.86 },
      },
      header: {
        surfaceFinish: { roughness: 0.27 },
        microstructure: { grainFreq: 1.18 },
        geometry: { filletRadiusDp: 17.0, chamferSharpness: 0.86 },
      },
      dock: {
        surfaceFinish: { roughness: 0.68 },
        microstructure: { grainFreq: 1.18, polymerRibRelief: 0.58 },
      },
      tactile: { stiffnessMul: 0.92, dampingDelta: 0.04, dragDelta: -0.04, acousticPitchMul: 0.88 },
    },
  },
  {
    match: (n) => has(n, 'x-pro', 'x100', 'gfx 50r'),
    customization: {
      profileId: 'fujifilm_rangefinder_ti',
      subtitle: 'Graphite-titanium milled deck, fine Fujifilm leatherette & crisp aperture-ring detents',
      opticsBadge: 'Graphite Ti · Fine Leatherette',
      palette: {
        headerHex: '#C4C7CA',
        dockHex: '#1B1D20',
        paperHex: '#ECEEEB',
        accentHex: '#22463E',
        highlightHex: '#8E2821',
      },
      deck: {
        surfaceFinish: { roughness: 0.29, anisotropy: 0.24 },
        microstructure: { grainFreq: 0.96, grainAmp: 0.16 },
        pigmentation: { metallicTintRgb: [0.76, 0.78, 0.80] },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.84 },
      },
      header: {
        surfaceFinish: { roughness: 0.28 },
        microstructure: { grainFreq: 0.96, knurlAmp: 0.16 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.84 },
      },
      dock: {
        surfaceFinish: { roughness: 0.62 },
        microstructure: { grainFreq: 0.96, leatherRelief: 0.84 },
      },
      tactile: { stiffnessMul: 1.08, dampingDelta: -0.02, acousticPitchMul: 1.14 },
    },
  },
  {
    match: (n) => has(n, 'leica q', 'leica sl'),
    customization: {
      profileId: 'leica_q_sl',
      subtitle: 'Wetzlar milled matte-black anodized aluminum, diamond-pattern leatherette & red index',
      opticsBadge: 'Wetzlar Matte Black · Diamond Wrap',
      palette: {
        headerHex: '#242629',
        dockHex: '#181A1C',
        paperHex: '#EDEDEB',
        accentHex: '#2B353E',
        highlightHex: '#8D2323',
      },
      deck: {
        surfaceFinish: { roughness: 0.26, anisotropy: 0.18 },
        microstructure: { grainFreq: 1.12, grainAmp: 0.34 },
        pigmentation: { metallicTintRgb: [0.77, 0.78, 0.80] },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.82 },
      },
      header: {
        surfaceFinish: { roughness: 0.25 },
        microstructure: { grainFreq: 1.12 },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.82 },
      },
      dock: {
        surfaceFinish: { roughness: 0.58 },
        microstructure: { grainFreq: 1.12, leatherRelief: 0.70, knurlAmp: 0.36 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.04, acousticPitchMul: 0.96 },
    },
  },

  // =========================================================================
  // 6. BRASSED BLACK LACQUER & BAKELITE FAMILY
  // =========================================================================
  {
    match: (n) => has(n, 'leica m4', 'leica m6', 'leica m7', 'leica mp', 'leica m-a'),
    customization: {
      profileId: 'leica_black_paint',
      subtitle: 'Gloss Wetzlar black paint worn to CuZn37 brass edges & tight sharkskin vulcanite',
      opticsBadge: 'Black Paint · Brassed · Vulcanite',
      palette: {
        headerHex: '#1B1A18',
        dockHex: '#171614',
        paperHex: '#F0EBE1',
        accentHex: '#664517',
        highlightHex: '#872422',
      },
      deck: {
        surfaceFinish: { roughness: 0.17 },
        microstructure: { grainFreq: 1.12 },
        ageing: { wearPolishing: 0.86 },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.76 },
      },
      header: {
        surfaceFinish: { roughness: 0.16 },
        microstructure: { grainFreq: 1.12 },
        ageing: { wearPolishing: 0.88 },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.76 },
      },
      dock: {
        surfaceFinish: { roughness: 0.56 },
        microstructure: { grainFreq: 1.12, leatherRelief: 0.84, bakeliteFlow: 0.24 },
      },
      tactile: { stiffnessMul: 0.94, dampingDelta: 0.02, acousticPitchMul: 0.92 },
    },
  },
  {
    match: (n) => has(n, 'nikon f3', 'fm3a', 'nikon fa', 'nikon fe2', 'nikon em'),
    customization: {
      profileId: 'nikon_black_enamel',
      subtitle: 'Satin-black Giugiaro enamel over brass, crisp pebble wrap & red accent stripe',
      opticsBadge: 'Satin Black · Giugiaro Red',
      palette: {
        headerHex: '#1E2022',
        dockHex: '#181A1C',
        paperHex: '#EEEDE8',
        accentHex: '#283D4F',
        highlightHex: '#94231E',
      },
      deck: {
        surfaceFinish: { roughness: 0.24 },
        microstructure: { grainFreq: 0.82 },
        ageing: { wearPolishing: 0.64 },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.92 },
      },
      header: {
        surfaceFinish: { roughness: 0.24 },
        microstructure: { grainFreq: 0.82 },
        ageing: { wearPolishing: 0.66 },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.92 },
      },
      dock: {
        surfaceFinish: { roughness: 0.62 },
        microstructure: { grainFreq: 0.82, leatherRelief: 0.88, bakeliteFlow: 0.18 },
      },
      tactile: { stiffnessMul: 1.08, dampingDelta: -0.02, acousticPitchMul: 1.12 },
    },
  },
  {
    match: (n) => has(n, 'canon f-1', 'canon a-1'),
    customization: {
      profileId: 'canon_black_pro',
      subtitle: 'Heavy glossy black enamel over solid brass, fine pebble wrap & damped pro lever',
      opticsBadge: 'Pro Black Enamel · Brassed',
      palette: {
        headerHex: '#1C1C1D',
        dockHex: '#171819',
        paperHex: '#EFECE6',
        accentHex: '#2B3D52',
        highlightHex: '#8E2B1E',
      },
      deck: {
        surfaceFinish: { roughness: 0.19 },
        microstructure: { grainFreq: 0.96 },
        ageing: { wearPolishing: 0.78 },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.86 },
      },
      header: {
        surfaceFinish: { roughness: 0.19 },
        microstructure: { grainFreq: 0.96 },
        ageing: { wearPolishing: 0.80 },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.86 },
      },
      dock: {
        surfaceFinish: { roughness: 0.60 },
        microstructure: { grainFreq: 0.96, leatherRelief: 0.80, bakeliteFlow: 0.22 },
      },
      tactile: { stiffnessMul: 1.02, dampingDelta: 0.02, acousticPitchMul: 1.02 },
    },
  },
  {
    match: (n) => has(n, 'mamiya 645', 'mamiya rb', 'mamiya rz', 'mamiya 6', 'mamiya 7'),
    customization: {
      profileId: 'mamiya_black_mf',
      subtitle: 'Matte studio-black medium-format chassis, bold coarse pebble wrap & weighted crank',
      opticsBadge: 'Studio Matte Black · Coarse Wrap',
      palette: {
        headerHex: '#1D1F21',
        dockHex: '#17191B',
        paperHex: '#EDEBE6',
        accentHex: '#24434A',
        highlightHex: '#7E4E1B',
      },
      deck: {
        surfaceFinish: { roughness: 0.30 },
        microstructure: { grainFreq: 0.56 },
        ageing: { wearPolishing: 0.44 },
        geometry: { filletRadiusDp: 14.5, chamferSharpness: 0.88 },
      },
      header: {
        surfaceFinish: { roughness: 0.30 },
        microstructure: { grainFreq: 0.56 },
        ageing: { wearPolishing: 0.44 },
        geometry: { filletRadiusDp: 14.5, chamferSharpness: 0.88 },
      },
      dock: {
        surfaceFinish: { roughness: 0.66 },
        microstructure: { grainFreq: 0.56, leatherRelief: 0.92, bakeliteFlow: 0.16 },
      },
      tactile: { stiffnessMul: 0.86, dampingDelta: -0.02, dragDelta: -0.06, pressDepthDeltaPx: 0.20, acousticPitchMul: 0.80 },
    },
  },
  {
    match: (n) => has(n, 'pentax 67'),
    customization: {
      profileId: 'pentax_67',
      subtitle: 'Brassed black-enamel studio giant, warm walnut-Bakelite grip & resonant shutter thump',
      opticsBadge: 'Brassed Enamel · Walnut Grip',
      palette: {
        headerHex: '#1E1B18',
        dockHex: '#221914',
        paperHex: '#F1EBE0',
        accentHex: '#69401A',
        highlightHex: '#82281F',
      },
      deck: {
        surfaceFinish: { roughness: 0.23 },
        microstructure: { grainFreq: 0.58 },
        ageing: { wearPolishing: 0.82 },
        geometry: { filletRadiusDp: 15.0, chamferSharpness: 0.86 },
      },
      header: {
        surfaceFinish: { roughness: 0.22 },
        microstructure: { grainFreq: 0.58 },
        ageing: { wearPolishing: 0.84 },
        geometry: { filletRadiusDp: 15.0, chamferSharpness: 0.86 },
      },
      dock: {
        surfaceFinish: { roughness: 0.36 },
        microstructure: { grainFreq: 0.58, bakeliteFlow: 0.88, leatherRelief: 0.58 },
      },
      tactile: { stiffnessMul: 0.82, dampingDelta: -0.05, dragDelta: -0.08, pressDepthDeltaPx: 0.26, acousticPitchMul: 0.72 },
    },
  },
  {
    match: (n) => has(n, 'pentax p30', 'super a'),
    customization: {
      profileId: 'pentax_80s_black',
      subtitle: 'Charcoal polycarbonate-enamel, fine ribbed grip & crisp 80s emerald-LED index',
      opticsBadge: 'Charcoal Satin · Ribbed Grip',
      palette: {
        headerHex: '#222427',
        dockHex: '#1B1D20',
        paperHex: '#ECEEEB',
        accentHex: '#244643',
        highlightHex: '#7D4C1C',
      },
      deck: {
        surfaceFinish: { roughness: 0.34 },
        microstructure: { grainFreq: 0.94 },
        ageing: { wearPolishing: 0.28 },
        geometry: { filletRadiusDp: 19.0, chamferSharpness: 0.58 },
      },
      header: {
        surfaceFinish: { roughness: 0.34 },
        microstructure: { grainFreq: 0.94 },
        ageing: { wearPolishing: 0.28 },
        geometry: { filletRadiusDp: 19.0, chamferSharpness: 0.58 },
      },
      dock: {
        surfaceFinish: { roughness: 0.70 },
        microstructure: { grainFreq: 0.94, polymerRibRelief: 0.64, bakeliteFlow: 0.20 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: 0.02, acousticPitchMul: 1.10 },
    },
  },
  {
    match: (n) => has(n, 'hasselblad 503'),
    customization: {
      profileId: 'hasselblad_503',
      subtitle: 'Swedish matte black-anodised body, medium-coarse leatherette & knurled chrome accents',
      opticsBadge: 'Swedish Black · Knurled Trim',
      palette: {
        headerHex: '#1A1C1F',
        dockHex: '#16181A',
        paperHex: '#EEEEEB',
        accentHex: '#243C4E',
        highlightHex: '#7E511B',
      },
      deck: {
        surfaceFinish: { roughness: 0.24 },
        microstructure: { grainFreq: 0.64 },
        ageing: { wearPolishing: 0.52 },
        geometry: { filletRadiusDp: 14.0, chamferSharpness: 0.94 },
      },
      header: {
        surfaceFinish: { roughness: 0.24 },
        microstructure: { grainFreq: 0.64, knurlAmp: 0.26 },
        ageing: { wearPolishing: 0.52 },
        geometry: { filletRadiusDp: 14.0, chamferSharpness: 0.94 },
      },
      dock: {
        surfaceFinish: { roughness: 0.60 },
        microstructure: { grainFreq: 0.64, leatherRelief: 0.94, knurlAmp: 0.30 },
      },
      tactile: { stiffnessMul: 0.88, dampingDelta: -0.03, dragDelta: -0.06, acousticPitchMul: 0.82 },
    },
  },
  {
    match: (n) => has(n, 'bronica', 'mat-124', 'fx-3'),
    customization: {
      profileId: 'classic_pebble_black',
      subtitle: 'Vintage satin-black enamel, deep pronounced pebble leatherette & warm gold index',
      opticsBadge: 'Satin Black · Deep Pebble',
      palette: {
        headerHex: '#1D1D1C',
        dockHex: '#181817',
        paperHex: '#EFECE4',
        accentHex: '#2B463C',
        highlightHex: '#82501B',
      },
      deck: {
        surfaceFinish: { roughness: 0.27 },
        microstructure: { grainFreq: 0.62 },
        ageing: { wearPolishing: 0.68 },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.86 },
      },
      header: {
        surfaceFinish: { roughness: 0.27 },
        microstructure: { grainFreq: 0.62 },
        ageing: { wearPolishing: 0.68 },
      },
      dock: {
        surfaceFinish: { roughness: 0.65 },
        microstructure: { grainFreq: 0.62, leatherRelief: 0.96, bakeliteFlow: 0.14 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.0, acousticPitchMul: 0.94 },
    },
  },
  {
    match: (n) => has(n, 'x-700', 'x-500'),
    customization: {
      profileId: 'minolta_x700',
      subtitle: 'Smooth matte-black 80s chassis, fine ergonomic grip ribs & silky touch-switch shutter',
      opticsBadge: 'Matte Black · Ergonomic Ribs',
      palette: {
        headerHex: '#1F2124',
        dockHex: '#191B1E',
        paperHex: '#EDEFEB',
        accentHex: '#234640',
        highlightHex: '#884C18',
      },
      deck: {
        surfaceFinish: { roughness: 0.31 },
        microstructure: { grainFreq: 1.06 },
        ageing: { wearPolishing: 0.26 },
        geometry: { filletRadiusDp: 20.5, chamferSharpness: 0.50 },
      },
      header: {
        surfaceFinish: { roughness: 0.31 },
        microstructure: { grainFreq: 1.06 },
        ageing: { wearPolishing: 0.26 },
        geometry: { filletRadiusDp: 20.5, chamferSharpness: 0.50 },
      },
      dock: {
        surfaceFinish: { roughness: 0.68 },
        microstructure: { grainFreq: 1.06, polymerRibRelief: 0.70, bakeliteFlow: 0.18 },
      },
      tactile: { stiffnessMul: 0.98, dampingDelta: 0.04, pressDepthDeltaPx: -0.10, acousticPitchMul: 1.02 },
    },
  },
  {
    match: (n) => has(n, 'olympus xa'),
    customization: {
      profileId: 'olympus_xa',
      subtitle: 'Sleek injection-moulded black clamshell, micro-grain shell & red feather-touch shutter',
      opticsBadge: 'Black Clamshell · Feather-Touch',
      palette: {
        headerHex: '#1E2023',
        dockHex: '#1A1C1F',
        paperHex: '#EEEDF0',
        accentHex: '#2A3E54',
        highlightHex: '#982520',
      },
      deck: {
        surfaceFinish: { roughness: 0.25 },
        microstructure: { grainFreq: 1.32 },
        ageing: { wearPolishing: 0.34 },
        geometry: { filletRadiusDp: 24.0, chamferSharpness: 0.28 },
      },
      header: {
        surfaceFinish: { roughness: 0.25 },
        microstructure: { grainFreq: 1.32 },
        ageing: { wearPolishing: 0.34 },
        geometry: { filletRadiusDp: 24.0, chamferSharpness: 0.28 },
      },
      dock: {
        surfaceFinish: { roughness: 0.44 },
        microstructure: { grainFreq: 1.32, bakeliteFlow: 0.54, polymerRibRelief: 0.24 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.06, pressDepthDeltaPx: -0.22, acousticPitchMul: 1.20 },
    },
  },
  {
    match: (n) => has(n, 'gw690'),
    customization: {
      profileId: 'fujifilm_gw690',
      subtitle: 'Charcoal-black medium-format rangefinder, broad rubberized ribs & mechanical leaf-shutter',
      opticsBadge: '6×9 Charcoal · Broad Ribs',
      palette: {
        headerHex: '#202224',
        dockHex: '#191B1D',
        paperHex: '#EEEDE8',
        accentHex: '#26453E',
        highlightHex: '#86471B',
      },
      deck: {
        surfaceFinish: { roughness: 0.35 },
        microstructure: { grainFreq: 0.54 },
        ageing: { wearPolishing: 0.48 },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.78 },
      },
      header: {
        surfaceFinish: { roughness: 0.35 },
        microstructure: { grainFreq: 0.54 },
        ageing: { wearPolishing: 0.48 },
      },
      dock: {
        surfaceFinish: { roughness: 0.72 },
        microstructure: { grainFreq: 0.54, polymerRibRelief: 0.76, leatherRelief: 0.40 },
      },
      tactile: { stiffnessMul: 0.88, dampingDelta: -0.02, dragDelta: -0.05, acousticPitchMul: 0.84 },
    },
  },
  {
    match: (n) => has(n, 'bessa r', '500g', 'ektar h35'),
    customization: {
      profileId: 'compact_bakelite_black',
      subtitle: 'Warm matte phenolic black shell, classic resin-moulded grip & light brisk shutter',
      opticsBadge: 'Warm Phenolic · Bakelite',
      palette: {
        headerHex: '#23201E',
        dockHex: '#1E1B18',
        paperHex: '#F0ECE3',
        accentHex: '#594220',
        highlightHex: '#843A1E',
      },
      deck: {
        surfaceFinish: { roughness: 0.32 },
        microstructure: { grainFreq: 0.88 },
        ageing: { wearPolishing: 0.42 },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.56 },
      },
      header: {
        surfaceFinish: { roughness: 0.32 },
        microstructure: { grainFreq: 0.88 },
        ageing: { wearPolishing: 0.42 },
      },
      dock: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 0.88, bakeliteFlow: 0.82 },
      },
      tactile: { stiffnessMul: 1.06, dampingDelta: -0.02, pressDepthDeltaPx: -0.10, acousticPitchMul: 1.16 },
    },
  },

  // =========================================================================
  // 7. HEAVY SATIN CHROMIUM & VULCANITE FAMILY
  // =========================================================================
  {
    match: (n) => has(n, 'fm2', 'nikon fm', 'nikon fe'),
    customization: {
      profileId: 'nikon_fm_chrome',
      subtitle: 'Industrial bright satin chromium, coarse Nikon pebble leatherette & crisp snap',
      opticsBadge: 'Nikon Chrome · Coarse Pebble',
      palette: {
        headerHex: '#CED3D7',
        dockHex: '#1B1D20',
        paperHex: '#EEF0EC',
        accentHex: '#293E50',
        highlightHex: '#8E2920',
      },
      deck: {
        surfaceFinish: { roughness: 0.24, anisotropy: 0.40 },
        microstructure: { grainFreq: 0.66, brushAmp: 0.38 },
        pigmentation: { metallicTintRgb: [0.89, 0.91, 0.93] },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.94 },
      },
      header: {
        surfaceFinish: { roughness: 0.24 },
        microstructure: { grainFreq: 0.66, brushAmp: 0.38 },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.94 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 0.66, leatherRelief: 0.96 },
      },
      tactile: { stiffnessMul: 1.06, dampingDelta: -0.02, acousticPitchMul: 1.08 },
    },
  },
  {
    match: (n) => has(n, 'z fc'),
    customization: {
      profileId: 'nikon_zfc',
      subtitle: 'Modern satin-silver magnesium deck, tight fine-pebble grip & crisp machined dials',
      opticsBadge: 'Silver Mg · Fine Pebble',
      palette: {
        headerHex: '#D2D6DA',
        dockHex: '#1A1D21',
        paperHex: '#EFF1F2',
        accentHex: '#264056',
        highlightHex: '#8E2720',
      },
      deck: {
        surfaceFinish: { roughness: 0.22, anisotropy: 0.28 },
        microstructure: { grainFreq: 1.04, brushAmp: 0.24 },
        pigmentation: { metallicTintRgb: [0.91, 0.92, 0.94] },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.84 },
      },
      header: {
        surfaceFinish: { roughness: 0.22 },
        microstructure: { grainFreq: 1.04 },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.84 },
      },
      dock: {
        surfaceFinish: { roughness: 0.60 },
        microstructure: { grainFreq: 1.04, leatherRelief: 0.82 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: 0.02, acousticPitchMul: 1.12 },
    },
  },
  {
    match: (n) => has(n, 'ae-1', 'ftb'),
    customization: {
      profileId: 'canon_ae1_chrome',
      subtitle: 'Warm bright Japanese satin chrome, supple medium-grain wrap & velvety wind stroke',
      opticsBadge: 'Warm Chrome · Supple Wrap',
      palette: {
        headerHex: '#D1CFC9',
        dockHex: '#1C1D1E',
        paperHex: '#F0EEE8',
        accentHex: '#2A3E54',
        highlightHex: '#8C2B22',
      },
      deck: {
        surfaceFinish: { roughness: 0.21, anisotropy: 0.30 },
        microstructure: { grainFreq: 0.90, brushAmp: 0.28 },
        pigmentation: { metallicTintRgb: [0.91, 0.90, 0.88] },
        geometry: { filletRadiusDp: 18.0, chamferSharpness: 0.78 },
      },
      header: {
        surfaceFinish: { roughness: 0.21 },
        microstructure: { grainFreq: 0.90 },
        geometry: { filletRadiusDp: 18.0, chamferSharpness: 0.78 },
      },
      dock: {
        surfaceFinish: { roughness: 0.60 },
        microstructure: { grainFreq: 0.90, leatherRelief: 0.86 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.03, acousticPitchMul: 0.98 },
    },
  },
  {
    match: (n) => has(n, 'k1000', 'me super', 'pentax mx'),
    customization: {
      profileId: 'pentax_k_chrome',
      subtitle: 'Bright silvery Asahi chromium, dense tight leatherette & snappy mechanical wind',
      opticsBadge: 'Asahi Chrome · Tight Leather',
      palette: {
        headerHex: '#D4D6D7',
        dockHex: '#1B1C1E',
        paperHex: '#EFEFEA',
        accentHex: '#27453C',
        highlightHex: '#844A1C',
      },
      deck: {
        surfaceFinish: { roughness: 0.23, anisotropy: 0.34 },
        microstructure: { grainFreq: 0.98, brushAmp: 0.32 },
        pigmentation: { metallicTintRgb: [0.91, 0.92, 0.92] },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.90 },
      },
      header: {
        surfaceFinish: { roughness: 0.23 },
        microstructure: { grainFreq: 0.98 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.90 },
      },
      dock: {
        surfaceFinish: { roughness: 0.62 },
        microstructure: { grainFreq: 0.98, leatherRelief: 0.92 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: -0.02, acousticPitchMul: 1.06 },
    },
  },
  {
    match: (n) => has(n, 'srt 101', 'xd-7'),
    customization: {
      profileId: 'minolta_srt_chrome',
      subtitle: 'Heavy warm-pewter satin chrome, supple fine-grain leatherette & smooth weighted lever',
      opticsBadge: 'Pewter Chrome · Fine Leather',
      palette: {
        headerHex: '#CCCAC4',
        dockHex: '#1C1B1A',
        paperHex: '#F0EDE6',
        accentHex: '#2A3F52',
        highlightHex: '#854B1B',
      },
      deck: {
        surfaceFinish: { roughness: 0.25, anisotropy: 0.36 },
        microstructure: { grainFreq: 1.08, brushAmp: 0.34 },
        pigmentation: { metallicTintRgb: [0.88, 0.87, 0.85] },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.86 },
      },
      header: {
        surfaceFinish: { roughness: 0.25 },
        microstructure: { grainFreq: 1.08 },
        geometry: { filletRadiusDp: 16.5, chamferSharpness: 0.86 },
      },
      dock: {
        surfaceFinish: { roughness: 0.59 },
        microstructure: { grainFreq: 1.08, leatherRelief: 0.88 },
      },
      tactile: { stiffnessMul: 0.94, dampingDelta: 0.04, dragDelta: -0.03, acousticPitchMul: 0.94 },
    },
  },
  {
    match: (n) => has(n, 'om-1', 'om-2', 'om-10'),
    customization: {
      profileId: 'olympus_om_chrome',
      subtitle: 'Sleek Maitani pale-silver satin chrome, ultra-fine pebble wrap & whisper cloth shutter',
      opticsBadge: 'Maitani Chrome · Ultra-Fine',
      palette: {
        headerHex: '#D3D7DB',
        dockHex: '#1A1C1F',
        paperHex: '#EFF0EE',
        accentHex: '#283E54',
        highlightHex: '#883D22',
      },
      deck: {
        surfaceFinish: { roughness: 0.20, anisotropy: 0.30 },
        microstructure: { grainFreq: 1.18, brushAmp: 0.26 },
        pigmentation: { metallicTintRgb: [0.91, 0.93, 0.94] },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.92 },
      },
      header: {
        surfaceFinish: { roughness: 0.20 },
        microstructure: { grainFreq: 1.18 },
        geometry: { filletRadiusDp: 15.5, chamferSharpness: 0.92 },
      },
      dock: {
        surfaceFinish: { roughness: 0.58 },
        microstructure: { grainFreq: 1.18, leatherRelief: 0.84 },
      },
      tactile: { stiffnessMul: 0.96, dampingDelta: 0.06, acousticPitchMul: 0.88 },
    },
  },
  {
    match: (n) => has(n, '35 rc'),
    customization: {
      profileId: 'olympus_35rc',
      subtitle: 'Brushed compact satin chrome, tight micro-pebble rangefinder wrap & brisk shutter',
      opticsBadge: 'Brushed Compact · Micro-Pebble',
      palette: {
        headerHex: '#CFD3D6',
        dockHex: '#1C1E20',
        paperHex: '#EEF0EE',
        accentHex: '#24464B',
        highlightHex: '#834C1C',
      },
      deck: {
        surfaceFinish: { roughness: 0.24, anisotropy: 0.44 },
        microstructure: { grainFreq: 1.24, brushAmp: 0.40 },
        geometry: { filletRadiusDp: 17.0, chamferSharpness: 0.84 },
      },
      header: {
        surfaceFinish: { roughness: 0.24 },
        microstructure: { grainFreq: 1.24, brushAmp: 0.40 },
        geometry: { filletRadiusDp: 17.0, chamferSharpness: 0.84 },
      },
      dock: {
        surfaceFinish: { roughness: 0.60 },
        microstructure: { grainFreq: 1.24, leatherRelief: 0.90 },
      },
      tactile: { stiffnessMul: 1.10, dampingDelta: -0.02, pressDepthDeltaPx: -0.10, acousticPitchMul: 1.18 },
    },
  },
  {
    match: (n) => has(n, 'electro 35'),
    customization: {
      profileId: 'yashica_electro_35',
      subtitle: 'Warm champagne-silver satin chrome, classic bold pebble wrap & long leaf-shutter stroke',
      opticsBadge: 'Warm Silver · Bold Pebble',
      palette: {
        headerHex: '#CFCBC0',
        dockHex: '#1D1B19',
        paperHex: '#F1EEE5',
        accentHex: '#2E463B',
        highlightHex: '#885416',
      },
      deck: {
        surfaceFinish: { roughness: 0.26, anisotropy: 0.32 },
        microstructure: { grainFreq: 0.72, brushAmp: 0.30 },
        pigmentation: { metallicTintRgb: [0.89, 0.87, 0.82] },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.76 },
      },
      header: {
        surfaceFinish: { roughness: 0.26 },
        microstructure: { grainFreq: 0.72 },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.76 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 0.72, leatherRelief: 0.95 },
      },
      tactile: { stiffnessMul: 0.90, dampingDelta: 0.05, pressDepthDeltaPx: 0.20, acousticPitchMul: 0.90 },
    },
  },

  // =========================================================================
  // 8. ANODIZED MAGNESIUM & ELASTOMER GRIP FAMILY
  // =========================================================================
  {
    match: (n) => has(n, 'nikon f4', 'nikon f5', 'nikon f6', 'nikon f90', 'nikon f100'),
    customization: {
      profileId: 'nikon_pro_af_magnesium',
      subtitle: 'Dark graphite pro magnesium, bold Giugiaro deep rubber ribs & decisive motor detent',
      opticsBadge: 'Pro Graphite · Deep Rubber Ribs',
      palette: {
        headerHex: '#2A2E33',
        dockHex: '#17191C',
        paperHex: '#EAECEF',
        accentHex: '#233B52',
        highlightHex: '#95231D',
      },
      deck: {
        surfaceFinish: { roughness: 0.34 },
        microstructure: { grainFreq: 0.56, grainAmp: 0.52 },
        geometry: { filletRadiusDp: 20.0, chamferSharpness: 0.54 },
      },
      header: {
        surfaceFinish: { roughness: 0.34 },
        microstructure: { grainFreq: 0.56 },
        geometry: { filletRadiusDp: 20.0, chamferSharpness: 0.54 },
      },
      dock: {
        surfaceFinish: { roughness: 0.76 },
        microstructure: { grainFreq: 0.56, polymerRibRelief: 0.98 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.08, dampingDelta: -0.04, acousticPitchMul: 1.14 },
    },
  },
  {
    match: (n) => has(n, 'nikon d', 'nikon z'),
    customization: {
      profileId: 'nikon_digital_magnesium',
      subtitle: 'Micro-blasted black magnesium, medium-wide sculpted elastomer & crisp Nikon dial click',
      opticsBadge: 'Black Mg · Medium Elastomer',
      palette: {
        headerHex: '#282D32',
        dockHex: '#181A1D',
        paperHex: '#EBECEF',
        accentHex: '#243E56',
        highlightHex: '#94251F',
      },
      deck: {
        surfaceFinish: { roughness: 0.32 },
        microstructure: { grainFreq: 0.74, grainAmp: 0.46 },
        geometry: { filletRadiusDp: 21.0, chamferSharpness: 0.48 },
      },
      header: {
        surfaceFinish: { roughness: 0.32 },
        microstructure: { grainFreq: 0.74 },
        geometry: { filletRadiusDp: 21.0, chamferSharpness: 0.48 },
      },
      dock: {
        surfaceFinish: { roughness: 0.74 },
        microstructure: { grainFreq: 0.74, polymerRibRelief: 0.88 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.04, dampingDelta: -0.02, acousticPitchMul: 1.08 },
    },
  },
  {
    match: (n) => has(n, 'powershot', 'sure shot'),
    customization: {
      profileId: 'canon_compact_polymer',
      subtitle: 'Satin dark-pewter polymer shell, fine thumb-grip grooves & rounded compact contours',
      opticsBadge: 'Satin Pewter · Fine Thumb Ribs',
      palette: {
        headerHex: '#303438',
        dockHex: '#1E2125',
        paperHex: '#ECEEF0',
        accentHex: '#2B4358',
        highlightHex: '#824E20',
      },
      deck: {
        surfaceFinish: { roughness: 0.27 },
        microstructure: { grainFreq: 1.26, grainAmp: 0.32 },
        geometry: { filletRadiusDp: 23.5, chamferSharpness: 0.30 },
      },
      header: {
        surfaceFinish: { roughness: 0.27 },
        microstructure: { grainFreq: 1.26 },
        geometry: { filletRadiusDp: 23.5, chamferSharpness: 0.30 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 1.26, polymerRibRelief: 0.62 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.02, dampingDelta: 0.02, pressDepthDeltaPx: -0.10, acousticPitchMul: 1.12 },
    },
  },
  {
    match: (n) => has(n, 'eos'),
    customization: {
      profileId: 'canon_eos_black_pro',
      subtitle: 'Charcoal-black pro magnesium, fine sculpted soft-touch grip & velvet rear control dial',
      opticsBadge: 'Charcoal Mg · Soft Fine Ribs',
      palette: {
        headerHex: '#2B2E32',
        dockHex: '#191B1E',
        paperHex: '#EAECEF',
        accentHex: '#273E56',
        highlightHex: '#912622',
      },
      deck: {
        surfaceFinish: { roughness: 0.30 },
        microstructure: { grainFreq: 1.06, grainAmp: 0.42 },
        geometry: { filletRadiusDp: 24.0, chamferSharpness: 0.32 },
      },
      header: {
        surfaceFinish: { roughness: 0.30 },
        microstructure: { grainFreq: 1.06 },
        geometry: { filletRadiusDp: 24.0, chamferSharpness: 0.32 },
      },
      dock: {
        surfaceFinish: { roughness: 0.70 },
        microstructure: { grainFreq: 1.06, polymerRibRelief: 0.84 },
        coating: { inlayGold: 0.20 },
      },
      tactile: { stiffnessMul: 0.94, dampingDelta: 0.03, acousticPitchMul: 0.94 },
    },
  },
  {
    match: (n) => has(n, 'sony'),
    customization: {
      profileId: 'sony_alpha_magnesium',
      subtitle: 'Obsidian matte-anodised magnesium, tight micro-textured elastomer & cinnabar mount ring',
      opticsBadge: 'Obsidian Mg · Tight Micro-Ribs',
      palette: {
        headerHex: '#26292E',
        dockHex: '#16181C',
        paperHex: '#E9ECEF',
        accentHex: '#263D54',
        highlightHex: '#944419',
      },
      deck: {
        surfaceFinish: { roughness: 0.33 },
        microstructure: { grainFreq: 1.34, grainAmp: 0.48 },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.72 },
      },
      header: {
        surfaceFinish: { roughness: 0.33 },
        microstructure: { grainFreq: 1.34 },
        geometry: { filletRadiusDp: 17.5, chamferSharpness: 0.72 },
      },
      dock: {
        surfaceFinish: { roughness: 0.72 },
        microstructure: { grainFreq: 1.34, polymerRibRelief: 0.76 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.08, dampingDelta: 0.0, pressDepthDeltaPx: -0.08, acousticPitchMul: 1.18 },
    },
  },
  {
    match: (n) => has(n, 'lumix'),
    customization: {
      profileId: 'lumix_magnesium',
      subtitle: 'Gunmetal-graphite hybrid magnesium, dense micro-pebble elastomer & copper-red accent',
      opticsBadge: 'Gunmetal Mg · Pebble Elastomer',
      palette: {
        headerHex: '#2E3236',
        dockHex: '#1A1C1F',
        paperHex: '#EAECEE',
        accentHex: '#21474C',
        highlightHex: '#8C3720',
      },
      deck: {
        surfaceFinish: { roughness: 0.36 },
        microstructure: { grainFreq: 1.12, grainAmp: 0.50 },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.56 },
      },
      header: {
        surfaceFinish: { roughness: 0.36 },
        microstructure: { grainFreq: 1.12 },
        geometry: { filletRadiusDp: 19.5, chamferSharpness: 0.56 },
      },
      dock: {
        surfaceFinish: { roughness: 0.74 },
        microstructure: { grainFreq: 1.12, polymerRibRelief: 0.64, leatherRelief: 0.42 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.0, dampingDelta: 0.02, acousticPitchMul: 1.02 },
    },
  },
  {
    match: (n) => has(n, 'om system', 'om-d'),
    customization: {
      profileId: 'om_system_magnesium',
      subtitle: 'Weather-sealed dark-slate magnesium, heritage fine-pebble wrap & crisp retro bevels',
      opticsBadge: 'Sealed Slate · Heritage Wrap',
      palette: {
        headerHex: '#2B3034',
        dockHex: '#191C1F',
        paperHex: '#EBEDEE',
        accentHex: '#24424E',
        highlightHex: '#82571A',
      },
      deck: {
        surfaceFinish: { roughness: 0.29 },
        microstructure: { grainFreq: 1.16, grainAmp: 0.40 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.82 },
      },
      header: {
        surfaceFinish: { roughness: 0.29 },
        microstructure: { grainFreq: 1.16 },
        geometry: { filletRadiusDp: 16.0, chamferSharpness: 0.82 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 1.16, leatherRelief: 0.78, polymerRibRelief: 0.28 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.06, dampingDelta: -0.02, acousticPitchMul: 1.12 },
    },
  },
  {
    match: (n) => has(n, 'pentax 645'),
    customization: {
      profileId: 'pentax_645_magnesium',
      subtitle: 'Studio matte-black medium-format magnesium, broad deep rubber ribs & heavy detent',
      opticsBadge: '645 Studio Mg · Broad Ribs',
      palette: {
        headerHex: '#292B2E',
        dockHex: '#181A1C',
        paperHex: '#EBECE9',
        accentHex: '#25453C',
        highlightHex: '#854D1A',
      },
      deck: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 0.50, grainAmp: 0.56 },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.64 },
      },
      header: {
        surfaceFinish: { roughness: 0.38 },
        microstructure: { grainFreq: 0.50 },
        geometry: { filletRadiusDp: 18.5, chamferSharpness: 0.64 },
      },
      dock: {
        surfaceFinish: { roughness: 0.78 },
        microstructure: { grainFreq: 0.50, polymerRibRelief: 0.92 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 0.86, dampingDelta: -0.02, dragDelta: -0.06, pressDepthDeltaPx: 0.20, acousticPitchMul: 0.80 },
    },
  },
  {
    match: (n) => has(n, 'fujifilm'),
    customization: {
      profileId: 'fujifilm_digital_magnesium',
      subtitle: 'Matte anodized slate-black magnesium, tactile Fujifilm leatherette & dial-driven feel',
      opticsBadge: 'Slate Mg · Tactile Leatherette',
      palette: {
        headerHex: '#292D30',
        dockHex: '#181B1D',
        paperHex: '#ECEEEB',
        accentHex: '#22463E',
        highlightHex: '#8E2922',
      },
      deck: {
        surfaceFinish: { roughness: 0.28 },
        microstructure: { grainFreq: 0.94, grainAmp: 0.42 },
        geometry: { filletRadiusDp: 17.0, chamferSharpness: 0.78 },
      },
      header: {
        surfaceFinish: { roughness: 0.28 },
        microstructure: { grainFreq: 0.94, knurlAmp: 0.14 },
        geometry: { filletRadiusDp: 17.0, chamferSharpness: 0.78 },
      },
      dock: {
        surfaceFinish: { roughness: 0.64 },
        microstructure: { grainFreq: 0.94, leatherRelief: 0.86, polymerRibRelief: 0.22 },
        coating: { inlayGold: 0.0 },
      },
      tactile: { stiffnessMul: 1.06, dampingDelta: -0.02, acousticPitchMul: 1.12 },
    },
  },
];

function hashCameraName(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

/** Shifts a hex color subtly in warmth/coolness & value without hurting contrast. */
export function subtlyShiftHex(hex: string, warmth: number, valueDelta: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const nr = clampByte(r + valueDelta + warmth * 6);
  const ng = clampByte(g + valueDelta + warmth * 1.5);
  const nb = clampByte(b + valueDelta - warmth * 6);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`.toUpperCase();
}

/**
 * Resolves the individual camera material, color, texture, rib-spacing/knurl-pitch,
 * geometry, and tactile customization for any camera body.
 * Also applies a tiny deterministic micro-signature for variants sharing a rule
 * (e.g. Nikon FM2 vs FM2n, Canon EOS 30 vs EOS 30V, or custom catalog cameras)
 * so every camera body feels subtly distinct.
 */
export function resolveCameraCustomization(
  camera: Pick<Camera, 'name' | 'format' | 'digital'> | null | undefined,
): CameraCustomization | null {
  if (!camera?.name?.trim()) return null;
  const n = camera.name.trim().toLowerCase();
  const h = hashCameraName(n);
  // Deterministic micro-offsets in [-1, +1]
  const u1 = ((h & 0xff) / 127.5) - 1.0;
  const u2 = (((h >>> 8) & 0xff) / 127.5) - 1.0;
  const u3 = (((h >>> 16) & 0xff) / 127.5) - 1.0;

  const matched = CAMERA_RULES.find((r) => r.match(n, camera.digital))?.customization;
  if (matched) {
    // Preserve exact curated values while adding a subtle per-model micro-nuance
    // for sibling models sharing a rule (e.g. Leica M4 vs M6 vs MP, Nikon FM vs FM2)
    const baseFreq = matched.dock?.microstructure?.grainFreq ?? matched.deck?.microstructure?.grainFreq;
    const baseRough = matched.deck?.surfaceFinish?.roughness;
    const microFreq = baseFreq !== undefined ? Math.max(0.42, Math.min(1.52, baseFreq * (1 + u1 * 0.06))) : undefined;
    const microRough = baseRough !== undefined ? Math.max(0.14, Math.min(0.50, baseRough + u2 * 0.015)) : undefined;

    return {
      ...matched,
      palette: matched.palette
        ? {
            ...matched.palette,
            headerHex: matched.palette.headerHex
              ? subtlyShiftHex(matched.palette.headerHex, u1 * 0.45, u2 * 2.5)
              : undefined,
            paperHex: matched.palette.paperHex
              ? subtlyShiftHex(matched.palette.paperHex, u1 * 0.35, u3 * 1.5)
              : undefined,
          }
        : undefined,
      deck: {
        ...matched.deck,
        surfaceFinish: {
          ...matched.deck?.surfaceFinish,
          ...(microRough !== undefined ? { roughness: microRough } : {}),
        },
        microstructure: {
          ...matched.deck?.microstructure,
          ...(microFreq !== undefined ? { grainFreq: microFreq } : {}),
        },
      },
      dock: {
        ...matched.dock,
        microstructure: {
          ...matched.dock?.microstructure,
          ...(microFreq !== undefined ? { grainFreq: microFreq } : {}),
        },
      },
      tactile: matched.tactile
        ? {
            ...matched.tactile,
            acousticPitchMul: (matched.tactile.acousticPitchMul ?? 1.0) * (1 + u3 * 0.03),
          }
        : undefined,
    };
  }

  // Deterministic individualization for any other catalog or custom camera
  return {
    profileId: `custom_${(h % 9973).toString(36)}`,
    deck: {
      surfaceFinish: { roughness: Math.max(0.18, Math.min(0.42, 0.26 + u1 * 0.05)) },
      microstructure: { grainFreq: Math.max(0.55, Math.min(1.30, 0.90 + u2 * 0.22)) },
      geometry: { filletRadiusDp: Math.max(13.5, Math.min(23.5, 18.0 + u3 * 2.6)) },
    },
    header: {
      surfaceFinish: { roughness: Math.max(0.18, Math.min(0.42, 0.26 + u1 * 0.05)) },
      microstructure: { grainFreq: Math.max(0.55, Math.min(1.30, 0.90 + u2 * 0.22)) },
      geometry: { filletRadiusDp: Math.max(13.5, Math.min(23.5, 18.0 + u3 * 2.6)) },
    },
    dock: {
      microstructure: { grainFreq: Math.max(0.55, Math.min(1.30, 0.90 + u2 * 0.22)) },
    },
    tactile: {
      stiffnessMul: 1 + u1 * 0.06,
      dampingDelta: u2 * 0.025,
      acousticPitchMul: 1 + u3 * 0.06,
    },
  };
}
