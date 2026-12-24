import {
  Camera,
  DockSubstrateKind,
  HardwareUiProfile,
  HeaderSubstrateKind,
  StudioLightKind,
  ThemeSpec,
} from '../types/rollbook';
import { resolveCameraCustomization } from './cameraCustomizations';

export const LIGHTWEIGHT_THEME_ID = 'field_draft';

export type BackgroundMaterialKind =
  | 'cotton_rag'
  | 'studio_drafting'
  | 'cast_mineral'
  | 'darkroom_fiber'
  | 'bench_parchment'
  | 'portra_print'
  | 'light_table'
  | 'tungsten_sheet';

/**
 * Explicitly user-selectable color & texture themes shown in Theme Studio.
 * Selecting any of these automatically turns OFF equipment-based camera theming.
 * Every palette is harmonized across top plate, glass dock, canvas, elevated cards,
 * recessed wells, accents, highlights, and photographic instrument panels.
 */
export const THEME_PRESETS: ThemeSpec[] = [
  {
    id: 'vintage_silver',
    name: 'Vintage Silver',
    subtitle: 'Satin silver camera top plate, oxblood glass dock & warm silver-rag paper',
    dockHex: '#4E1420',
    headerHex: '#C8CED1',
    paperHex: '#F3F1EC',
    accentHex: '#5A1F2B',
    highlightHex: '#2C494E',
    headerSubstrate: 'chrome',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'float',
    defaultChamfer: 'glossy',
    defaultArCoating: false,
    studioLight: 'daylight',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Float · Glossy · Uncoated',
  },
  {
    id: 'heritage_oxblood',
    name: 'Heritage Oxblood',
    subtitle: 'Mineral celadon-sage lacquer, deep oxblood glass dock & warm parchment',
    dockHex: '#4E131F',
    headerHex: '#7AA093',
    paperHex: '#F5F3EB',
    accentHex: '#255751',
    highlightHex: '#6A1F2E',
    headerSubstrate: 'enamel',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'float',
    defaultChamfer: 'glossy',
    defaultArCoating: false,
    studioLight: 'daylight',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Float · Glossy · Uncoated',
  },
  {
    id: 'material_honesty',
    name: 'Material Honesty',
    subtitle: 'Raw satin chrome top plate, pebbled vulcanite chassis & unbleached cotton rag',
    dockHex: '#1E2022',
    headerHex: '#C7CBCF',
    paperHex: '#EFECE4',
    accentHex: '#31363A',
    highlightHex: '#7A3C26',
    headerSubstrate: 'chrome',
    dockSubstrate: 'vulcanite',
    defaultGlass: 'crown',
    defaultChamfer: 'satin',
    defaultArCoating: true,
    studioLight: 'northlight',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Crown · Satin · MgF₂',
  },
  {
    id: 'petrol_stone',
    name: 'Petrol & Stone',
    subtitle: 'Deep maritime petrol glass dock, cool slate-stone enamel & mist mineral sheet',
    dockHex: '#143A40',
    headerHex: '#435C60',
    paperHex: '#EDF1F1',
    accentHex: '#195259',
    highlightHex: '#6B2638',
    headerSubstrate: 'enamel',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'float',
    defaultChamfer: 'glossy',
    defaultArCoating: false,
    studioLight: 'daylight',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Float · Glossy · Uncoated',
  },
  {
    id: 'racing_green_brass',
    name: 'Racing Green & Brass',
    subtitle: 'British racing green glass dock, aged camera brass header & botanical vellum',
    dockHex: '#143A28',
    headerHex: '#C5A369',
    paperHex: '#F2F0E6',
    accentHex: '#1B5137',
    highlightHex: '#7B4A1B',
    headerSubstrate: 'brass',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'crown',
    defaultChamfer: 'glossy',
    defaultArCoating: false,
    studioLight: 'golden',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Crown · Glossy · Uncoated',
  },
  {
    id: 'darkroom_graphite',
    name: 'Darkroom Graphite',
    subtitle: 'Anodized slate-graphite dock, neutral fiber-base canvas & safelight ruby',
    dockHex: '#20252A',
    headerHex: '#4A5259',
    paperHex: '#EAECEE',
    accentHex: '#2C3A45',
    highlightHex: '#842231',
    headerSubstrate: 'anodized',
    dockSubstrate: 'anodized',
    defaultGlass: 'sapphire',
    defaultChamfer: 'satin',
    defaultArCoating: true,
    studioLight: 'cool_studio',
    hardwareProfile: 'titanium_precision',
    opticsBadge: 'Sapphire · Satin · MgF₂',
  },
  {
    id: 'royal_amethyst',
    name: 'Royal Amethyst',
    subtitle: 'Imperial plum glass dock, deep amethyst-taupe enamel & soft alabaster',
    dockHex: '#3D1836',
    headerHex: '#59495C',
    paperHex: '#F4EFF2',
    accentHex: '#522B56',
    highlightHex: '#7C244A',
    headerSubstrate: 'enamel',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'flint',
    defaultChamfer: 'glossy',
    defaultArCoating: false,
    studioLight: 'golden',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Flint · Glossy · Uncoated',
  },
  {
    id: 'film_portra_400',
    name: 'Kodak Portra 400',
    subtitle: 'Warm amber-ochre canister enamel, chestnut shadow dock & sunlit C-41 print paper',
    dockHex: '#532E1C',
    headerHex: '#D6BD90',
    paperHex: '#F7F0E3',
    accentHex: '#7B4519',
    highlightHex: '#24564A',
    headerSubstrate: 'enamel',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'crown',
    defaultChamfer: 'satin',
    defaultArCoating: false,
    studioLight: 'golden',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Film Stock · Portra · Crown',
  },
  {
    id: 'film_ilford_hp5',
    name: 'Ilford HP5 Plus',
    subtitle: 'Silver-gelatin satin chrome, deep baryta black dock & cassette crimson',
    dockHex: '#1A1D20',
    headerHex: '#C5C9CC',
    paperHex: '#ECECE8',
    accentHex: '#25292D',
    highlightHex: '#8E1E26',
    headerSubstrate: 'chrome',
    dockSubstrate: 'anodized',
    defaultGlass: 'crown',
    defaultChamfer: 'satin',
    defaultArCoating: true,
    studioLight: 'northlight',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Film Stock · B&W · MgF₂',
  },
  {
    id: 'film_velvia_50',
    name: 'Fujifilm Velvia 50',
    subtitle: 'Emerald canister lacquer, E-6 slide-mount plum dock & crisp light-table surface',
    dockHex: '#2A173B',
    headerHex: '#335E42',
    paperHex: '#EDF3EF',
    accentHex: '#195B3A',
    highlightHex: '#7E1F52',
    headerSubstrate: 'enamel',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'flint',
    defaultChamfer: 'glossy',
    defaultArCoating: false,
    studioLight: 'daylight',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Film Stock · E-6 Slide · Flint',
  },
  {
    id: 'film_cinestill_800t',
    name: 'CineStill 800T',
    subtitle: 'Tungsten steel-cyan top plate, midnight street dock & red halation highlights',
    dockHex: '#13222D',
    headerHex: '#3C5866',
    paperHex: '#EBF0F3',
    accentHex: '#194C5F',
    highlightHex: '#99251F',
    headerSubstrate: 'anodized',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'flint',
    defaultChamfer: 'glossy',
    defaultArCoating: true,
    studioLight: 'cool_studio',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Film Stock · Tungsten · MgF₂',
  },
  {
    id: LIGHTWEIGHT_THEME_ID,
    name: 'Field Draft',
    subtitle: 'Lightweight flat drafting vellum — disables heavy GPU shaders & motion sensors',
    dockHex: '#22262A',
    headerHex: '#D5D8DC',
    paperHex: '#F2F2EE',
    accentHex: '#255459',
    highlightHex: '#7D3428',
    headerSubstrate: 'enamel',
    dockSubstrate: 'metallic_paint',
    defaultGlass: 'float',
    defaultChamfer: 'glossy',
    defaultArCoating: false,
    studioLight: 'daylight',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Flat · Zero-Shader',
  },
];

/**
 * Automatic camera-linked hyper-realistic material editions.
 * Kept strictly out of the manual theme picker and activated automatically
 * according to the currently active/loaded camera body.
 */
