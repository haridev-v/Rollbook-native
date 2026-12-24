export type StorageTier = 'refrigerate' | 'cold_prompt' | 'cool_dry';

export interface FilmStorageGuidance {
  manufacturer: string;
  tier: StorageTier;
  /** Concise single-line label for shelf cards and carousel */
  summary: string;
  /** Full manufacturer datasheet handling & warm-up recommendation */
  detail: string;
}

interface StorageRule {
  match: string[];
  guidance: FilmStorageGuidance;
}

/**
 * Manufacturer-recommended unexposed / shelf film storage guidance derived from
 * published technical datasheets (Kodak Alaris, Eastman Kodak, Harman/Ilford,
 * Fujifilm, Foma Bohemia, CineStill, Lomography, Adox, Rollei/Maco, Ferrania,
 * ORWO, Film Washi, Leica, SantaColor/Flic Film).
 */
const STORAGE_RULES: StorageRule[] = [
  // --- Kodak Professional Color Negative (Portra / Ektar) ---
  {
    match: ['portra 160', 'portra 400', 'portra 800', 'ektar 100'],
    guidance: {
      manufacturer: 'Kodak Alaris',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Warm 1–1.5 h sealed',
      detail:
        'Kodak datasheet: store unexposed rolls in original sealed package at 13 °C (55 °F) or lower (freeze at −18 °C for extended keeping). Allow 1–1.5 hours to reach room temperature before opening to prevent condensation.',
    },
  },
  // --- Kodak Ektachrome E-6 Slide ---
  {
    match: ['ektachrome e100', 'ektachrome 100d'],
    guidance: {
      manufacturer: 'Kodak Alaris',
      tier: 'cold_prompt',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Process promptly',
      detail:
        'Kodak E-6 datasheet: refrigerate sealed at 13 °C (55 °F) or lower and warm 1.5 h before opening. Protect from heat and humidity; process promptly after exposure to preserve colour balance.',
    },
  },
  // --- Kodak Consumer C-41 (Gold / UltraMax / ColorPlus) ---
  {
    match: ['gold 200', 'ultramax 400', 'colorplus 200', 'proimage 100'],
    guidance: {
      manufacturer: 'Kodak Alaris',
      tier: 'cool_dry',
      summary: 'Cool & dry ≤ 21 °C (70 °F) · Fridge ≤ 13 °C long-term',
      detail:
        'Kodak datasheet: store in a cool, dry place at 21 °C (70 °F) or lower in original sealed canister. Refrigerate at ≤ 13 °C for extended storage and warm sealed 1 h before loading.',
    },
  },
  // --- Kodak Vision3 & Eastman Motion Picture ---
  {
    match: ['vision3 50d', 'vision3 250d', 'vision3 200t', 'vision3 500t'],
    guidance: {
      manufacturer: 'Eastman Kodak',
      tier: 'cold_prompt',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · 50–60% RH · ECN-2',
      detail:
        'Eastman motion-picture datasheet: store unexposed stock at 13 °C (55 °F) or lower (50–60% RH); freeze ≤ −18 °C for >6 months. Warm sealed before opening and develop promptly after shooting.',
    },
  },
  {
    match: ['double-x', '5222'],
    guidance: {
      manufacturer: 'Eastman Kodak',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · 50–60% RH',
      detail:
        'Eastman 5222 datasheet: store unexposed film at 13 °C (55 °F) or lower at 50–60% relative humidity; allow sealed canister to warm to ambient temperature before loading.',
    },
  },
  // --- Kodak B&W (Tri-X / T-Max) ---
  {
    match: ['tri-x', 't-max 100', 't-max 400', 'tmax'],
    guidance: {
      manufacturer: 'Kodak Alaris',
      tier: 'cool_dry',
      summary: 'Cool & dry ≤ 21 °C (70 °F) · ≤ 50% RH',
      detail:
        'Kodak B&W datasheet: store unexposed rolls at 21 °C (70 °F) or lower in original sealed packaging (≤ 50% RH). Refrigerate ≤ 13 °C for long-term storage and warm 1 h sealed before opening.',
    },
  },
  // --- Ilford Pan F Plus 50 (notorious latent-image decay) ---
  {
    match: ['pan f plus'],
    guidance: {
      manufacturer: 'Ilford / Harman',
      tier: 'cold_prompt',
      summary: 'Cool ≤ 20 °C (68 °F) · Develop within 3 months',
      detail:
        'Ilford Pan F Plus datasheet: store unexposed stock in cool, dry conditions ≤ 20 °C (refrigerate ≤ 10 °C long-term). Exposed Pan F Plus suffers latent-image decay—develop as soon as practical.',
    },
  },
  // --- Ilford Delta 3200 (high-speed cosmic-ray / fog sensitive) ---
  {
    match: ['delta 3200'],
    guidance: {
      manufacturer: 'Ilford / Harman',
      tier: 'cold_prompt',
      summary: 'Refrigerate ≤ 10 °C (50 °F) · Avoid X-rays · Shoot fresh',
      detail:
        'Ilford Delta 3200 datasheet: high-speed emulsion gains base fog rapidly—refrigerate sealed at ≤ 10 °C (50 °F), request hand-inspection at airports, and process promptly after exposure.',
    },
  },
  // --- Ilford SFX 200 (extended red sensitivity) ---
  {
    match: ['sfx 200'],
    guidance: {
      manufacturer: 'Ilford / Harman',
      tier: 'refrigerate',
      summary: 'Cool & dry ≤ 20 °C (68 °F) · Load in subdued light',
      detail:
        'Ilford SFX 200 datasheet: store cool and dry at ≤ 20 °C (68 °F) away from heat; refrigerate for long-term keeping and load in subdued light to protect extended red sensitivity.',
    },
  },
  // --- Ilford Standard B&W & XP2 & Kentmere ---
  {
    match: [
      'hp5 plus',
      'fp4 plus',
      'delta 100',
      'delta 400',
      'xp2 super',
      'kentmere pan 100',
      'kentmere pan 200',
      'kentmere pan 400',
    ],
    guidance: {
      manufacturer: 'Ilford / Harman',
      tier: 'cool_dry',
      summary: 'Cool & dry ≤ 20 °C (68 °F) · Original sealed pack',
      detail:
        'Harman Technology datasheet: store unexposed film in a cool, dry place at 20 °C (68 °F) or lower in original packaging, away from heat and chemical fumes. Refrigerate ≤ 10 °C for long-term storage.',
    },
  },
  // --- Harman Phoenix / Redscale / Switch Azure ---
  {
    match: ['harman phoenix', 'harman redscale', 'harman switch'],
    guidance: {
      manufacturer: 'Harman Technology',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Warm 1 h sealed',
      detail:
        'Harman experimental C-41 guidance: store sealed in cool, dry conditions or refrigerate at ≤ 13 °C (55 °F) to preserve colour balance; allow sealed cassette to reach room temperature before loading.',
    },
  },
  // --- Fujifilm E-6 Slide (Velvia / Provia) ---
  {
    match: ['velvia 50', 'velvia 100', 'provia 100f'],
    guidance: {
      manufacturer: 'Fujifilm',
      tier: 'cold_prompt',
      summary: 'Refrigerate ≤ 15 °C (59 °F) · Warm 1.5 h sealed',
      detail:
        'Fujifilm Professional datasheet: store unexposed slide film at 15 °C (59 °F) or lower (≤ 0 °C for long-term). Allow sealed pack to warm 1.5 h before opening and process promptly after shooting.',
    },
  },
  // --- Fujifilm Neopan Acros II ---
  {
    match: ['acros ii', 'neopan acros'],
    guidance: {
      manufacturer: 'Fujifilm',
      tier: 'cool_dry',
      summary: 'Cool & dry ≤ 15 °C (59 °F) · Refrigerate long-term',
      detail:
        'Fujifilm Neopan 100 Acros II datasheet: store sealed at 15 °C (59 °F) or lower in dry conditions; warm to room temperature in original pack before loading.',
    },
  },
  // --- Fujifilm Consumer C-41 (200 / 400 / Superia) ---
  {
    match: ['fujifilm 200', 'fujifilm 400', 'superia', 'fujicolor'],
    guidance: {
      manufacturer: 'Fujifilm',
      tier: 'cool_dry',
      summary: 'Cool & dry ≤ 20 °C (68 °F) · Fridge ≤ 15 °C long-term',
      detail:
        'Fujifilm datasheet: keep unexposed film cool, dry, and out of direct sunlight (≤ 20 °C / 68 °F); refrigerate ≤ 15 °C for extended storage and warm sealed before opening.',
    },
  },
  // --- CineStill (50D / 400D / 800T — remjet removed motion-picture stock) ---
  {
    match: ['cinestill 800t'],
    guidance: {
      manufacturer: 'CineStill',
      tier: 'cold_prompt',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Avoid X-rays · Develop soon',
      detail:
        'CineStill 800T guidance: remjet-removed high-speed motion stock—keep refrigerated ≤ 13 °C (55 °F) until 1 h before loading, avoid airport X-ray/CT scanners, and process promptly after shooting.',
    },
  },
  {
    match: ['cinestill 50d', 'cinestill 400d'],
    guidance: {
      manufacturer: 'CineStill',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Warm 1 h sealed',
      detail:
        'CineStill datasheet: store sealed at 13 °C (55 °F) or cooler (freeze for long-term keeping). Warm sealed canister to room temperature before opening and load in subdued light.',
    },
  },
  // --- Foma Bohemia (Fomapan / Foma Ortho) ---
  {
    match: ['fomapan', 'foma ortho', 'retropan'],
    guidance: {
      manufacturer: 'Foma Bohemia',
      tier: 'cool_dry',
      summary: '5–25 °C (41–77 °F) · 40–60% RH · Dry dark storage',
      detail:
        'Foma Bohemia technical sheet: store unexposed rolls in original unopened packaging at 5–25 °C and 40–60% relative humidity, away from heat sources and chemical vapours.',
    },
  },
  // --- Lomography Color Negative & LomoChrome ---
  {
    match: ['lomochrome', 'lomography color negative 800'],
    guidance: {
      manufacturer: 'Lomography',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Warm 1 h sealed',
      detail:
        'Lomography guidance: refrigerate sealed at ≤ 13 °C (55 °F) to keep colour shifts consistent and reduce base fog; warm sealed canister to ambient temperature before loading.',
    },
  },
  {
    match: ['lomography color negative 100', 'lomography color negative 400'],
    guidance: {
      manufacturer: 'Lomography',
      tier: 'cool_dry',
      summary: 'Cool & dry ≤ 20 °C (68 °F) · Fridge ≤ 13 °C long-term',
      detail:
        'Lomography guidance: store cool, dry, and away from heat at ≤ 20 °C (68 °F); refrigerate sealed for extended shelf life and allow 1 h warm-up before loading.',
    },
  },
  // --- Rollei / Maco (Infrared / Retro 80S / 400S) ---
  {
    match: ['rollei infrared'],
    guidance: {
      manufacturer: 'Rollei / Maco',
      tier: 'cold_prompt',
      summary: 'Refrigerate ≤ 10 °C (50 °F) · Load in total darkness/shade',
      detail:
        'Rollei Infrared datasheet: store sealed at 8–10 °C (46–50 °F) to protect IR sensitivity; warm sealed 1 h and load/unload in subdued light or complete darkness.',
    },
  },
  {
    match: ['rollei retro'],
    guidance: {
      manufacturer: 'Rollei / Maco',
      tier: 'refrigerate',
      summary: 'Cool 8–15 °C (46–59 °F) · Load in subdued light',
      detail:
        'Rollei Retro datasheet: clear polyester base—store sealed at 8–15 °C and load/unload in subdued light to prevent light piping into the canister.',
    },
  },
  // --- Adox (CHS 100 II / CMS 20 II) ---
  {
    match: ['adox chs', 'adox cms'],
    guidance: {
      manufacturer: 'ADOX',
      tier: 'refrigerate',
      summary: 'Cool & dry ≤ 15 °C (59 °F) · 40–55% RH',
      detail:
        'ADOX datasheet: store unexposed stock in original sealed container at ≤ 15 °C (59 °F) and 40–55% RH; refrigerate for long-term archiving and warm sealed before loading.',
    },
  },
  // --- Film Ferrania (P30 / Orto) ---
  {
    match: ['ferrania p30', 'ferrania orto'],
    guidance: {
      manufacturer: 'Film Ferrania',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 15 °C (59 °F) · Dry & away from heat',
      detail:
        'Film Ferrania datasheet: high-silver cinema emulsion—keep cool and dry ≤ 15 °C (59 °F) in sealed canister, warm 1 h before loading, and develop soon after exposure.',
    },
  },
  // --- ORWO (UN54 / N74 Plus) ---
  {
    match: ['orwo un54', 'orwo n74'],
    guidance: {
      manufacturer: 'ORWO / Wolfen',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · 50% RH',
      detail:
        'ORWO FilmoTec datasheet: store unexposed cinema stock at ≤ 13 °C (55 °F) and ~50% RH; warm sealed canister before opening.',
    },
  },
  // --- Film Washi (S / D) ---
  {
    match: ['film washi'],
    guidance: {
      manufacturer: 'Film Washi',
      tier: 'refrigerate',
      summary: 'Cool & dry ≤ 15 °C (59 °F) · Load in subdued light',
      detail:
        'Film Washi guidance: specialty polyester/sound-recording emulsion—store cool and dry ≤ 15 °C (59 °F) and load/unload in subdued light to prevent light piping.',
    },
  },
  // --- SantaColor 100 & Flic Film Elektra 100 (Aerocolor IV) ---
  {
    match: ['santacolor 100', 'elektra 100'],
    guidance: {
      manufacturer: 'Aerocolor / Re-spool',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Load in subdued light',
      detail:
        'Kodak Aerocolor IV base guidance: store sealed ≤ 13 °C (55 °F); clear Estar base can pipe light, so always load and unload in dim shade.',
    },
  },
  // --- Leica Monopan 50 ---
  {
    match: ['leica monopan'],
    guidance: {
      manufacturer: 'Leica',
      tier: 'cool_dry',
      summary: 'Cool & dry ≤ 20 °C (68 °F) · Fridge ≤ 13 °C long-term',
      detail:
        'Leica Monopan 50 guidance: store sealed in cool, dry conditions at ≤ 20 °C (68 °F); refrigerate ≤ 13 °C for extended storage and warm 1 h sealed before loading.',
    },
  },
];

