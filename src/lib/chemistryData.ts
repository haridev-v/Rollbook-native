export interface RecipeStage {
  name: string;
  seconds: number;
  tempC: number;
  agitation: string;
  agitationIntervalSec: number;
}

export interface DevRecipe {
  id: string;
  stock: string;
  process: 'B&W' | 'C-41' | 'E-6' | 'ECN-2';
  developer: string;
  dilution: string;
  ei: number;
  tempC: number;
  source: string;
  stages: RecipeStage[];
}

const ILFORD_FINISHING: RecipeStage[] = [
  {
    name: 'Stop (ILFOSTOP 1+19)',
    seconds: 10,
    tempC: 20,
    agitation: 'Continuous gentle agitation for 10 s (18–24 °C).',
    agitationIntervalSec: 0,
  },
  {
    name: 'Fix (ILFORD Rapid Fixer 1+4)',
    seconds: 300,
    tempC: 20,
    agitation: '4 inversions in first 10 s, then 4 inversions every minute.',
    agitationIntervalSec: 60,
  },
  {
    name: 'Wash 1 (5 inversions)',
    seconds: 30,
    tempC: 20,
    agitation: 'Fill with water within ±5 °C of developer, invert 5 times, drain.',
    agitationIntervalSec: 0,
  },
  {
    name: 'Wash 2 (10 inversions)',
    seconds: 45,
    tempC: 20,
    agitation: 'Refill within ±5 °C, invert 10 times, drain.',
    agitationIntervalSec: 0,
  },
  {
    name: 'Wash 3 (20 inversions)',
    seconds: 75,
    tempC: 20,
    agitation: 'Refill within ±5 °C, invert 20 times, drain.',
    agitationIntervalSec: 0,
  },
  {
    name: 'Final Rinse (ILFOTOL 1+200)',
    seconds: 60,
    tempC: 20,
    agitation: '5 mL/L wetting agent; gentle agitation only to avoid foam.',
    agitationIntervalSec: 0,
  },
];

const KODAK_BW_FINISHING: RecipeStage[] = [
  {
    name: 'Stop (Indicator Stop Bath)',
    seconds: 30,
    tempC: 20,
    agitation: 'Continuous agitation for 30 s (18–24 °C).',
    agitationIntervalSec: 0,
  },
  {
    name: 'Fix (Kodak Rapid Fixer)',
    seconds: 240,
    tempC: 20,
    agitation: 'Vigorous agitation 5 s every 30 s (verify clearing time).',
    agitationIntervalSec: 30,
  },
  {
    name: 'Wash (Running Water)',
    seconds: 600,
    tempC: 20,
    agitation: '10 min running water at 18–24 °C.',
    agitationIntervalSec: 0,
  },
  {
    name: 'Final Rinse (Photo-Flo 200)',
    seconds: 30,
    tempC: 20,
    agitation: 'Gentle agitation 30 s in 1+200 dilution; do not rinse afterward.',
    agitationIntervalSec: 0,
  },
];