export const CAMERA_MATERIAL_EDITIONS: Record<string, ThemeSpec> = {
  auto_eos_50e_usm: {
    id: 'auto_eos_50e_usm',
    name: 'Satin Champagne Al & USM Grip',
    subtitle: 'Satin-finished champagne-silver anodised aluminium, USM gold ring & ribbed elastomer grip',
    dockHex: '#1C1E21',
    headerHex: '#C8C3B8',
    paperHex: '#EFECE5',
    accentHex: '#2B3E54',
    highlightHex: '#7D5714',
    headerSubstrate: 'brushed_champagne',
    dockSubstrate: 'usm_ribbed_grip',
    defaultGlass: 'crown',
    defaultChamfer: 'satin',
    defaultArCoating: true,
    studioLight: 'cool_studio',
    hardwareProfile: 'eos_electronic',
    opticsBadge: 'Satin Champagne Al · USM · MgF₂',
  },
  auto_retina_reflex_iii: {
    id: 'auto_retina_reflex_iii',
    name: 'Selenium Meter & Stuttgart Vulcanite',
    subtitle: 'Dim honeycomb selenium photocell, match-needle gauge & pebbled vulcanite',
    dockHex: '#1C1E20',
    headerHex: '#22262A',
    paperHex: '#EEEAE0',
    accentHex: '#2F3E4A',
    highlightHex: '#873D1D',
    headerSubstrate: 'selenium_cell',
    dockSubstrate: 'vulcanite',
    defaultGlass: 'flint',
    defaultChamfer: 'glossy',
    defaultArCoating: true,
    studioLight: 'meter_dim',
    hardwareProfile: 'retina_meter',
    opticsBadge: 'Selenium Cell · Flint · MgF₂',
  },
  auto_mercury_cx_ii: {
    id: 'auto_mercury_cx_ii',
    name: 'Oxidised Cast Aluminium & Rotary Shutter',
    subtitle: 'Weathered Al₂O₃ tumbled-cast patina, silky oxide bloom & rotary shutter dial',
    dockHex: '#25292C',
    headerHex: '#B9B7AF',
    paperHex: '#ECEAE4',
    accentHex: '#32454B',
    highlightHex: '#7A3924',
    headerSubstrate: 'oxidized_aluminium',
    dockSubstrate: 'oxidized_alloy',
    defaultGlass: 'float',
    defaultChamfer: 'matte',
    defaultArCoating: true,
    studioLight: 'overcast',
    hardwareProfile: 'mercury_rotary',
    opticsBadge: 'Oxidised Al · Matte · MgF₂',
  },
  auto_knurled_brass: {
    id: 'auto_knurled_brass',
    name: 'Precision Satin Silver & Knurled Dial',
    subtitle: 'High-precision electroplated satin silver chrome, lathe-turned shutter dial & vulcanite',
    dockHex: '#181A1C',
    headerHex: '#D4D7DA',
    paperHex: '#EFEFEF',
    accentHex: '#2A3E4E',
    highlightHex: '#8E2822',
    headerSubstrate: 'knurled_dial',
    dockSubstrate: 'vulcanite',
    defaultGlass: 'crown',
    defaultChamfer: 'glossy',
    defaultArCoating: true,
    studioLight: 'northlight',
    hardwareProfile: 'knurled_knobs',
    opticsBadge: 'Satin Silver · Knurled · Crown',
  },
  auto_brassed_lacquer: {
    id: 'auto_brassed_lacquer',
    name: 'Jet Black Lacquer & Pebble Leatherette',
    subtitle: 'Hand-rubbed black enamel over solid brass, crisp satin sheen & fine pebble leatherette',
    dockHex: '#18191B',
    headerHex: '#1C1D1F',
    paperHex: '#EFEFED',
    accentHex: '#333C46',
    highlightHex: '#922620',
    headerSubstrate: 'brassed_lacquer',
    dockSubstrate: 'vulcanite',
    defaultGlass: 'flint',
    defaultChamfer: 'glossy',
    defaultArCoating: true,
    studioLight: 'daylight',
    hardwareProfile: 'brassed_rangefinder',
    opticsBadge: 'Black Enamel · Pebble · Flint',
  },
  auto_titanium_precision: {
    id: 'auto_titanium_precision',
    name: 'Grade-5 Titanium & Sapphire',
    subtitle: 'Bead-blasted Ti-6Al-4V chassis, micro-blasted anodized slate & sapphire glass',
    dockHex: '#1F252B',
    headerHex: '#BCB8B0',
    paperHex: '#ECEEF0',
    accentHex: '#294052',
    highlightHex: '#7A3628',
    headerSubstrate: 'titanium',
    dockSubstrate: 'anodized',
    defaultGlass: 'sapphire',
    defaultChamfer: 'satin',
    defaultArCoating: true,
    studioLight: 'cool_studio',
    hardwareProfile: 'titanium_precision',
    opticsBadge: 'Ti-6Al-4V · Sapphire · MgF₂',
  },
  auto_satin_chrome_slr: {
    id: 'auto_satin_chrome_slr',
    name: 'Heavy Satin Chromium & Vulcanite',
    subtitle: 'Electroplated satin Chromium top plate, Stuttgart pebbled vulcanite & milled keys',
    dockHex: '#1D1F21',
    headerHex: '#CCD0D3',
    paperHex: '#EFECE6',
    accentHex: '#343C43',
    highlightHex: '#823523',
    headerSubstrate: 'chrome',
    dockSubstrate: 'vulcanite',
    defaultGlass: 'crown',
    defaultChamfer: 'satin',
    defaultArCoating: true,
    studioLight: 'northlight',
    hardwareProfile: 'classic_chrome',
    opticsBadge: 'Satin Chrome · Vulcanite · MgF₂',
  },
  auto_magnesium_electronic: {
    id: 'auto_magnesium_electronic',
    name: 'Anodized Magnesium & Elastomer Grip',
    subtitle: 'Micro-blasted dark magnesium alloy, ribbed rubber grip & monochrome LCD',
    dockHex: '#1A1C1F',
    headerHex: '#2C3136',
    paperHex: '#EAECEF',
    accentHex: '#263F56',
    highlightHex: '#872E24',
    headerSubstrate: 'anodized',
    dockSubstrate: 'usm_ribbed_grip',
    defaultGlass: 'sapphire',
    defaultChamfer: 'satin',
    defaultArCoating: true,
    studioLight: 'cool_studio',
    hardwareProfile: 'eos_electronic',
    opticsBadge: 'Magnesium · Elastomer · MgF₂',
  },
};

/**
 * Maps any camera body in the 223-camera Rollbook catalog (or custom user camera)
 * to its historically & metallurgically authentic automatic material edition.
 */
export function resolveCameraMaterialTheme(
  camera: Pick<Camera, 'name' | 'format' | 'digital'> | null | undefined,
): ThemeSpec {
  const base = resolveBaseCameraEdition(camera);
  const custom = resolveCameraCustomization(camera);
  const covering = resolveCameraCovering(base, camera?.name);
  // Top panel is ALWAYS modelled after the actual camera's authentic rubber or leatherette wrap.
  const resolvedHeaderHex = base.id.startsWith('auto_')
    ? covering.coveringHex
    : (custom?.palette?.headerHex ?? base.headerHex);
  if (!custom) {
    return {
      ...base,
      headerHex: resolvedHeaderHex,
    };
  }
  return {
    ...base,
    subtitle: custom.subtitle ?? base.subtitle,
    opticsBadge: custom.opticsBadge ?? base.opticsBadge,
    dockHex: custom.palette?.dockHex ?? base.dockHex,
    headerHex: resolvedHeaderHex,
    paperHex: custom.palette?.paperHex ?? base.paperHex,
    accentHex: custom.palette?.accentHex ?? base.accentHex,
    highlightHex: custom.palette?.highlightHex ?? base.highlightHex,
    studioLight: custom.palette?.studioLight ?? base.studioLight,
  };
}

