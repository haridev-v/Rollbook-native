import {
  Camera,
  ChemistryBatch,
  PhotoItem,
  Roll,
  ShipmentRecord,
  Stage,
  ThemeSpec,
} from '../types/rollbook';
import { DEFAULT_THEME, LIGHTWEIGHT_THEME_ID, THEME_PRESETS, detectSlowDevice } from './theme';
import { getFilmStorageGuidance } from './filmStorage';
import { TactileEngineMode, TACTILE_ARCHETYPES } from './tactileEngine';

export interface ManualMaterialSettings {
  chamferFinish: 'glossy' | 'satin' | 'matte';
  glassMaterial: 'crown' | 'float' | 'flint' | 'sapphire';
  topFaceReflection: boolean;
  tiltReflections: boolean;
  arCoatingEnabled: boolean;
  archivalPaperEnabled: boolean;
  fullBleedBase: boolean;
  tactileEngine: TactileEngineMode;
  hapticsEnabled: boolean;
  mechanicalSoundEnabled: boolean;
}

export interface RollbookState {
  cameras: Camera[];
  rolls: Roll[];
  nextSerial: number;
  photos: PhotoItem[];
  chemistry: ChemistryBatch[];
  shipments: ShipmentRecord[];
  activeThemeId: string;
  lastManualThemeId: string;
  lastManualMaterials: ManualMaterialSettings;
  equipmentAutoTheme: boolean;
  activeThemeCameraId?: string;
  autoMaterialOverrides: boolean;
  customTheme: ThemeSpec;
  chamferFinish: 'glossy' | 'satin' | 'matte';
  glassMaterial: 'crown' | 'float' | 'flint' | 'sapphire';
  topFaceReflection: boolean;
  tiltReflections: boolean;
  arCoatingEnabled: boolean;
  archivalPaperEnabled: boolean;
  fullBleedBase: boolean;
  tactileEngine: TactileEngineMode;
  hapticsEnabled: boolean;
  mechanicalSoundEnabled: boolean;
  glassDefaultsVersion?: number;
  snoozedNeeds: string[];
}

const STORAGE_KEY = 'rollbook_web_state_v1';

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function isCompatible(roll: Pick<Roll, 'format'>, camera: Camera): boolean {
  if (camera.digital) return false;
  return (
    roll.format === camera.format ||
    roll.format === 'Other' ||
    camera.format === 'Other' ||
    (roll.format.startsWith('35 mm') && camera.format.startsWith('35 mm')) ||
    (roll.format.startsWith('120') && camera.format.startsWith('120'))
  );
}

export function isRollAvailable(roll: Roll): boolean {
  return (
    (roll.stage === Stage.UNUSED ||
      roll.stage === Stage.PARTLY_REWOUND ||
      roll.stage === Stage.STANDBY) &&
    roll.count < roll.total
  );
}

export function filmInCamera(rolls: Roll[], cameraId: string): Roll | undefined {
  return rolls.find((r) => r.stage === Stage.LOADED && r.cameraId === cameraId);
}

export function unloadedStage(count: number, total: number): Stage {
  if (count >= total) return Stage.FINISHED;
  if (count > 0) return Stage.PARTLY_REWOUND;
  return Stage.UNUSED;
}

export function nextLabStage(stage: Stage): Stage | null {
  switch (stage) {
    case Stage.FINISHED:
      return Stage.AT_LAB;
    case Stage.AT_LAB:
      return Stage.DEVELOPED;
    case Stage.DEVELOPED:
      return Stage.SCANNED;
    case Stage.SCANNED:
      return Stage.ARCHIVED;
    default:
      return null;
  }
}

export interface PhotoNeed {
  kind: 'BATTERY' | 'CHEMISTRY' | 'FILM_EXPIRY' | 'FILM';
  title: string;
  advice: string;
  evidence: string;
  nonPurchaseAlternative: string;
}