export const DEV_RECIPES: DevRecipe[] = [
  {
    id: 'hp5_id11_stock_400',
    stock: 'Ilford HP5 Plus 400',
    process: 'B&W',
    developer: 'ID-11 / D-76',
    dilution: 'Stock',
    ei: 400,
    tempC: 20,
    source: 'HARMAN / ILFORD HP5 PLUS Technical Information (Nov 2018, p.3)',
    stages: [
      {
        name: 'Develop (ID-11 / D-76 Stock)',
        seconds: 450,
        tempC: 20,
        agitation: '4 inversions in first 10 s, then 4 inversions at the start of every minute.',
        agitationIntervalSec: 60,
      },
      ...ILFORD_FINISHING,
    ],
  },
  {
    id: 'hp5_id11_1to1_400',
    stock: 'Ilford HP5 Plus 400',
    process: 'B&W',
    developer: 'ID-11 / D-76',
    dilution: '1+1',
    ei: 400,
    tempC: 20,
    source: 'HARMAN / ILFORD HP5 PLUS Technical Information (Nov 2018, p.3)',
    stages: [
      {
        name: 'Develop (ID-11 / D-76 1+1)',
        seconds: 780,
        tempC: 20,
        agitation: '4 inversions in first 10 s, then 4 inversions every minute.',
        agitationIntervalSec: 60,
      },
      ...ILFORD_FINISHING,
    ],
  },
  {
    id: 'hp5_ddx_1to4_1600',
    stock: 'Ilford HP5 Plus 400 (Push +2)',
    process: 'B&W',
    developer: 'ILFOTEC DD-X',
    dilution: '1+4',
    ei: 1600,
    tempC: 20,
    source: 'HARMAN / ILFORD ILFOTEC DD-X Technical Information',
    stages: [
      {
        name: 'Develop (ILFOTEC DD-X 1+4)',
        seconds: 780,
        tempC: 20,
        agitation: '4 inversions in first 10 s, then 4 inversions every minute.',
        agitationIntervalSec: 60,
      },
      ...ILFORD_FINISHING,
    ],
  },
  {
    id: 'fp4_id11_1to1_125',
    stock: 'Ilford FP4 Plus 125',
    process: 'B&W',
    developer: 'ID-11 / D-76',
    dilution: '1+1',
    ei: 125,
    tempC: 20,
    source: 'HARMAN / ILFORD FP4 PLUS Technical Information',
    stages: [
      {
        name: 'Develop (ID-11 / D-76 1+1)',
        seconds: 660,
        tempC: 20,
        agitation: '4 inversions in first 10 s, then 4 inversions every minute.',
        agitationIntervalSec: 60,
      },
      ...ILFORD_FINISHING,
    ],
  },
  {
    id: 'delta400_ddx_1to4_400',
    stock: 'Ilford Delta 400',
    process: 'B&W',
    developer: 'ILFOTEC DD-X',
    dilution: '1+4',
    ei: 400,
    tempC: 20,
    source: 'HARMAN / ILFORD DELTA 400 Technical Information',
    stages: [
      {
        name: 'Develop (ILFOTEC DD-X 1+4)',
        seconds: 480,
        tempC: 20,
        agitation: '4 inversions in first 10 s, then 4 inversions every minute.',
        agitationIntervalSec: 60,
      },
      ...ILFORD_FINISHING,
    ],
  },
  {
    id: 'trix_d76_stock_400',
    stock: 'Kodak Tri-X 400',
    process: 'B&W',
    developer: 'Kodak D-76',
    dilution: 'Stock',
    ei: 400,
    tempC: 20,
    source: 'Kodak Alaris F-4017 (Small-tank 20 °C)',
    stages: [
      {
        name: 'Develop (Kodak D-76 Stock)',
        seconds: 405,
        tempC: 20,
        agitation: 'Initial 5–7 inversions in 5 s, then 5 s every 30 s.',
        agitationIntervalSec: 30,
      },
      ...KODAK_BW_FINISHING,
    ],
  },
  {
    id: 'tmax400_hc110b_400',
    stock: 'Kodak T-Max 400',
    process: 'B&W',
    developer: 'Kodak HC-110',
    dilution: 'Dilution B (1+31)',
    ei: 400,
    tempC: 20,
    source: 'Kodak Alaris F-4043 (Small-tank 20 °C)',
    stages: [
      {
        name: 'Develop (HC-110 Dilution B)',
        seconds: 360,
        tempC: 20,
        agitation: '5–7 inversions in first 5 s, then 5 s every 30 s.',
        agitationIntervalSec: 30,
      },
      ...KODAK_BW_FINISHING,
    ],
  },
  {
    id: 'cinestill_cs41_standard',
    stock: 'All C-41 Color Negative Films',
    process: 'C-41',
    developer: 'CineStill Cs41 2-Bath',
    dilution: 'Working Solution',
    ei: 400,
    tempC: 39,
    source: 'CineStill Cs41 Quart Kit Instructions (102 °F / 39 °C)',
    stages: [
      {
        name: 'Pre-soak (Warm Water)',
        seconds: 60,
        tempC: 39,
        agitation: 'Bring tank and film to 39 °C; invert occasionally, drain completely.',
        agitationIntervalSec: 0,
      },
      {
        name: 'Color Developer',
        seconds: 210,
        tempC: 39,
        agitation: 'Continuous gentle agitation first 10 s, then 4 inversions every 30 s.',
        agitationIntervalSec: 30,
      },
      {
        name: 'Blix (Bleach + Fix)',
        seconds: 480,
        tempC: 39,
        agitation: 'Agitate first 10 s, burp tank lid, then 4 inversions every 30 s.',
        agitationIntervalSec: 30,
      },
      {
        name: 'Wash (Warm Water)',
        seconds: 180,
        tempC: 35,
        agitation: '7 water changes or 3 min running warm water (35–39 °C).',
        agitationIntervalSec: 0,
      },
      {
        name: 'Stabilizer',
        seconds: 60,
        tempC: 24,
        agitation: 'Gentle agitation for 15 s, let stand 45 s; hang to dry without rinsing.',
        agitationIntervalSec: 0,
      },
    ],
  },
  {
    id: 'bellini_e6_standard',
    stock: 'All E-6 Color Slide / Reversal Films',
    process: 'E-6',
    developer: 'BelliniFoto E-6 6-Bath',
    dilution: 'Working Solution',
    ei: 100,
    tempC: 38,
    source: 'BelliniFoto E-6 1L Kit Schedule (38.0 °C ±0.3 °C)',
    stages: [
      {
        name: 'First Developer (FD)',
        seconds: 360,
        tempC: 38,
        agitation: 'Continuous first 15 s, then 2 inversions every 15 s. Maintain 38.0 °C.',
        agitationIntervalSec: 15,
      },
      {
        name: 'Wash 1',
        seconds: 120,
        tempC: 38,
        agitation: 'Running water or 4 full tank changes at 38 °C.',
        agitationIntervalSec: 0,
      },
      {
        name: 'Color Developer (CD)',
        seconds: 360,
        tempC: 38,
        agitation: 'Continuous first 15 s, then 2 inversions every 15 s.',
        agitationIntervalSec: 15,
      },
      {
        name: 'Bleach',
        seconds: 360,
        tempC: 38,
        agitation: 'Continuous first 15 s, then 4 inversions every 30 s.',
        agitationIntervalSec: 30,
      },
      {
        name: 'Fixer',
        seconds: 240,
        tempC: 38,
        agitation: '4 inversions every 30 s.',
        agitationIntervalSec: 30,
      },
      {
        name: 'Final Wash & Stabilizer',
        seconds: 240,
        tempC: 35,
        agitation: '3 min wash followed by 1 min stabilizer bath.',
        agitationIntervalSec: 0,
      },
    ],
  },
  {
    id: 'ecn2_standard',
    stock: 'Kodak Vision3 / Motion Picture (ECN-2)',
    process: 'ECN-2',
    developer: 'CD-3 ECN-2 Kit',
    dilution: 'Working Solution',
    ei: 500,
    tempC: 41.1,
    source: 'Kodak H-24 / Home Tank ECN-2 Schedule (41.1 °C)',
    stages: [
      {
        name: 'Remjet Pre-bath (Alkaline)',
        seconds: 60,
        tempC: 38,
        agitation: 'Shake vigorously 10 s, soak 50 s, rinse vigorously with warm water until clear.',
        agitationIntervalSec: 0,
      },
      {
        name: 'ECN-2 Developer (CD-3)',
        seconds: 180,
        tempC: 41.1,
        agitation: 'Strict 41.1 °C; agitate continuously first 15 s, then 4 inversions every 30 s.',
        agitationIntervalSec: 30,
      },
      {
        name: 'Stop Bath',
        seconds: 30,
        tempC: 38,
        agitation: 'Continuous agitation 30 s.',
        agitationIntervalSec: 0,
      },
      {
        name: 'Bleach (Ferricyanide / UL)',
        seconds: 180,
        tempC: 38,
        agitation: '4 inversions every 30 s.',
        agitationIntervalSec: 30,
      },
      {
        name: 'Fixer & Final Wash',
        seconds: 300,
        tempC: 38,
        agitation: '3 min fixer + 2 min warm wash; gently wipe residual remjet with wet microfiber.',
        agitationIntervalSec: 30,
      },
    ],
  },
];