function resolveBaseCameraEdition(
  camera: Pick<Camera, 'name' | 'format' | 'digital'> | null | undefined,
): ThemeSpec {
  if (!camera) return CAMERA_MATERIAL_EDITIONS.auto_satin_chrome_slr;
  const n = camera.name.toLowerCase();

  // 1. Canon EOS 50E / silver-champagne anodized electronic bodies
  if (
    n.includes('eos 50e') ||
    n.includes('elan ii') ||
    n.includes('eos 30') ||
    n.includes('eos 300') ||
    n.includes('eos 500') ||
    n.includes('nikon f65') ||
    n.includes('nikon f75') ||
    n.includes('nikon f80') ||
    n.includes('dynax 5') ||
    n.includes('dynax 7') ||
    n.includes('klasse') ||
    n.includes('pentax 17')
  ) {
    return CAMERA_MATERIAL_EDITIONS.auto_eos_50e_usm;
  }

  // 2. Kodak Retina Reflex III / selenium-cell coupled classic German & Japanese bodies
  if (
    n.includes('retina') ||
    n.includes('trip 35') ||
    n.includes('pen ee') ||
    n.includes('pen d') ||
    n.includes('demi ee') ||
    n.includes('vitessa') ||
    n.includes('contaflex')
  ) {
    return CAMERA_MATERIAL_EDITIONS.auto_retina_reflex_iii;
  }

  // 3. Univex Mercury II CX / raw sand-cast & Soviet vintage alloy bodies
  if (
    n.includes('mercury') ||
    n.includes('zorki') ||
    n.includes('fed 2') ||
    n.includes('zenit') ||
    n.includes('bessa ii') ||
    n.includes('argus')
  ) {
    return CAMERA_MATERIAL_EDITIONS.auto_mercury_cx_ii;
  }

  // 4. Titanium precision bodies (Contax G/T/645, OM-4, Hexar, Nikonos, Hasselblad X, Fujifilm X-Pro/X100, Leica Q/SL)
  if (
    n.includes('contax') ||
    n.includes('om-4') ||
    n.includes('mju') ||
    n.includes('hexar') ||
    n.includes('nikonos') ||
    n.includes('titanium') ||
    n.includes('35ti') ||
    n.includes('28ti') ||
    n.includes('tc-1') ||
    n.includes('x1d') ||
    n.includes('x2d') ||
    n.includes('x-pro') ||
    n.includes('x100') ||
    n.includes('gfx 50r') ||
    n.includes('leica q') ||
    n.includes('leica sl')
  ) {
    return CAMERA_MATERIAL_EDITIONS.auto_titanium_precision;
  }

  // 5. High-precision electroplated anodized silver-chrome mechanical icons (never brass)
  if (
    n.includes('rolleiflex') ||
    n.includes('rolleicord') ||
    n.includes('rollei 35') ||
    n.includes('mamiya c330') ||
    n.includes('hasselblad 500') ||
    n.includes('leica m2') ||
    n.includes('leica m3') ||
    n.includes('pen f') ||
    n.includes('auto s2') ||
    n.includes('spotmatic') ||
    n === 'nikon f' ||
    n.includes('nikon f2')
  ) {
    return CAMERA_MATERIAL_EDITIONS.auto_satin_chrome_slr;
  }

  // 6. Brassed black rangefinder lacquer & dark medium-format / Bakelite classics
  if (
    n.includes('leica m4') ||
    n.includes('leica m6') ||
    n.includes('leica m7') ||
    n.includes('leica mp') ||
    n.includes('leica m-a') ||
    n.includes('nikon f3') ||
    n.includes('fm3a') ||
    n.includes('nikon fa') ||
    n.includes('nikon fe2') ||
    n.includes('nikon em') ||
    n.includes('canon f-1') ||
    n.includes('canon a-1') ||
    n.includes('mamiya 645') ||
    n.includes('mamiya rb') ||
    n.includes('mamiya rz') ||
    n.includes('mamiya 6') ||
    n.includes('mamiya 7') ||
    n.includes('pentax 67') ||
    n.includes('pentax p30') ||
    n.includes('super a') ||
    n.includes('hasselblad 503') ||
    n.includes('bronica') ||
    n.includes('mat-124') ||
    n.includes('fx-3') ||
    n.includes('x-700') ||
    n.includes('x-500') ||
    n.includes('olympus xa') ||
    n.includes('gw690') ||
    n.includes('500g') ||
    n.includes('bessa r') ||
    n.includes('ektar h35')
  ) {
    return CAMERA_MATERIAL_EDITIONS.auto_brassed_lacquer;
  }

  // 7. Heavy electroplated satin Chromium & Stuttgart vulcanite SLRs / rangefinders
  if (
    n.includes('fm2') ||
    n.includes('nikon fm') ||
    n.includes('nikon fe') ||
    n.includes('z fc') ||
    n.includes('ae-1') ||
    n.includes('ftb') ||
    n.includes('k1000') ||
    n.includes('me super') ||
    n.includes('pentax mx') ||
    n.includes('srt 101') ||
    n.includes('xd-7') ||
    n.includes('om-1') ||
    n.includes('om-2') ||
    n.includes('om-10') ||
    n.includes('35 rc') ||
    n.includes('electro 35')
  ) {
    return CAMERA_MATERIAL_EDITIONS.auto_satin_chrome_slr;
  }

  // 8. Modern electronic pro film & digital magnesium bodies
  if (
    camera.digital ||
    n.includes('eos') ||
    n.includes('nikon f4') ||
    n.includes('nikon f5') ||
    n.includes('nikon f6') ||
    n.includes('nikon f90') ||
    n.includes('nikon f100') ||
    n.includes('nikon d') ||
    n.includes('nikon z') ||
    n.includes('sony') ||
    n.includes('lumix') ||
    n.includes('om system') ||
    n.includes('om-d') ||
    n.includes('pentax 645') ||
    n.includes('powershot') ||
    n.includes('sure shot') ||
    n.includes('fujifilm')
  ) {
    return CAMERA_MATERIAL_EDITIONS.auto_magnesium_electronic;
  }

  return CAMERA_MATERIAL_EDITIONS.auto_satin_chrome_slr;
}

export interface ResolvedThemeOptics {
  headerSubstrate: HeaderSubstrateKind;
  dockSubstrate: DockSubstrateKind;
  studioLight: StudioLightKind;
  hardwareProfile: HardwareUiProfile;
  bgMaterial: BackgroundMaterialKind;
  headerSubstrateMode: number; // 0=enamel, 1=chrome, 2=brass, 3=titanium, 4=brassed_lacquer, 5=anodized, 6=selenium_cell, 7=knurled_dial, 8=oxidized_aluminium, 9=brushed_champagne
  dockSubstrateMode: number; // 0=metallic_paint, 1=vulcanite, 2=anodized, 3=piano_lacquer, 4=bakelite, 5=knurled_metal, 6=oxidized_alloy, 7=usm_ribbed_grip
  deckMetalMode: number; // 0=chromium, 1=champagne_al, 2=oxidized_cast_al, 3=turned_brass_nickel, 4=titanium
  carouselSurface: 'continuous' | 'segmented';
  defaultGlass: 'crown' | 'float' | 'flint' | 'sapphire';
  defaultChamfer: 'glossy' | 'satin' | 'matte';
  defaultArCoating: boolean;
  defaultTopFaceReflection: boolean;
  defaultArchivalPaper: boolean;
  lightColor: [number, number, number];
  lightDir: [number, number, number];
  envContrast: number;
  bgWashA: string;
  bgWashB: string;
  bgVignette: string;
}