/** Direct port of RecommendationEngine.kt */
export function assessPhotoNeed(
  cameras: Camera[],
  rolls: Roll[],
  chemistry: ChemistryBatch[],
  snoozedKinds: string[],
): PhotoNeed | null {
  const analogCameras = cameras.filter((c) => !c.digital);
  if (analogCameras.length === 0) return null;

  const batteryCam = analogCameras.find((c) => (c.framesSinceBattery ?? 0) >= 180);
  if (batteryCam && !snoozedKinds.includes('BATTERY')) {
    return {
      kind: 'BATTERY',
      title: 'Before your next photo walk',
      advice: `Consider carrying a spare battery for ${batteryCam.name}. Check the battery type in your camera manual.`,
      evidence:
        'Based on recorded frame usage, not measured charge or a manufacturer battery-life estimate.',
      nonPurchaseAlternative:
        'Check existing spare cells or reset frame counter if battery was recently changed.',
    };
  }

  const nowMs = Date.now();
  const soonMs = 14 * 86400_000;
  const expiringChem = chemistry.find((b) => {
    if (!b.expiryDate) return false;
    const exp = Date.parse(b.expiryDate);
    return Number.isFinite(exp) && exp - nowMs <= soonMs;
  });
  if (expiringChem && !snoozedKinds.includes('CHEMISTRY')) {
    return {
      kind: 'CHEMISTRY',
      title: 'Check home chemistry before developing',
      advice: `${expiringChem.name} is near its recorded expiry date (${expiringChem.expiryDate}). Verify activity with a leader clip test before processing important rolls.`,
      evidence: 'Based on your recorded chemistry ledger, not measured chemical activity.',
      nonPurchaseAlternative:
        'Send priority rolls to a lab or run a clip test before mixing fresh chemistry.',
    };
  }

  const expiringRoll = rolls.find((r) => {
    if (!isRollAvailable(r) || !r.expiryDate) return false;
    const exp = Date.parse(r.expiryDate);
    return Number.isFinite(exp) && exp - nowMs <= 45 * 86400_000;
  });
  if (expiringRoll && !snoozedKinds.includes('FILM_EXPIRY')) {
    return {
      kind: 'FILM_EXPIRY',
      title: 'Shoot older stock first',
      advice: `#${String(expiringRoll.serial).padStart(3, '0')} ${expiringRoll.stock} on your shelf is approaching its recorded expiry date.`,
      evidence: 'Based on recorded shelf dates; cold-stored film may age more slowly.',
      nonPurchaseAlternative: 'Prioritise this roll next or move it to cold storage.',
    };
  }

  for (const cam of analogCameras) {
    const loaded = filmInCamera(rolls, cam.id);
    if (loaded) {
      const compatibleSpares = rolls.filter((r) => isRollAvailable(r) && isCompatible(r, cam));
      if (compatibleSpares.length === 0 && !snoozedKinds.includes('FILM')) {
        return {
          kind: 'FILM',
          title: 'Prepare for your next photo walk',
          advice: `No spare ${cam.format} roll is listed for ${cam.name}. Check your existing film stock before buying more.`,
          evidence: 'Based on your Rollbook shelf, not a physical inventory check.',
          nonPurchaseAlternative: 'Check unlogged rolls in your bag or fridge before ordering.',
        };
      }
    }
  }

  return null;
}