function normStock(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Resolves authoritative manufacturer storage guidance for any film stock.
 * Falls back cleanly by process and ISO for custom/unlisted stocks.
 */
export function getFilmStorageGuidance(
  stock: string,
  process?: string,
  iso?: number,
): FilmStorageGuidance {
  const n = normStock(stock);
  for (const rule of STORAGE_RULES) {
    if (rule.match.some((m) => n.includes(m))) {
      return rule.guidance;
    }
  }

  const proc = (process || '').toUpperCase();
  const speed = iso ?? 400;

  if (proc === 'E-6' || proc === 'ECN-2') {
    return {
      manufacturer: 'Manufacturer guidance',
      tier: 'cold_prompt',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Warm 1.5 h sealed · Process soon',
      detail:
        'Slide and motion-picture stocks are heat-sensitive: refrigerate sealed at ≤ 13 °C (55 °F), warm 1.5 h before opening to avoid condensation, and process promptly after exposure.',
    };
  }
  if (speed >= 800) {
    return {
      manufacturer: 'Manufacturer guidance',
      tier: 'cold_prompt',
      summary: 'Refrigerate ≤ 10 °C (50 °F) · Avoid X-rays · Shoot fresh',
      detail:
        'High-speed film (ISO 800+) accumulates background fog quickly: refrigerate sealed at ≤ 10 °C (50 °F), request hand-inspection at security checkpoints, and develop promptly.',
    };
  }
  if (proc === 'C-41') {
    return {
      manufacturer: 'Manufacturer guidance',
      tier: 'refrigerate',
      summary: 'Refrigerate ≤ 13 °C (55 °F) · Warm 1 h sealed',
      detail:
        'Store colour negative film in its original sealed canister at ≤ 13 °C (55 °F) for best colour stability (or cool & dry ≤ 20 °C short-term). Warm sealed 1 h before loading.',
    };
  }
  return {
    manufacturer: 'Manufacturer guidance',
    tier: 'cool_dry',
    summary: 'Cool & dry ≤ 20 °C (68 °F) · ≤ 50% RH · Sealed',
    detail:
      'Store black-and-white film cool and dry at ≤ 20 °C (68 °F) and ≤ 50% relative humidity in its original sealed package; refrigerate ≤ 13 °C for extended keeping.',
  };
}