export function resolveThemeOptics(spec: ThemeSpec): ResolvedThemeOptics {
  const headerSubstrate: HeaderSubstrateKind =
    spec.headerSubstrate ??
    (spec.id === 'vintage_silver' || spec.id === 'material_honesty' ? 'chrome' : 'enamel');
  const dockSubstrate: DockSubstrateKind =
    spec.dockSubstrate ?? (spec.id === 'material_honesty' ? 'vulcanite' : 'metallic_paint');
  const studioLight: StudioLightKind = spec.studioLight ?? 'daylight';
  const hardwareProfile: HardwareUiProfile = spec.hardwareProfile ?? 'classic_chrome';

  const headerModeMap: Record<HeaderSubstrateKind, number> = {
    enamel: 0,
    chrome: 1,
    brass: 2,
    titanium: 3,
    brassed_lacquer: 4,
    anodized: 5,
    selenium_cell: 6,
    knurled_dial: 7,
    oxidized_aluminium: 8,
    brushed_champagne: 9,
  };
  const dockModeMap: Record<DockSubstrateKind, number> = {
    metallic_paint: 0,
    vulcanite: 1,
    anodized: 2,
    piano_lacquer: 3,
    bakelite: 4,
    knurled_metal: 5,
    oxidized_alloy: 6,
    usm_ribbed_grip: 7,
  };
  const deckMetalMode =
    headerSubstrate === 'brushed_champagne'
      ? 1
      : headerSubstrate === 'oxidized_aluminium'
        ? 2
        : headerSubstrate === 'knurled_dial' || headerSubstrate === 'brassed_lacquer' || headerSubstrate === 'brass'
          ? 3
          : headerSubstrate === 'titanium' || headerSubstrate === 'anodized'
            ? 4
            : 0;

  // Discrete mechanical instruments (knurled barrels/dials, recessed selenium meter cells)
  // belong on segmented per-card modules; broad sheet/cast/blasted/lacquered chassis
  // plates share one continuous underlying material sheet in depth parallax across distinct cards.
  const carouselSurface: 'continuous' | 'segmented' =
    headerSubstrate === 'knurled_dial' ||
    dockSubstrate === 'knurled_metal' ||
    headerSubstrate === 'selenium_cell'
      ? 'segmented'
      : 'continuous';

  // Theme-appropriate background material family
  let bgMaterial: BackgroundMaterialKind = 'cotton_rag';
  if (spec.id === 'film_portra_400') {
    bgMaterial = 'portra_print';
  } else if (spec.id === 'film_velvia_50') {
    bgMaterial = 'light_table';
  } else if (spec.id === 'film_cinestill_800t') {
    bgMaterial = 'tungsten_sheet';
  } else if (spec.id === 'film_ilford_hp5' || spec.id === 'darkroom_graphite') {
    bgMaterial = 'darkroom_fiber';
  } else if (headerSubstrate === 'oxidized_aluminium' || spec.id === 'petrol_stone') {
    bgMaterial = 'cast_mineral';
  } else if (
    headerSubstrate === 'brushed_champagne' ||
    headerSubstrate === 'titanium' ||
    headerSubstrate === 'anodized' ||
    spec.id === LIGHTWEIGHT_THEME_ID
  ) {
    bgMaterial = 'studio_drafting';
  } else if (
    headerSubstrate === 'knurled_dial' ||
    headerSubstrate === 'brassed_lacquer' ||
    headerSubstrate === 'selenium_cell' ||
    headerSubstrate === 'brass' ||
    spec.id === 'heritage_oxblood'
  ) {
    bgMaterial = 'bench_parchment';
  }

  // Subtle theme-appropriate daylight & material edge washes (low-opacity so text stays >11:1)
  const washMap: Record<BackgroundMaterialKind, [string, string, string]> = {
    cotton_rag: ['rgba(255, 252, 245, 0.56)', 'rgba(130, 118, 102, 0.065)', 'rgba(42, 36, 30, 0.055)'],
    studio_drafting: ['rgba(252, 253, 255, 0.62)', 'rgba(104, 118, 134, 0.065)', 'rgba(24, 34, 46, 0.05)'],
    cast_mineral: ['rgba(248, 247, 242, 0.48)', 'rgba(118, 116, 108, 0.085)', 'rgba(38, 42, 42, 0.065)'],
    darkroom_fiber: ['rgba(255, 255, 255, 0.52)', 'rgba(72, 80, 88, 0.085)', 'rgba(20, 24, 28, 0.07)'],
    bench_parchment: ['rgba(255, 250, 236, 0.58)', 'rgba(146, 118, 76, 0.085)', 'rgba(56, 40, 22, 0.065)'],
    portra_print: ['rgba(255, 248, 232, 0.66)', 'rgba(196, 146, 84, 0.10)', 'rgba(94, 56, 26, 0.065)'],
    light_table: ['rgba(248, 255, 251, 0.72)', 'rgba(62, 128, 92, 0.075)', 'rgba(34, 24, 56, 0.05)'],
    tungsten_sheet: ['rgba(242, 250, 255, 0.64)', 'rgba(54, 106, 132, 0.095)', 'rgba(16, 34, 48, 0.07)'],
  };
  const [bgWashA, bgWashB, bgVignette] = washMap[bgMaterial];

  // Automatic material models for top-face reflections & archival paper
  const defaultTopFaceReflection =
    headerSubstrate !== 'oxidized_aluminium' && headerSubstrate !== 'selenium_cell';
  const defaultArchivalPaper = spec.id !== LIGHTWEIGHT_THEME_ID;

  let lightColor: [number, number, number] = [1.10, 1.03, 0.92];
  let lightDir: [number, number, number] = [-0.88, -0.34, 0.33];
  let envContrast = 1.0;

  switch (studioLight) {
    case 'northlight':
      lightColor = [0.96, 1.01, 1.08];
      lightDir = [-0.74, -0.50, 0.45];
      envContrast = 0.92;
      break;
    case 'meter_dim':
      lightColor = [0.76, 0.80, 0.86];
      lightDir = [-0.62, -0.56, 0.55];
      envContrast = 0.62;
      break;
    case 'bench_lamp':
      lightColor = [1.18, 1.01, 0.78];
      lightDir = [-0.78, -0.46, 0.42];
      envContrast = 1.08;
      break;
    case 'overcast':
      lightColor = [0.94, 0.96, 0.98];
      lightDir = [-0.52, -0.62, 0.59];
      envContrast = 0.78;
      break;
    case 'golden':
      lightColor = [1.22, 0.96, 0.68];
      lightDir = [-0.90, -0.30, 0.31];
      envContrast = 1.12;
      break;
    case 'cool_studio':
      lightColor = [0.95, 1.02, 1.12];
      lightDir = [-0.70, -0.48, 0.53];
      envContrast = 1.04;
      break;
    case 'daylight':
    default:
      lightColor = [1.10, 1.03, 0.92];
      lightDir = [-0.88, -0.34, 0.33];
      envContrast = 1.0;
      break;
  }

  return {
    headerSubstrate,
    dockSubstrate,
    studioLight,
    hardwareProfile,
    bgMaterial,
    headerSubstrateMode: headerModeMap[headerSubstrate],
    dockSubstrateMode: dockModeMap[dockSubstrate],
    deckMetalMode,
    carouselSurface,
    defaultGlass: spec.defaultGlass ?? 'float',
    defaultChamfer: spec.defaultChamfer ?? 'glossy',
    defaultArCoating: spec.defaultArCoating ?? false,
    defaultTopFaceReflection,
    defaultArchivalPaper,
    lightColor,
    lightDir,
    envContrast,
    bgWashA,
    bgWashB,
    bgVignette,
  };
}

export function isLightweightTheme(id: string): boolean {
  return id === LIGHTWEIGHT_THEME_ID;
}

export function detectSlowDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const cores = navigator.hardwareConcurrency ?? 8;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return cores <= 4 || mem <= 2;
}

export const DEFAULT_THEME: ThemeSpec = THEME_PRESETS[0];

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [128, 128, 128];
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const a = relativeLuminance(hexA);
  const b = relativeLuminance(hexB);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

export function deriveReadableInk(paperHex: string): string {
  return relativeLuminance(paperHex) > 0.35 ? '#1B1F1E' : '#F4F3EE';
}

export function deriveHeaderInk(headerHex: string): string {
  const darkInk = mixHex('#111716', headerHex, 0.10);
  const lightInk = '#F7F5EE';
  return contrastRatio(headerHex, darkInk) >= contrastRatio(headerHex, lightInk)
    ? darkInk
    : lightInk;
}