export function createInitialState(): RollbookState {
  const today = todayIso();
  const inTenDays = new Date(Date.now() + 10 * 86400_000).toISOString().slice(0, 10);

  return {
    cameras: [
      {
        id: 'cam_fm2',
        name: 'Nikon FM2',
        lens: 'Nikon 50mm f/1.4 AI-S',
        format: '35 mm',
        digital: false,
        lensKit: ['Nikon 50mm f/1.4 AI-S', 'Nikon 28mm f/2.8 AI-S'],
        framesSinceBattery: 42,
      },
      {
        id: 'cam_mamiya',
        name: 'Mamiya 645 1000S',
        lens: 'Mamiya-Sekor C 80mm f/2.8',
        format: '120',
        digital: false,
        lensKit: ['Mamiya-Sekor C 80mm f/2.8'],
        framesSinceBattery: 15,
      },
      {
        id: 'cam_t5i',
        name: 'Canon EOS Rebel T5i',
        lens: 'Canon EF-S 18-55mm f/3.5-5.6 IS STM',
        format: 'Digital',
        digital: true,
        lensKit: ['Canon EF-S 18-55mm f/3.5-5.6 IS STM', 'Canon EF 50mm f/1.8 STM'],
      },
    ],
    rolls: [
      {
        id: 'roll_001',
        stock: 'Ilford HP5 Plus 400',
        format: '35 mm',
        process: 'B&W',
        iso: 400,
        ei: 800,
        total: 36,
        count: 14,
        stage: Stage.LOADED,
        cameraId: 'cam_fm2',
        lastCamera: 'Nikon FM2',
        lab: '',
        scanRef: '',
        archiveRef: '',
        notes: '',
        sent: '',
        developed: '',
        scanned: '',
        archived: '',
        serial: 1,
        loaded: today,
        fieldNotes: 'Pushed +1 stop to EI 800 for late-afternoon street light.',
      },
      {
        id: 'roll_002',
        stock: 'Kodak Portra 400',
        format: '120',
        process: 'C-41',
        iso: 400,
        ei: 200,
        total: 15,
        count: 6,
        stage: Stage.LOADED,
        cameraId: 'cam_mamiya',
        lastCamera: 'Mamiya 645 1000S',
        lab: '',
        scanRef: '',
        archiveRef: '',
        notes: '',
        sent: '',
        developed: '',
        scanned: '',
        archived: '',
        serial: 2,
        loaded: today,
        fieldNotes: 'Rated at EI 200 for open shadow detail along the waterfront.',
      },
      {
        id: 'roll_003',
        stock: 'Kodak Gold 200',
        format: '35 mm',
        process: 'C-41',
        iso: 200,
        ei: 200,
        total: 36,
        count: 0,
        stage: Stage.UNUSED,
        cameraId: '',
        lastCamera: '',
        lab: '',
        scanRef: '',
        archiveRef: '',
        notes: '',
        sent: '',
        developed: '',
        scanned: '',
        archived: '',
        serial: 3,
        loaded: '',
        fieldNotes: 'Stored in fridge crisp drawer.',
      },
      {
        id: 'roll_004',
        stock: 'Ilford Delta 400',
        format: '35 mm',
        process: 'B&W',
        iso: 400,
        ei: 400,
        total: 36,
        count: 36,
        stage: Stage.FINISHED,
        cameraId: '',
        lastCamera: 'Nikon FM2',
        lab: '',
        scanRef: '',
        archiveRef: '',
        notes: 'Ready for ID-11 1+1 home development.',
        sent: '',
        developed: '',
        scanned: '',
        archived: '',
        serial: 4,
        loaded: today,
        fieldNotes: 'Architectural study in overcast light.',
      },
      {
        id: 'roll_005',
        stock: 'Cinestill 800T',
        format: '35 mm',
        process: 'C-41',
        iso: 800,
        ei: 800,
        total: 36,
        count: 36,
        stage: Stage.AT_LAB,
        cameraId: '',
        lastCamera: 'Nikon FM2',
        lab: 'Carmencita Film Lab',
        scanRef: 'CFL-4082',
        archiveRef: '',
        notes: 'Standard C-41, frontier scans',
        sent: today,
        developed: '',
        scanned: '',
        archived: '',
        serial: 5,
        loaded: today,
        fieldNotes: 'Rainy night neon walk.',
      },
    ].map((r) => ({
      ...r,
      storageGuidance: getFilmStorageGuidance(r.stock, r.process, r.iso).summary,
    })),
    nextSerial: 6,
    photos: [],
    chemistry: [
      {
        id: 'chem_1',
        name: 'Ilford ID-11 Stock (1L)',
        process: 'B&W',
        mixedDate: today,
        expiryDate: inTenDays,
        rollsProcessed: 3,
        capacityRolls: 10,
        notes: 'Kept in accordion bottle at 20 °C.',
      },
      {
        id: 'chem_2',
        name: 'CineStill Cs41 Quart Kit',
        process: 'C-41',
        mixedDate: today,
        expiryDate: '2027-02-15',
        rollsProcessed: 4,
        capacityRolls: 24,
        notes: 'Add +15s developer time after 8 rolls.',
      },
    ],
    shipments: [
      {
        id: 'ship_1',
        labName: 'Carmencita Film Lab',
        carrier: 'DHL Express',
        trackingNumber: 'RB-8841209',
        rollIds: ['roll_005'],
        sentDate: today,
        status: 'in_transit',
      },
    ],
    activeThemeId: detectSlowDevice() ? LIGHTWEIGHT_THEME_ID : DEFAULT_THEME.id,
    lastManualThemeId: detectSlowDevice() ? LIGHTWEIGHT_THEME_ID : DEFAULT_THEME.id,
    lastManualMaterials: {
      chamferFinish: 'glossy',
      glassMaterial: 'float',
      topFaceReflection: true,
      tiltReflections: true,
      arCoatingEnabled: false,
      archivalPaperEnabled: true,
      fullBleedBase: true,
      tactileEngine: 'auto',
      hapticsEnabled: true,
      mechanicalSoundEnabled: false,
    },
    equipmentAutoTheme: !detectSlowDevice(),
    activeThemeCameraId: 'cam_fm2',
    autoMaterialOverrides: false,
    customTheme: {
      ...DEFAULT_THEME,
      id: 'custom',
      name: 'Custom',
      subtitle: 'Your custom colour palette',
    },
    chamferFinish: 'glossy',
    glassMaterial: 'float',
    topFaceReflection: true,
    tiltReflections: true,
    arCoatingEnabled: false,
    archivalPaperEnabled: true,
    fullBleedBase: true,
    tactileEngine: 'auto',
    hapticsEnabled: true,
    mechanicalSoundEnabled: false,
    glassDefaultsVersion: 7,
    snoozedNeeds: [],
  };
}

