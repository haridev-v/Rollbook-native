export enum Stage {
  UNUSED = 'UNUSED',
  LOADED = 'LOADED',
  PARTLY_REWOUND = 'PARTLY_REWOUND',
  STANDBY = 'STANDBY',
  FINISHED = 'FINISHED',
  AT_LAB = 'AT_LAB',
  DEVELOPED = 'DEVELOPED',
  SCANNED = 'SCANNED',
  ARCHIVED = 'ARCHIVED',
}

export const STAGE_LABELS: Record<Stage, string> = {
  [Stage.UNUSED]: 'Unused',
  [Stage.LOADED]: 'Loaded',
  [Stage.PARTLY_REWOUND]: 'Partly rewound',
  [Stage.STANDBY]: 'Standby',
  [Stage.FINISHED]: 'Finished',
  [Stage.AT_LAB]: 'At lab',
  [Stage.DEVELOPED]: 'Developed',
  [Stage.SCANNED]: 'Scanned',
  [Stage.ARCHIVED]: 'Archived',
};

export interface MeteredFrameLog {
  frame: number;
  aperture: string;
  shutter: string;
  ev: string;
  ei: number;
  lens?: string;
  timestamp: string;
}

export interface Roll {
  id: string;
  stock: string;
  format: string;
  process: string;
  iso: number;
  ei: number;
  total: number;
  count: number;
  stage: Stage;
  cameraId: string;
  lastCamera: string;
  lab: string;
  scanRef: string;
  archiveRef: string;
  notes: string;
  sent: string;
  developed: string;
  scanned: string;
  archived: string;
  serial: number;
  loaded: string;
  fieldNotes: string;
  expiryDate?: string;
  storageGuidance?: string;
  frameLogs?: MeteredFrameLog[];
}

export interface Camera {
  id: string;
  name: string;
  lens: string;
  format: string;
  digital: boolean;
  lensKit: string[];
  art?: string;
  framesSinceBattery?: number;
}

export interface CameraCatalogItem {
  name: string;
  group: string;
  art: string;
  mount?: string;
}

export interface FilmCatalogItem {
  name: string;
  iso: number;
  process: string;
  art: string;
}

export interface FilmProfile {
  stock: string;
  iso: number;
  process: string;
  look: string;
  latitude: string;
  quirk: string;
  tip: string;
}

export interface GuideArticle {
  id: string;
  title: string;
  keywords: string;
  lines: string[];
}

export type PhotoWalkPrompt = [string, string];

export interface PhotoItem {
  id: string;
  ownerId: string;
  ownerLabel: string;
  name: string;
  dataUrl: string;
  addedAt: string;
  label: 'keep' | 'edit' | 'cull' | 'none';
  select: boolean;
  caption?: string;
}

export interface ChemistryBatch {
  id: string;
  name: string;
  process: 'B&W' | 'C-41' | 'E-6' | 'ECN-2';
  mixedDate: string;
  expiryDate: string;
  rollsProcessed: number;
  capacityRolls: number;
  notes: string;
}

export interface ShipmentRecord {
  id: string;
  labName: string;
  carrier: string;
  trackingNumber: string;
  rollIds: string[];
  sentDate: string;
  status: 'in_transit' | 'delivered' | 'returned';
}

export type HeaderSubstrateKind =
  | 'enamel'
  | 'chrome'
  | 'brass'
  | 'titanium'
  | 'brassed_lacquer'
  | 'anodized'
  | 'selenium_cell'
  | 'knurled_dial'
  | 'oxidized_aluminium'
  | 'brushed_champagne';

export type DockSubstrateKind =
  | 'metallic_paint'
  | 'vulcanite'
  | 'anodized'
  | 'piano_lacquer'
  | 'bakelite'
  | 'knurled_metal'
  | 'oxidized_alloy'
  | 'usm_ribbed_grip';

export type StudioLightKind =
  | 'daylight'
  | 'northlight'
  | 'meter_dim'
  | 'bench_lamp'
  | 'overcast'
  | 'golden'
  | 'cool_studio';

export type HardwareUiProfile =
  | 'classic_chrome'
  | 'eos_electronic'
  | 'retina_meter'
  | 'mercury_rotary'
  | 'knurled_knobs'
  | 'brassed_rangefinder'
  | 'titanium_precision';

export interface ThemeSpec {
  id: string;
  name: string;
  subtitle: string;
  dockHex: string;
  headerHex: string;
  paperHex: string;
  accentHex: string;
  highlightHex: string;
  headerSubstrate?: HeaderSubstrateKind;
  dockSubstrate?: DockSubstrateKind;
  defaultGlass?: 'crown' | 'float' | 'flint' | 'sapphire';
  defaultChamfer?: 'glossy' | 'satin' | 'matte';
  defaultArCoating?: boolean;
  studioLight?: StudioLightKind;
  hardwareProfile?: HardwareUiProfile;
  opticsBadge?: string;
}

export interface MeterSeed {
  token: number;
  cameraName: string;
  ei: number;
  stock?: string;
  lens?: string;
  rollId?: string;
}

export type DockTab = 'today' | 'meter' | 'rolls' | 'lab' | 'gallery';

export interface CatalogBundle {
  cameras: CameraCatalogItem[];
  films: FilmCatalogItem[];
  profiles: FilmProfile[];
  lenses: string[];
  guide: GuideArticle[];
  walks: PhotoWalkPrompt[];
}