export function mixHex(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export interface DerivedThemeTokens {
  ink: string;
  inkMuted: string;
  headerInk: string;
  dockInactive: string;
  dockActive: string;
}

export function deriveThemeTokens(spec: ThemeSpec): DerivedThemeTokens {
  const ink = deriveReadableInk(spec.paperHex);
  const headerInk = deriveHeaderInk(spec.headerHex);
  const inkMuted = mixHex(ink, spec.paperHex, 0.36);
  const darkDock = relativeLuminance(spec.dockHex) < 0.34;
  const dockInactive = darkDock ? '#FFF6EA' : '#1E2422';
  const tintedActive = mixHex(spec.accentHex, '#141817', 0.42);
  const dockActive = contrastRatio(tintedActive, '#E4E7EB') >= 5.5 ? tintedActive : '#181C1B';
  return {
    ink,
    inkMuted,
    headerInk,
    dockInactive,
    dockActive,
  };
}

export interface CameraCoveringSpec {
  isRubber: boolean;
  coveringHex: string;
  pebbleScale: number;
  hideStretch: number;
  ribAmount: number;
  gloss: number;
}

export interface PanelMetalSpec {
  kind: 'satin_silver' | 'champagne_al' | 'cast_al' | 'titanium' | 'black_enamel' | 'matte_magnesium' | 'painted_enamel';
  topHex: string;
  midHex: string;
  botHex: string;
  inkHex: string;
  inkMutedHex: string;
  borderRgba: string;
  specRgba: string;
  activeTopHex: string;
  activeBotHex: string;
  activeInkHex: string;
}

export type DockSignatureFeature =
  | 'metallic_paint'
  | 'leatherette'
  | 'machined_sheen'
  | 'cloth_fabric'
  | 'selenium_cell'
  | 'weathered_metal'
  | 'elastomer_rubber';

export interface LensCoatingSpec {
  primaryRgb: [number, number, number];
  grazingRgb: [number, number, number];
  strength: number;
  label: string;
}

/**
 * Resolves the authentic camera body covering (rubber or leatherette) for the top panel.
 */
export function resolveCameraCovering(
  spec: ThemeSpec,
  cameraName?: string | null,
): CameraCoveringSpec {
  const n = (cameraName ?? '').toLowerCase();

  // Manual preset themes: cohesive dyed leatherette matching the theme's signature color
  if (!spec.id.startsWith('auto_')) {
    const deepTint = mixHex(spec.dockHex, '#181A1C', 0.42);
    const isDarkGraphite = spec.id === 'darkroom_graphite' || spec.id === 'film_ilford_hp5';
    return {
      isRubber: isDarkGraphite,
      coveringHex: isDarkGraphite ? '#1E2226' : deepTint,
      pebbleScale: isDarkGraphite ? 1.38 : 0.94,
      hideStretch: isDarkGraphite ? 0.0 : 0.16,
      ribAmount: isDarkGraphite ? 0.18 : 0.0,
      gloss: isDarkGraphite ? 0.24 : 0.40,
    };
  }

  // Modern electronic & magnesium bodies -> real matte moulded EPDM grip rubber
  if (
    spec.id === 'auto_magnesium_electronic' ||
    n.includes('eos') ||
    n.includes('elan ii') ||
    n.includes('nikon f4') ||
    n.includes('nikon f5') ||
    n.includes('nikon f6') ||
    n.includes('nikon f65') ||
    n.includes('nikon f75') ||
    n.includes('nikon f80') ||
    n.includes('nikon f90') ||
    n.includes('nikon f100') ||
    n.includes('nikon d') ||
    n.includes('nikon z') ||
    n.includes('dynax') ||
    n.includes('nikonos') ||
    n.includes('sony') ||
    n.includes('lumix') ||
    n.includes('om-d') ||
    n.includes('om system') ||
    n.includes('leica q') ||
    n.includes('leica sl') ||
    n.includes('powershot')
  ) {
    const hasRibs =
      n.includes('eos 50e') ||
      n.includes('elan ii') ||
      n.includes('eos 30') ||
      n.includes('dynax') ||
      n.includes('nikonos');
    return {
      isRubber: true,
      coveringHex: n.includes('nikonos') ? '#181C20' : '#1E2024',
      pebbleScale: 1.48,
      hideStretch: 0.0,
      ribAmount: hasRibs ? 0.62 : 0.16,
      gloss: 0.22,
    };
  }

  // Hard Wetzlar / Tokyo vulcanite (Leica M2/M3/M4, Nikon F/F2, Zorki, FED)
  if (
    n.includes('leica m2') ||
    n.includes('leica m3') ||
    n.includes('leica m4') ||
    n === 'nikon f' ||
    n.includes('nikon f2') ||
    n.includes('zorki') ||
    n.includes('fed')
  ) {
    return {
      isRubber: false,
      coveringHex: '#181A1C',
      pebbleScale: 1.12,
      hideStretch: 0.08,
      ribAmount: 0.0,
      gloss: 0.58,
    };
  }

  // Kodak Retina Reflex III / Stuttgart Morocco tight uniform pebble leatherette
  if (n.includes('retina') || n.includes('vitessa') || n.includes('contaflex') || n.includes('rollei 35')) {
    return {
      isRubber: false,
      coveringHex: '#1C1D1F',
      pebbleScale: 0.96,
      hideStretch: 0.14,
      ribAmount: 0.0,
      gloss: 0.42,
    };
  }

  // Deep-valley coarse Moroccan leatherette (Hasselblad, Mamiya RB/RZ/C330, Pentax 67, Bronica, Argus)
  if (
    n.includes('hasselblad') ||
    n.includes('mamiya') ||
    n.includes('pentax 67') ||
    n.includes('bronica') ||
    n.includes('argus')
  ) {
    return {
      isRubber: false,
      coveringHex: '#1A1C1E',
      pebbleScale: 0.70,
      hideStretch: 0.16,
      ribAmount: 0.0,
      gloss: 0.36,
    };
  }

  // Supple fine calfskin / baby-elephant creased leatherette (Rolleiflex, Pentax 17, Contax, Fujifilm X, Leica M6/MP)
  if (
    n.includes('rolleiflex') ||
    n.includes('rolleicord') ||
    n.includes('pentax 17') ||
    n.includes('contax') ||
    n.includes('x100') ||
    n.includes('x-pro') ||
    n.includes('leica m6') ||
    n.includes('leica mp') ||
    n.includes('leica m-a')
  ) {
    return {
      isRubber: false,
      coveringHex: n.includes('rolleiflex') ? '#1D1B19' : '#1D1F21',
      pebbleScale: n.includes('rolleiflex') ? 1.18 : 1.02,
      hideStretch: n.includes('pentax 17') || n.includes('contax') ? 0.54 : 0.28,
      ribAmount: 0.0,
      gloss: 0.44,
    };
  }

  // Classic Japanese fine shallow pebble leatherette (AE-1, OM-1/2, K1000, Spotmatic, X-700, FM2, F3, Mercury)
  return {
    isRubber: false,
    coveringHex: '#1B1D1F',
    pebbleScale: 1.14,
    hideStretch: 0.14,
    ribAmount: 0.0,
    gloss: 0.38,
  };
}

/**
 * Resolves the authentic machined, die-cast, or painted camera paneling finish
 * used for carousels, buttons, and metering app controls on Today & Meter.
 */
export function resolvePanelMetalSpec(
  spec: ThemeSpec,
  cameraName?: string | null,
): PanelMetalSpec {
  const n = (cameraName ?? '').toLowerCase();
  const pickInk = (bg: string): [string, string] => {
    const dark = '#15191C';
    const light = '#F5F4EE';
    const useDark = contrastRatio(bg, dark) >= contrastRatio(bg, light);
    return useDark ? [dark, '#434B50'] : [light, '#C8CDD2'];
  };
  const makePanel = (
    kind: PanelMetalSpec['kind'],
    topHex: string,
    midHex: string,
    botHex: string,
    borderRgba: string,
    specRgba: string,
  ): PanelMetalSpec => {
    const [inkHex, inkMutedHex] = pickInk(midHex);
    const activeTopHex = mixHex(spec.accentHex, '#FFFFFF', 0.08);
    const activeBotHex = mixHex(spec.accentHex, '#0B0D0F', 0.20);
    const [activeInkHex] = pickInk(spec.accentHex);
    return {
      kind,
      topHex,
      midHex,
      botHex,
      inkHex,
      inkMutedHex,
      borderRgba,
      specRgba,
      activeTopHex,
      activeBotHex,
      activeInkHex,
    };
  };

  // Manual themes: derive machined/painted paneling directly from theme headerHex,
  // automatically guarding against the WCAG mid-tone dead zone for any preset or custom hex
  if (!spec.id.startsWith('auto_')) {
    const rawMid = mixHex(spec.headerHex, '#FFFFFF', 0.06);
    const bestCr = Math.max(contrastRatio(rawMid, '#111716'), contrastRatio(rawMid, '#F7F5EE'));
    const midHex =
      bestCr >= 5.8
        ? rawMid
        : relativeLuminance(rawMid) < 0.22
        ? mixHex(rawMid, '#16191D', 0.36)
        : mixHex(rawMid, '#F1F2EE', 0.42);
    const topHex = mixHex(midHex, '#FFFFFF', 0.16);
    const botHex = mixHex(midHex, '#121518', 0.14);
    const isLight = relativeLuminance(midHex) > 0.32;
    return makePanel(
      spec.headerSubstrate === 'chrome' ? 'satin_silver' : 'painted_enamel',
      topHex,
      midHex,
      botHex,
      isLight ? 'rgba(20, 26, 30, 0.24)' : 'rgba(255, 255, 255, 0.18)',
      isLight ? 'rgba(255, 255, 255, 0.78)' : 'rgba(255, 255, 255, 0.24)',
    );
  }

  // Champagne-silver anodized aluminium (Canon EOS 50e / Elan II, Klasse)
  if (n.includes('eos 50e') || n.includes('elan ii') || n.includes('klasse')) {
    return makePanel(
      'champagne_al',
      '#DFD9CE',
      '#CEC7BA',
      '#B9B2A4',
      'rgba(32, 28, 22, 0.28)',
      'rgba(255, 252, 244, 0.80)',
    );
  }

  // Tumbled die-cast oxidized aluminium (Univex Mercury II CX, Zorki, FED, Zenit, Argus)
  if (spec.id === 'auto_mercury_cx_ii' || n.includes('mercury') || n.includes('zorki') || n.includes('fed') || n.includes('argus')) {
    return makePanel(
      'cast_al',
      '#D1CEC6',
      '#BFBCB3',
      '#ABA89E',
      'rgba(28, 32, 34, 0.30)',
      'rgba(252, 251, 246, 0.72)',
    );
  }

  // Bead-blasted Grade-5 Titanium (Contax G/T/645, OM-4 Ti, Nikon 35Ti/28Ti, TC-1, Hasselblad X, Fujifilm X100/X-Pro)
  if (
    (spec.id === 'auto_titanium_precision' &&
      !n.includes('hexar') &&
      !n.includes('nikonos') &&
      !n.includes('leica q') &&
      !n.includes('leica sl')) ||
    n.includes('contax') ||
    n.includes('35ti') ||
    n.includes('28ti') ||
    n.includes('om-4') ||
    n.includes('titanium')
  ) {
    return makePanel(
      'titanium',
      '#CFCBC2',
      '#BCB7AD',
      '#A7A298',
      'rgba(34, 42, 48, 0.30)',
      'rgba(250, 252, 255, 0.74)',
    );
  }

  // Hand-rubbed black painted enamel over brass (Leica M6/MP/M-A, Nikon F3, Canon F-1/A-1, Mamiya, Pentax 67, Hasselblad 503, X-700)
  if (spec.id === 'auto_brassed_lacquer') {
    return makePanel(
      'black_enamel',
      '#303338',
      '#222428',
      '#17191C',
      'rgba(210, 174, 108, 0.30)',
      'rgba(255, 248, 232, 0.22)',
    );
  }

  // Micro-blasted matte black magnesium alloy (EOS 30, Nikon F80/F100/F5, Dynax 7, Hexar, Nikonos, Leica Q/SL, Pentax 17, Digital)
  if (
    spec.id === 'auto_magnesium_electronic' ||
    n.includes('eos 30') ||
    n.includes('nikon f80') ||
    n.includes('dynax 7') ||
    n.includes('hexar') ||
    n.includes('nikonos') ||
    n.includes('leica q') ||
    n.includes('leica sl') ||
    n.includes('pentax 17')
  ) {
    return makePanel(
      'matte_magnesium',
      '#353A42',
      '#272C33',
      '#1D2127',
      'rgba(218, 226, 236, 0.20)',
      'rgba(232, 240, 250, 0.22)',
    );
  }

  // High-precision electroplated satin silver chrome (Leica M3/M2, Nikon F/F2/FM2, Retina Reflex III, Rolleiflex, Hasselblad 500, Pen F, Spotmatic, K1000, AE-1, OM-1)
  return makePanel(
    'satin_silver',
    '#E5E8EC',
    '#D4D8DC',
    '#C0C6CC',
    'rgba(22, 28, 34, 0.26)',
    'rgba(255, 255, 255, 0.88)',
  );
}

/**
 * Selects the single signature aesthetic feature displayed inside the bottom viewing window
 * for each camera (cloth shutter fabric, high-sheen machined silver, selenium photocell,
 * weathered cast alloy, metallic paint, elastomer rubber, or camera leatherette).
 */
export function resolveDockSignatureFeature(
  spec: ThemeSpec,
  cameraName?: string | null,
): DockSignatureFeature {
  const n = (cameraName ?? '').toLowerCase();
  if (!spec.id.startsWith('auto_')) {
    return spec.dockSubstrate === 'vulcanite' ? 'leatherette' : 'metallic_paint';
  }
  if (n.includes('retina') || n.includes('trip 35') || n.includes('pen ee') || n.includes('vitessa') || n.includes('contaflex')) {
    return 'selenium_cell';
  }
  if (n.includes('mercury') || n.includes('argus')) {
    return 'weathered_metal';
  }
  // Iconic rubberized woven-cloth focal-plane shutter cameras
  if (
    n.includes('om-1') ||
    n.includes('om-2') ||
    n.includes('spotmatic') ||
    n.includes('k1000') ||
    n.includes('pentax mx') ||
    n.includes('srt 101') ||
    n.includes('leica m4') ||
    n.includes('zorki') ||
    n.includes('fed') ||
    n.includes('ae-1')
  ) {
    return 'cloth_fabric';
  }
  // High-precision machined satin metallic sheen showcase
  if (
    n.includes('leica m3') ||
    n.includes('leica m2') ||
    n === 'nikon f' ||
    n.includes('nikon f2') ||
    n.includes('pen f') ||
    n.includes('contax') ||
    n.includes('35ti') ||
    n.includes('28ti') ||
    n.includes('om-4') ||
    n.includes('eos 50e') ||
    n.includes('elan ii') ||
    n.includes('rollei 35')
  ) {
    return 'machined_sheen';
  }
  // Hand-rubbed metallic enamel / black lacquer
  if (
    n.includes('leica mp') ||
    n.includes('leica m6') ||
    n.includes('leica m-a') ||
    n.includes('nikon f3') ||
    n.includes('canon f-1') ||
    n.includes('fm3a')
  ) {
    return 'metallic_paint';
  }
  // Moulded elastomer grip rubber
  if (
    spec.id === 'auto_magnesium_electronic' ||
    n.includes('eos 30') ||
    n.includes('nikon f80') ||
    n.includes('dynax') ||
    n.includes('nikonos')
  ) {
    return 'elastomer_rubber';
  }
  // Tactile leatherette showcase (Rolleiflex, Hasselblad, Mamiya, Pentax 67, X-700, Pentax 17, etc.)
  return 'leatherette';
}

/**
 * Resolves the distinctive optical lens anti-reflective coating reflection colors
 * of each camera's iconic lens line (Zeiss T*, Leitz, Nikkor NIC, Canon S.S.C., SMC Pentax,
 * Zuiko, Rokkor, Schneider-Kreuznach, Super EBC Fujinon, Sekor, vintage MgF₂).
 */
export function resolveLensCoatingSpec(
  spec: ThemeSpec,
  cameraName?: string | null,
): LensCoatingSpec {
  const n = (cameraName ?? '').toLowerCase();

  if (n.includes('contax') || n.includes('hasselblad') || n.includes('rolleiflex') || n.includes('rollei 35') || n.includes('contaflex')) {
    return {
      primaryRgb: [0.22, 0.88, 0.56], // Zeiss T* emerald
      grazingRgb: [0.88, 0.30, 0.72], // Zeiss T* magenta shift
      strength: 0.92,
      label: 'Carl Zeiss T*',
    };
  }
  if (n.includes('leica')) {
    return {
      primaryRgb: [0.86, 0.58, 0.92], // Leitz Summicron violet-magenta
      grazingRgb: [0.94, 0.72, 0.38], // warm Leitz amber flare
      strength: 0.88,
      label: 'Leitz Wetzlar MC',
    };
  }
  if (n.includes('retina') || n.includes('vitessa')) {
    return {
      primaryRgb: [0.92, 0.72, 0.36], // Schneider-Kreuznach Xenon warm amber
      grazingRgb: [0.36, 0.50, 0.96], // deep indigo single/dual coat
      strength: 0.86,
      label: 'Schneider-Kreuznach',
    };
  }
  if (n.includes('nikon') || n.includes('nikonos')) {
    return {
      primaryRgb: [0.20, 0.80, 0.76], // Nikkor NIC emerald-teal
      grazingRgb: [0.92, 0.68, 0.32], // Nikkor amber shift
      strength: 0.88,
      label: 'Nikkor NIC',
    };
  }
  if (n.includes('canon') || n.includes('eos') || n.includes('elan') || n.includes('ae-1') || n.includes('ftb') || n.includes('f-1') || n.includes('a-1')) {
    return {
      primaryRgb: [0.90, 0.32, 0.56], // Canon S.S.C. ruby-magenta
      grazingRgb: [0.24, 0.82, 0.76], // Canon cyan-emerald shift
      strength: 0.90,
      label: 'Canon S.S.C.',
    };
  }
  if (n.includes('pentax') || n.includes('spotmatic') || n.includes('k1000') || n.includes('me super') || n.includes('super a')) {
    return {
      primaryRgb: [0.18, 0.88, 0.46], // SMC Pentax / Takumar emerald green
      grazingRgb: [0.76, 0.42, 0.90], // SMC violet shift
      strength: 0.92,
      label: 'SMC Pentax',
    };
  }
  if (n.includes('olympus') || n.includes('om-') || n.includes('pen ') || n.includes('trip 35') || n.includes('mju') || n.includes('xa')) {
    return {
      primaryRgb: [0.34, 0.56, 0.98], // Zuiko cobalt blue
      grazingRgb: [0.72, 0.38, 0.92], // Zuiko violet shift
      strength: 0.88,
      label: 'Zuiko MC',
    };
  }
  if (n.includes('minolta') || n.includes('srt') || n.includes('x-700') || n.includes('x-500') || n.includes('xd-7') || n.includes('dynax') || n.includes('tc-1')) {
    return {
      primaryRgb: [0.34, 0.86, 0.44], // Rokkor Achromatic emerald-green
      grazingRgb: [0.92, 0.74, 0.30], // Rokkor golden-amber shift
      strength: 0.90,
      label: 'Rokkor Achromatic',
    };
  }
  if (n.includes('mamiya')) {
    return {
      primaryRgb: [0.80, 0.40, 0.88], // Mamiya-Sekor violet-magenta
      grazingRgb: [0.92, 0.68, 0.38], // warm amber
      strength: 0.86,
      label: 'Mamiya-Sekor',
    };
  }
  if (n.includes('fuji') || n.includes('x100') || n.includes('x-pro') || n.includes('gfx') || n.includes('gw690') || n.includes('klasse')) {
    return {
      primaryRgb: [0.22, 0.86, 0.84], // Super EBC Fujinon cyan-aqua
      grazingRgb: [0.30, 0.88, 0.50], // emerald shift
      strength: 0.90,
      label: 'Super EBC Fujinon',
    };
  }
  if (n.includes('konica') || n.includes('hexar') || n.includes('auto s2')) {
    return {
      primaryRgb: [0.32, 0.74, 0.88], // Hexanon teal-blue
      grazingRgb: [0.76, 0.44, 0.90], // violet shift
      strength: 0.84,
      label: 'Hexanon AR',
    };
  }
  if (n.includes('mercury') || n.includes('argus') || n.includes('zorki') || n.includes('fed') || n.includes('zenit')) {
    return {
      primaryRgb: [0.84, 0.76, 0.54], // Vintage straw-amber MgF₂
      grazingRgb: [0.46, 0.64, 0.94], // pale blue single-coat
      strength: 0.72,
      label: 'Single-Layer MgF₂',
    };
  }

  // Manual theme cohesive optical AR tint derived from highlight & accent
  const [hr, hg, hb] = hexToRgb(spec.highlightHex);
  const [ar, ag, ab] = hexToRgb(spec.accentHex);
  const norm = (r: number, g: number, b: number): [number, number, number] => {
    const m = Math.max(1, r, g, b);
    return [
      Math.min(0.95, (r / m) * 0.72 + 0.20),
      Math.min(0.95, (g / m) * 0.72 + 0.20),
      Math.min(0.95, (b / m) * 0.72 + 0.20),
    ];
  };
  return {
    primaryRgb: norm(hr, hg, hb),
    grazingRgb: norm(ar, ag, ab),
    strength: spec.defaultArCoating ? 0.78 : 0.48,
    label: 'Optical MgF₂',
  };
}

/**
 * Derives a calm, high-contrast background paper colour directly from the carousel/panel
 * colour by playing with lightness rather than introducing a competing hue.
 * Keeps contrast >= 11:1 for body ink while keeping background, recessed bed, elevated cards,
 * and machined carousels in one unified tonal family.
 */
export function deriveCarouselHarmonizedPaper(
  spec: ThemeSpec,
  cameraName?: string | null,
): string {
  if (spec.id === 'custom') return spec.paperHex;
  const panel = resolvePanelMetalSpec(spec, cameraName);

  // Convert RGB -> HSL -> lift lightness cleanly while restraining chroma so
  // lightness separation (not competing color) carries the hierarchy.
  const liftTonalLightness = (hex: string, targetL: number, maxSat: number): string => {
    const [r8, g8, b8] = hexToRgb(hex);
    const r = r8 / 255;
    const g = g8 / 255;
    const b = b8 / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const d = max - min;
    let h = 0;
    const l = (max + min) * 0.5;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    if (d !== 0) {
      if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
      else if (max === g) h = ((b - r) / d + 2) / 6;
      else h = ((r - g) / d + 4) / 6;
    }
    const clampedS = Math.min(s * 0.62, maxSat);
    const q = targetL < 0.5 ? targetL * (1 + clampedS) : targetL + clampedS - targetL * clampedS;
    const p = 2 * targetL - q;
    const hue2rgb = (tIn: number) => {
      let t = tIn;
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return rgbToHex(hue2rgb(h + 1 / 3) * 255, hue2rgb(h) * 255, hue2rgb(h - 1 / 3) * 255);
  };

  if (spec.id.startsWith('auto_')) {
    switch (panel.kind) {
      case 'satin_silver':
        return liftTonalLightness(panel.midHex, 0.918, 0.08); // cool brushed-silver mist ~#E8ECEF
      case 'champagne_al':
        return liftTonalLightness(panel.midHex, 0.916, 0.14); // pale champagne-silver ~#ECE8E0
      case 'cast_al':
        return liftTonalLightness(panel.midHex, 0.904, 0.09); // pale tumbled pewter ~#E7E5DF
      case 'titanium':
        return liftTonalLightness(panel.midHex, 0.904, 0.10); // pale mineral titanium ~#E7E4DE
      case 'black_enamel':
        return liftTonalLightness(panel.midHex, 0.896, 0.07); // cool charcoal-mist ~#E3E5E7
      case 'matte_magnesium':
        return liftTonalLightness(panel.midHex, 0.892, 0.09); // cool dove-slate ~#E1E4E8
      default:
        return liftTonalLightness(panel.midHex, 0.912, 0.10);
    }
  }

  // Manual themes & film stocks: anchor background to the carousel/header's tonal hue at high lightness
  const liftedCarousel = liftTonalLightness(panel.midHex, 0.916, 0.13);
  return mixHex(liftedCarousel, spec.paperHex, 0.34);
}

export type ButtonFinishTier = 'knurled' | 'machined' | 'plastic';

/**
 * Classifies active camera hardware buttons into three authentic physical tiers:
 * - 'plastic': cheaper / polycarbonate / point-and-shoot / toy / disposable / entry-level ABS bodies
 * - 'knurled': precision German, Swedish, and Japanese mechanical/horological cameras
 * - 'machined': consumer-grade & prosumer metal/anodised cameras (retains standard satin machined keys)
 */
export function resolveButtonFinishTier(
  spec: ThemeSpec,
  cameraName?: string | null,
): ButtonFinishTier {
  const n = (cameraName ?? '').trim().toLowerCase();

  // 1. Cheaper / polycarbonate / ABS plastic cameras & toy/disposable bodies
  if (
    spec.dockSubstrate === 'bakelite' ||
    n.includes('holga') ||
    n.includes('diana') ||
    n.includes('lomo') ||
    n.includes('lc-a') ||
    n.includes('smena') ||
    n.includes('lubitel') ||
    n.includes('h35') ||
    n.includes('funsaver') ||
    n.includes('quicksnap') ||
    n.includes('sprite') ||
    n.includes('harman') ||
    n.includes('reusable') ||
    n.includes('disposable') ||
    n.includes('kodak m35') ||
    n.includes('kodak m38') ||
    n.includes('ultra f9') ||
    n.includes('camp snap') ||
    n.includes('vivitar') ||
    n.includes('sureshot') ||
    n.includes('sure shot') ||
    n.includes('prima') ||
    n.includes('autoboy') ||
    n.includes('mju') ||
    n.includes('stylus') ||
    n.includes('olympus xa') ||
    n.includes('xa2') ||
    n.includes('xa3') ||
    n.includes('eos 300') ||
    n.includes('eos 500') ||
    n.includes('eos 3000') ||
    n.includes('rebel') ||
    n.includes('kiss') ||
    n.includes('snappy') ||
    n.includes('af35') ||
    n.includes('nikon f55') ||
    n.includes('nikon f60') ||
    n.includes('nikon f65') ||
    n.includes('nikon f75') ||
    n.includes('n55') ||
    n.includes('n60') ||
    n.includes('n65') ||
    n.includes('n75') ||
    n.includes('lite touch') ||
    n.includes('l35af') ||
    n.includes('one touch') ||
    n.includes('dynax 3') ||
    n.includes('dynax 4') ||
    n.includes('dynax 5') ||
    n.includes('maxxum 5') ||
    n.includes('freedom') ||
    n.includes('riva') ||
    n.includes('espio') ||
    n.includes('iqzoom') ||
    n.includes('pc35') ||
    n.includes('mz-') ||
    n.includes('zx-') ||
    n.includes('yashica t4') ||
    n.includes('yashica t3') ||
    n.includes('yashica t5') ||
    n.includes('mf-1') ||
    n.includes('mf-2') ||
    n.includes('kyocera t') ||
    n.includes('ricoh ff') ||
    n.includes('myport') ||
    n.includes('ricoh r1') ||
    n.includes('simple ace') ||
    n.includes('cardia') ||
    n.includes('instax') ||
    n.includes('polaroid') ||
    n.includes('big mini') ||
    n.includes('konica pop') ||
    n.includes('c35 ef') ||
    n.includes('c35 mf') ||
    n.includes('af-1') ||
    n.includes('af-10') ||
    n.includes('superzoom') ||
    n.includes('infinity') ||
    n.includes('chinon') ||
    n.includes('halina') ||
    n.includes('hanimex') ||
    n.includes('cosina') ||
    n.includes('brownie') ||
    n.includes('bakelite')
  ) {
    return 'plastic';
  }

  // 2. Precision German, Swedish & Japanese mechanical/horological cameras -> fine knurled buttons
  if (
    n.includes('leica') ||
    n.includes('rolleiflex') ||
    n.includes('rolleicord') ||
    n.includes('rollei 35') ||
    n.includes('retina') ||
    n.includes('contax') ||
    n.includes('zeiss') ||
    n.includes('contaflex') ||
    n.includes('contarex') ||
    n.includes('ikonta') ||
    n.includes('voigtlander') ||
    n.includes('voigtländer') ||
    n.includes('vitessa') ||
    n.includes('bessa') ||
    n.includes('prominent') ||
    n.includes('exakta') ||
    n.includes('linhof') ||
    n.includes('hasselblad') ||
    n === 'nikon f' ||
    n.includes('nikon f ') ||
    n.includes('nikon f2') ||
    n.includes('nikon f3') ||
    n.includes('nikon fm') ||
    n.includes('nikon fe') ||
    n.includes('nikon fa') ||
    n.includes('nikon sp') ||
    n.includes('nikon s2') ||
    n.includes('nikon s3') ||
    n.includes('35ti') ||
    n.includes('28ti') ||
    n.includes('nikon df') ||
    n.includes('nikon zf') ||
    n.includes('nikon z fc') ||
    n.includes('nikonos') ||
    n.includes('canon f-1') ||
    n.includes('canon f1') ||
    n === 'canon p' ||
    n.includes('canon p ') ||
    n.includes('canon p-') ||
    n.includes('canon 7') ||
    n.includes('canon vt') ||
    n.includes('ftb') ||
    n.includes('ql17') ||
    n.includes('pen f') ||
    n.includes('om-1') ||
    n.includes('om-2') ||
    n.includes('om-3') ||
    n.includes('om-4') ||
    n.includes('35 sp') ||
    n.includes('35 rc') ||
    n.includes('spotmatic') ||
    n.includes('pentax lx') ||
    n.includes('pentax mx') ||
    n.includes('pentax kx') ||
    n.includes('pentax 67') ||
    n.includes('pentax 645') ||
    n.includes('minolta cle') ||
    n.includes('sr-t') ||
    n.includes('srt') ||
    n.includes('xd-7') ||
    n.includes('xd7') ||
    n.includes('xd11') ||
    n.includes('tc-1') ||
    n.includes('minolta xk') ||
    n.includes('mamiya') ||
    n.includes('bronica') ||
    n.includes('x100') ||
    n.includes('x-pro') ||
    n.includes('gfx 50r') ||
    n.includes('gw690') ||
    n.includes('gsw690') ||
    n.includes('klasse') ||
    n.includes('gf670') ||
    n.includes('tx-1') ||
    n.includes('hexar') ||
    n.includes('auto s2') ||
    n.includes('gr1') ||
    n.includes('gr21') ||
    (!n && (spec.dockSubstrate === 'knurled_metal' || spec.headerSubstrate === 'knurled_dial'))
  ) {
    return 'knurled';
  }

  // 3. Consumer-grade & prosumer cameras -> retain standard machined buttons
  return 'machined';
}

export function applyThemeToDocument(spec: ThemeSpec, cameraName?: string | null): void {
  const root = document.documentElement;
  const harmonizedPaper = deriveCarouselHarmonizedPaper(spec, cameraName);
  const ink = deriveReadableInk(harmonizedPaper);
  const headerInk = deriveHeaderInk(spec.headerHex);
  const covering = resolveCameraCovering(spec, cameraName);
  const tactileHeaderInk = deriveHeaderInk(covering.coveringHex);
  const panel = resolvePanelMetalSpec(spec, cameraName);
  const inkMuted = mixHex(ink, harmonizedPaper, 0.24);

  // Tonal lightness hierarchy anchored to the carousel color:
  // Elevated card (+4% lighter) -> Background canvas (harmonizedPaper)
  // -> Recessed well (-5% deeper) -> Carousel channel bed (-8.5% deeper) -> Machined carousel
  const surfaceLift = mixHex(harmonizedPaper, '#FFFFFF', 0.56);
  const surface = mixHex(surfaceLift, panel.midHex, 0.03);
  const surfaceRecessed = mixHex(harmonizedPaper, ink, 0.052);
  const carouselBed = mixHex(mixHex(harmonizedPaper, ink, 0.088), panel.midHex, 0.06);
  const border = mixHex(ink, harmonizedPaper, 0.83);
  const borderStrong = mixHex(mixHex(ink, harmonizedPaper, 0.68), spec.accentHex, 0.10);
  const accentSoft = mixHex(harmonizedPaper, spec.accentHex, 0.11);
  const highlightSoft = mixHex(harmonizedPaper, spec.highlightHex, 0.10);
  const instrumentTop = mixHex('#181B1D', spec.dockHex, 0.34);
  const instrumentBottom = mixHex('#121517', spec.accentHex, 0.24);
  const optics = resolveThemeOptics(spec);

  // Pure tonal lightness washes derived from the harmonized paper/carousel tone (never clashing yellow)
  const [pr, pg, pb] = hexToRgb(harmonizedPaper);
  const [dr, dg, db] = hexToRgb(mixHex(harmonizedPaper, ink, 0.42));
  const tonalWashA = `rgba(${Math.min(255, pr + 18)}, ${Math.min(255, pg + 18)}, ${Math.min(255, pb + 18)}, 0.56)`;
  const tonalWashB = `rgba(${dr}, ${dg}, ${db}, 0.075)`;
  const tonalVignette = `rgba(${Math.round(dr * 0.45)}, ${Math.round(dg * 0.45)}, ${Math.round(db * 0.45)}, 0.055)`;

  root.style.setProperty('--rb-dock', spec.dockHex);
  root.style.setProperty('--rb-header', spec.headerHex);
  root.style.setProperty('--rb-paper', harmonizedPaper);
  root.style.setProperty('--rb-accent', spec.accentHex);
  root.style.setProperty('--rb-highlight', spec.highlightHex);
  root.style.setProperty('--rb-ink', ink);
  root.style.setProperty('--rb-ink-muted', inkMuted);
  root.style.setProperty('--rb-header-ink', headerInk);
  root.style.setProperty('--rb-header-ink-tactile', tactileHeaderInk);
  root.style.setProperty('--rb-panel-top', panel.topHex);
  root.style.setProperty('--rb-panel-mid', panel.midHex);
  root.style.setProperty('--rb-panel-bot', panel.botHex);
  root.style.setProperty('--rb-panel-ink', panel.inkHex);
  root.style.setProperty('--rb-panel-ink-muted', panel.inkMutedHex);
  root.style.setProperty('--rb-panel-border', panel.borderRgba);
  root.style.setProperty('--rb-panel-spec', panel.specRgba);
  root.style.setProperty('--rb-panel-active-top', panel.activeTopHex);
  root.style.setProperty('--rb-panel-active-bot', panel.activeBotHex);
  root.style.setProperty('--rb-panel-active-ink', panel.activeInkHex);
  root.style.setProperty('--rb-surface', surface);
  root.style.setProperty('--rb-surface-recessed', surfaceRecessed);
  root.style.setProperty('--rb-carousel-bed', carouselBed);
  root.style.setProperty('--rb-border', border);
  root.style.setProperty('--rb-border-strong', borderStrong);
  root.style.setProperty('--rb-accent-soft', accentSoft);
  root.style.setProperty('--rb-highlight-soft', highlightSoft);
  root.style.setProperty('--rb-instrument-top', instrumentTop);
  root.style.setProperty('--rb-instrument-bottom', instrumentBottom);
  root.style.setProperty('--rb-bg-wash-a', tonalWashA);
  root.style.setProperty('--rb-bg-wash-b', tonalWashB);
  root.style.setProperty('--rb-bg-vignette', tonalVignette);
  root.dataset.hwProfile = optics.hardwareProfile;
  root.dataset.bgMaterial = optics.bgMaterial;
  root.dataset.buttonFinish = resolveButtonFinishTier(spec, cameraName);
}