export function loadState(): RollbookState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<RollbookState>;
    const base = createInitialState();
    const migratedDefaults = (parsed.glassDefaultsVersion ?? 0) >= 4;
    const migratedArDefault = (parsed.glassDefaultsVersion ?? 0) >= 5;
    const migratedTiltDefault = (parsed.glassDefaultsVersion ?? 0) >= 7;
    const rawThemeId = parsed.activeThemeId || DEFAULT_THEME.id;
    const matchedPreset = THEME_PRESETS.find((t) => t.id === rawThemeId);
    const resolvedThemeId = rawThemeId === 'custom' || matchedPreset ? rawThemeId : DEFAULT_THEME.id;
    const activePreset = THEME_PRESETS.find((t) => t.id === resolvedThemeId);
    const rawLastManualId = parsed.lastManualThemeId || resolvedThemeId;
    const resolvedLastManualId =
      rawLastManualId === 'custom' || THEME_PRESETS.some((t) => t.id === rawLastManualId)
        ? rawLastManualId
        : resolvedThemeId;
    const resolvedChamfer: 'glossy' | 'satin' | 'matte' =
      migratedDefaults &&
      (parsed.chamferFinish === 'glossy' ||
        parsed.chamferFinish === 'satin' ||
        parsed.chamferFinish === 'matte')
        ? parsed.chamferFinish
        : (activePreset?.defaultChamfer ?? 'glossy');
    const resolvedGlass: 'crown' | 'float' | 'flint' | 'sapphire' =
      migratedDefaults &&
      (parsed.glassMaterial === 'crown' ||
        parsed.glassMaterial === 'float' ||
        parsed.glassMaterial === 'flint' ||
        parsed.glassMaterial === 'sapphire')
        ? parsed.glassMaterial
        : (activePreset?.defaultGlass ?? 'float');
    const resolvedTopFace =
      migratedDefaults && typeof parsed.topFaceReflection === 'boolean'
        ? parsed.topFaceReflection
        : true;
    const resolvedTilt =
      migratedTiltDefault && typeof parsed.tiltReflections === 'boolean'
        ? parsed.tiltReflections
        : true;
    const resolvedAr =
      migratedArDefault && typeof parsed.arCoatingEnabled === 'boolean'
        ? parsed.arCoatingEnabled
        : (activePreset?.defaultArCoating ?? false);
    const resolvedPaper =
      typeof parsed.archivalPaperEnabled === 'boolean' ? parsed.archivalPaperEnabled : true;
    const resolvedFullBleed =
      typeof parsed.fullBleedBase === 'boolean' ? parsed.fullBleedBase : true;
    const isValidTactile = (v: unknown): v is TactileEngineMode =>
      v === 'auto' || (typeof v === 'string' && v in TACTILE_ARCHETYPES);
    const resolvedTactile: TactileEngineMode = isValidTactile(parsed.tactileEngine)
      ? parsed.tactileEngine
      : 'auto';
    const resolvedHaptics =
      typeof parsed.hapticsEnabled === 'boolean' ? parsed.hapticsEnabled : true;
    const resolvedSound =
      typeof parsed.mechanicalSoundEnabled === 'boolean' ? parsed.mechanicalSoundEnabled : false;

    const rawSavedMat = parsed.lastManualMaterials;
    const resolvedLastManualMaterials: ManualMaterialSettings = {
      chamferFinish:
        rawSavedMat?.chamferFinish === 'glossy' ||
        rawSavedMat?.chamferFinish === 'satin' ||
        rawSavedMat?.chamferFinish === 'matte'
          ? rawSavedMat.chamferFinish
          : resolvedChamfer,
      glassMaterial:
        rawSavedMat?.glassMaterial === 'crown' ||
        rawSavedMat?.glassMaterial === 'float' ||
        rawSavedMat?.glassMaterial === 'flint' ||
        rawSavedMat?.glassMaterial === 'sapphire'
          ? rawSavedMat.glassMaterial
          : resolvedGlass,
      topFaceReflection:
        typeof rawSavedMat?.topFaceReflection === 'boolean'
          ? rawSavedMat.topFaceReflection
          : resolvedTopFace,
      tiltReflections:
        migratedTiltDefault && typeof rawSavedMat?.tiltReflections === 'boolean'
          ? rawSavedMat.tiltReflections
          : resolvedTilt,
      arCoatingEnabled:
        typeof rawSavedMat?.arCoatingEnabled === 'boolean'
          ? rawSavedMat.arCoatingEnabled
          : resolvedAr,
      archivalPaperEnabled:
        typeof rawSavedMat?.archivalPaperEnabled === 'boolean'
          ? rawSavedMat.archivalPaperEnabled
          : resolvedPaper,
      fullBleedBase:
        typeof rawSavedMat?.fullBleedBase === 'boolean'
          ? rawSavedMat.fullBleedBase
          : resolvedFullBleed,
      tactileEngine: isValidTactile(rawSavedMat?.tactileEngine)
        ? rawSavedMat.tactileEngine
        : resolvedTactile,
      hapticsEnabled:
        typeof rawSavedMat?.hapticsEnabled === 'boolean'
          ? rawSavedMat.hapticsEnabled
          : resolvedHaptics,
      mechanicalSoundEnabled:
        typeof rawSavedMat?.mechanicalSoundEnabled === 'boolean'
          ? rawSavedMat.mechanicalSoundEnabled
          : resolvedSound,
    };

    return {
      ...base,
      ...parsed,
      cameras: Array.isArray(parsed.cameras) ? parsed.cameras : base.cameras,
      rolls: Array.isArray(parsed.rolls)
        ? parsed.rolls.map((r) => ({
            ...r,
            storageGuidance:
              r.storageGuidance || getFilmStorageGuidance(r.stock, r.process, r.iso).summary,
          }))
        : base.rolls,
      photos: Array.isArray(parsed.photos) ? parsed.photos : base.photos,
      chemistry: Array.isArray(parsed.chemistry) ? parsed.chemistry : base.chemistry,
      shipments: Array.isArray(parsed.shipments) ? parsed.shipments : base.shipments,
      snoozedNeeds: Array.isArray(parsed.snoozedNeeds) ? parsed.snoozedNeeds : [],
      activeThemeId: resolvedThemeId,
      lastManualThemeId: resolvedLastManualId,
      lastManualMaterials: resolvedLastManualMaterials,
      equipmentAutoTheme:
        typeof parsed.equipmentAutoTheme === 'boolean'
          ? parsed.equipmentAutoTheme
          : !detectSlowDevice() && resolvedThemeId !== LIGHTWEIGHT_THEME_ID,
      activeThemeCameraId:
        typeof parsed.activeThemeCameraId === 'string'
          ? parsed.activeThemeCameraId
          : undefined,
      autoMaterialOverrides:
        typeof parsed.autoMaterialOverrides === 'boolean' ? parsed.autoMaterialOverrides : false,
      customTheme: parsed.customTheme || base.customTheme,
      chamferFinish: resolvedChamfer,
      glassMaterial: resolvedGlass,
      topFaceReflection: resolvedTopFace,
      tiltReflections: resolvedTilt,
      arCoatingEnabled: resolvedAr,
      archivalPaperEnabled: resolvedPaper,
      fullBleedBase: resolvedFullBleed,
      tactileEngine: resolvedTactile,
      hapticsEnabled: resolvedHaptics,
      mechanicalSoundEnabled: resolvedSound,
      glassDefaultsVersion: 7,
      nextSerial: typeof parsed.nextSerial === 'number' ? parsed.nextSerial : base.nextSerial,
    };
  } catch {
    return createInitialState();
  }
}

export function saveState(state: RollbookState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function resolveActiveTheme(state: RollbookState): ThemeSpec {
  if (state.activeThemeId === 'custom') return state.customTheme;
  return THEME_PRESETS.find((t) => t.id === state.activeThemeId) ?? DEFAULT_THEME;
}
