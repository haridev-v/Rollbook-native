import React, { useEffect, useRef, useState } from 'react';
import { tiltSensorHub } from '../lib/tiltSensorHub';

export type ShutterButtonModel =
  | 'leica_vintage'
  | 'sony_modern'
  | 'canon_modern'
  | 'nikon_modern';

/**
 * Classifies any camera body into its authentic top-plate shutter & ergonomic hand-grip architecture:
 * - leica_vintage: Classic flat all-metal top plate (no front hand grip) -> Photorealistic mirror-chrome
 *                  shutter button + spaced adjacent circular exposure-counter dial with live rotating count
 * - sony_modern:   Monolithic sculpted Sony Alpha arch crown (nose dial + OFF/ON tab collar + starburst plunger + C2/C1)
 * - canon_modern:  Monolithic sculpted Canon EOS / Minolta SLR arch crown (domed oval plunger + 14-tooth Main Command Dial)
 * - nikon_modern:  Monolithic sculpted Nikon Z/D/F-modern arch crown (nose dial + OFF/ON U-trough lever + Red-Dot/ISO/± arc)
 */
export function resolveShutterButtonModel(
  cameraName?: string | null,
  isDigital = false,
): ShutterButtonModel {
  const n = (cameraName || '').toLowerCase().trim();
  if (!n) return isDigital ? 'canon_modern' : 'leica_vintage';

  if (
    n.includes('leica m') ||
    n.includes('leica q') ||
    n.includes('leica iii') ||
    n.includes('leica cl') ||
    n.includes('nikon zf') ||
    n.includes('nikon z fc') ||
    n.includes('fujifilm x-t') ||
    n.includes('fujifilm x-pro') ||
    n.includes('fujifilm x100') ||
    n.includes('fujifilm x-e')
  ) {
    return 'leica_vintage';
  }

  if (
    n.includes('sony') ||
    n.includes('leica sl') ||
    n.includes('hasselblad x1d') ||
    n.includes('hasselblad x2d') ||
    n.includes('om system') ||
    n.includes('om-d') ||
    n.includes('lumix')
  ) {
    return 'sony_modern';
  }

  if (
    n.includes('canon eos') ||
    n.includes('powershot') ||
    n.includes('dynax') ||
    n.includes('maxxum') ||
    (n.includes('minolta') &&
      (n.includes('alpha') || /\b(a7|a9|7000|9000|8000|7xi|9xi)\b/.test(n))) ||
    n.includes('ricoh gr')
  ) {
    return 'canon_modern';
  }

  if (
    /nikon\s+f(4|5|6|55|60|65|70|75|80|90|100)\b/.test(n) ||
    /nikon\s+d\d/.test(n) ||
    /nikon\s+z\d/.test(n) ||
    n.includes('pentax k-1') ||
    n.includes('pentax k-3') ||
    n.includes('pentax 645z') ||
    n.includes('fujifilm x-s') ||
    n.includes('fujifilm x-h') ||
    n.includes('fujifilm x-m5') ||
    n.includes('fujifilm gfx')
  ) {
    return 'nikon_modern';
  }

  return isDigital ? 'canon_modern' : 'leica_vintage';
}

export function cameraHasModernGrip(
  cameraName?: string | null,
  isDigital = false,
): boolean {
  return resolveShutterButtonModel(cameraName, isDigital) !== 'leica_vintage';
}

export type CameraPlateShape =
  | 'flat_deck'
  | 'kodak_retina'
  | 'leica_stadium'
  | 'slr_chamfer'
  | 'compact_capsule'
  | 'medium_format_box'
  | 'canon_eos_50e'
  | 'canon_eos_pro'
  | 'nikon_modern_slr'
  | 'sony_modern_slab';

/**
 * Maps any camera body in the catalog to its authentic top-plate planform silhouette (viewed from directly above):
 * - canon_eos_50e:     Iconic Canon EOS 50E / Elan II / EOS 30 / 300 / 500N / 650 (angled left wing + sculpted central flash/pentaprism brow + Canon grip)
 * - canon_eos_pro:     Canon EOS 1V / 3 / 5 / 5D / 6D / R-series & Minolta Dynax (full rounded organic left shoulder + broad arched prism + grip)
 * - nikon_modern_slr:  Nikon F4/F5/F6/F80/F100/D-series/Z-series, Pentax K-1/K-3, Fujifilm X-H/X-S (Giugiaro 45° front-left chamfer + trapezoidal prism brow + grip)
 * - sony_modern_slab:  Sony Alpha, Leica SL, Hasselblad X, OM-1/OM-D, Lumix S/G (crisp architectural rectangular slab + sculpted grip)
 * - leica_stadium:     Leica M2–M11, Zorki 4, FED 2, Voigtländer Bessa, Konica Hexar AF (iconic pill-end rounded stadium rangefinder)
 * - kodak_retina:      Kodak Retina Reflex III/IV/IIa/IIIc, Mercury II CX (symmetrical Stuttgart double-end taper)
 * - medium_format_box: Hasselblad 500/503, Rolleiflex/Rolleicord, Mamiya RB/RZ/645/C330/6/7, Bronica, Pentax 67/645, Contax 645, Yashica Mat, GW690
 * - compact_capsule:   Olympus XA/mju II/Trip/Pen, Contax T2/T3/G1/G2, Rollei 35, X100/X-Pro/X-E, Leica Q, Pentax 17, Ektar H35, Klasse, Ricoh, Electro 35
 * - slr_chamfer:       Nikon F/F2/F3/FM/FE/FA/Zf, Minolta XD-7/X-700/SRT, Pentax K1000/MX/ME/Spotmatic, Canon F-1/AE-1/A-1, Olympus OM-1/2/4, Fujifilm X-T
 */
export function resolveCameraPlateShape(
  cameraName?: string | null,
  isDigital = false,
): CameraPlateShape {
  const n = (cameraName || '').toLowerCase().trim();
  if (!n) return isDigital ? 'canon_eos_pro' : 'slr_chamfer';

  const grip = resolveShutterButtonModel(n, isDigital);

  // 1. Modern gripped camera top-plate silhouettes
  if (grip === 'canon_modern') {
    if (
      n.includes('eos 50') ||
      n.includes('elan ii') ||
      n.includes('eos 30') ||
      n.includes('eos 300') ||
      n.includes('eos 500') ||
      n.includes('eos 650') ||
      n.includes('eos 620') ||
      /\beos\s+10\b/.test(n)
    ) {
      return 'canon_eos_50e';
    }
    if (n.includes('powershot') || n.includes('ricoh gr')) {
      return 'sony_modern_slab';
    }
    return 'canon_eos_pro';
  }
  if (grip === 'nikon_modern') {
    return 'nikon_modern_slr';
  }
  if (grip === 'sony_modern') {
    return 'sony_modern_slab';
  }

  // 2. Medium-format architectural square-shouldered boxes & TLRs
  if (
    n.includes('hasselblad') ||
    n.includes('rolleiflex') ||
    n.includes('rolleicord') ||
    n.includes('yashica mat') ||
    n.includes('mamiya') ||
    n.includes('bronica') ||
    n.includes('pentax 67') ||
    n.includes('pentax 645') ||
    n.includes('contax 645') ||
    n.includes('gw690') ||
    n.includes('gfx')
  ) {
    return 'medium_format_box';
  }

  // 3. Kodak Retina Stuttgart tapered plates & Mercury II CX
  if (n.includes('retina') || n.includes('mercury')) {
    return 'kodak_retina';
  }

  // 4. Pill-end stadium rangefinders (Leica M, Zorki, FED, Bessa, Hexar AF)
  if (
    n.includes('leica m') ||
    n.includes('leica iii') ||
    n.includes('leica cl') ||
    n.includes('zorki') ||
    /\bfed\b/.test(n) ||
    n.includes('bessa') ||
    n.includes('hexar')
  ) {
    return 'leica_stadium';
  }

  // 5. Sleek pocketable capsules & compact rangefinders / half-frame
  if (
    n.includes('olympus xa') ||
    n.includes('mju') ||
    n.includes('trip 35') ||
    n.includes('35 rc') ||
    n.includes('pen ') ||
    n.includes('contax t') ||
    n.includes('contax g') ||
    n.includes('rollei 35') ||
    n.includes('x100') ||
    n.includes('x-pro') ||
    n.includes('x-e') ||
    n.includes('x-m5') ||
    n.includes('leica q') ||
    n.includes('pentax 17') ||
    n.includes('ektar h35') ||
    n.includes('klasse') ||
    n.includes('sure shot') ||
    n.includes('demi') ||
    n.includes('ricoh') ||
    n.includes('electro 35') ||
    n.includes('auto s2') ||
    n.includes('rx100') ||
    n.includes('zv-1') ||
    n.includes('nikonos') ||
    n.includes('minolta tc-1') ||
    n.includes('minolta cle') ||
    n.includes('hi-matic')
  ) {
    return 'compact_capsule';
  }

  // 6. Classic angular Japanese manual SLRs (Nikon F/FM2/FE/F3/Zf, Minolta XD-7/X-700/SRT, Canon AE-1/F-1, OM-1/2/4, Pentax K1000/MX/Spotmatic, Fujifilm X-T)
  return 'slr_chamfer';
}

/**
 * Returns true ONLY for cameras that authentically feature a top-plate glass LCD status display
 * (e.g. Canon EOS 50E/3/5/1V/30/300/500N/650/620/10, EOS 5D/6D/7D/80D/90D/R/R3/R5,
 * Nikon F5/F6/F80/F90X/F100/F65/F75, D500/D610/D750/D780/D810/D850/D7200/D7500, Z6/Z7/Z8/Z9,
 * Minolta Dynax 5/7, Pentax K-1/K-3/645, Contax 645, Fujifilm X-H/GFX-S/100, Hasselblad X2D, Leica SL2).
 * Excludes mechanical manual SLRs (Minolta XD-7, Nikon F/F2/F3/F4/FM2, Canon AE-1/F-1, Pentax K1000, OM-1),
 * entry DSLRs/mirrorless without top LCDs (EOS R6/R7/R8/RP/Rebel, Nikon Z5/Z50/D3500/D5600), and rangefinders.
 */
export function cameraHasTopLcdDisplay(
  cameraName?: string | null,
  isDigital = false,
): boolean {
  const n = (cameraName || '').toLowerCase().trim();
  if (!n) return false;

  // Canon EOS film SLRs (all have top-plate LCD) + pro/enthusiast EOS digital bodies with top LCD
  if (n.includes('canon') || n.includes('eos ') || n.includes('elan ii')) {
    if (
      n.includes('eos 50e') ||
      n.includes('elan ii') ||
      /\beos\s+(1v|3|5|10|30|50|300|300v|500n|620|650)\b/.test(n) ||
      /\beos\s+(5d|6d|7d|80d|90d)\b/.test(n) ||
      /\beos\s+(r|r3|r5)\b/.test(n)
    ) {
      // Exclude EOS R50 / R100 / R10 / R8 / R7 / R6 / RP explicitly
      if (/\beos\s+(r6|r7|r8|r10|r50|r100|rp)\b/.test(n)) return false;
      return true;
    }
    return false;
  }

  // Nikon AF SLRs (F5/F6/F65/F75/F80/F90X/F100 — excluding mechanical F4!), pro DSLRs & Z6/Z7/Z8/Z9
  if (n.includes('nikon')) {
    if (
      /\bnikon\s+f(5|6|65|75|80|90x?|100)\b/.test(n) ||
      /\bnikon\s+d(500|610|750|780|810|850|7200|7500)\b/.test(n) ||
      /\bnikon\s+z(6|7|8|9)\b/.test(n)
    ) {
      return true;
    }
    return false;
  }

  // Minolta Dynax / Maxxum AF SLRs (excluding mechanical XD-7 / X-700 / X-500 / SRT 101)
  if (n.includes('dynax') || n.includes('maxxum')) {
    return true;
  }

  // Pentax, Contax 645, Fujifilm X-H / GFX S/100, Hasselblad X2D, Leica SL2
  if (
    n.includes('pentax k-1') ||
    n.includes('pentax k-3') ||
    n.includes('pentax 645') ||
    n.includes('contax 645') ||
    n.includes('fujifilm x-h') ||
    n.includes('gfx 50s') ||
    n.includes('gfx 100') ||
    n.includes('hasselblad x2d') ||
    n.includes('leica sl2')
  ) {
    return true;
  }

  void isDigital;
  return false;
}

// User-supplied photorealistic mirror-chrome Leica M3 shutter & circular exposure dial assets
const VINTAGE_SHUTTER_SRC = '/assets/aistudio/1798148007627_69ca3cc9.png';
const VINTAGE_DIAL_SRC = '/assets/aistudio/1798148025617_6c8bac50.png';

interface VintageAssetCache {
  shutter: HTMLImageElement | null;
  dial: HTMLImageElement | null;
  listeners: Set<() => void>;
}

const vintageCache: VintageAssetCache = {
  shutter: null,
  dial: null,
  listeners: new Set(),
};

function ensureVintageAssetsLoaded(onReady: () => void): () => void {
  vintageCache.listeners.add(onReady);
  const notifyAll = () => {
    vintageCache.listeners.forEach((fn) => fn());
  };

  if (typeof Image !== 'undefined') {
    if (!vintageCache.shutter) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = notifyAll;
      img.src = VINTAGE_SHUTTER_SRC;
      vintageCache.shutter = img;
    }
    if (!vintageCache.dial) {
      const img = new Image();
      img.decoding = 'async';
      img.onload = notifyAll;
      img.src = VINTAGE_DIAL_SRC;
      vintageCache.dial = img;
    }
  }

  return () => {
    vintageCache.listeners.delete(onReady);
  };
}

/**
 * Renders the live rotating exposure-counter dial inside the exact inner glass aperture (r = 0.625 * R)
 * of the photorealistic chrome dial bezel PNG, matching its exact matte ivory enamel disc, etched ticks,
 * and glossy black 12:00 index triangle.
 */
function drawLiveExposureDialInner(
  ctx: CanvasRenderingContext2D,
  fcX: number,
  fcY: number,
  glassR: number,
  frameCount: number,
  tiltX: number,
  tiltY: number,
) {
  const activeCount = Math.max(0, Math.min(40, Math.round(frameCount)));
  const baseFive = Math.round(activeCount / 5) * 5;
  const fracOffset = (activeCount - baseFive) * 0.165;

  ctx.save();
  ctx.beginPath();
  ctx.arc(fcX, fcY, glassR, 0, Math.PI * 2);
  ctx.clip();

  // Warm matte ivory enamel backing matching the reference exposure dial
  const baseGrad = ctx.createRadialGradient(
    fcX - glassR * 0.18,
    fcY + glassR * 0.16,
    glassR * 0.08,
    fcX,
    fcY,
    glassR * 1.05,
  );
  baseGrad.addColorStop(0, '#ECECE7');
  baseGrad.addColorStop(0.75, '#DEDDD8');
  baseGrad.addColorStop(1, '#BEBCB6');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(fcX - glassR, fcY - glassR, glassR * 2, glassR * 2);

  // Subtle curved stepped wheel rim arc below the upper pointer shroud
  const wheelCx = fcX;
  const wheelCy = fcY + glassR * 1.18;
  const wheelRimR = glassR * 1.62;

  ctx.strokeStyle = 'rgba(72, 70, 66, 0.55)';
  ctx.lineWidth = Math.max(0.7, glassR * 0.036);
  ctx.beginPath();
  ctx.arc(wheelCx, wheelCy, wheelRimR, -Math.PI * 0.85, -Math.PI * 0.15);
  ctx.stroke();

  // Rotating etched ticks & engraved numbers
  const tickOuterR = wheelRimR - glassR * 0.04;
  ctx.strokeStyle = '#1D1E1E';
  ctx.lineCap = 'round';
  for (let step = -8; step <= 8; step++) {
    const fVal = baseFive + step;
    if (fVal < 0 || fVal > 42) continue;
    const angle = -Math.PI * 0.5 + (step * 0.165 - fracOffset);
    const isMajor = fVal % 5 === 0;
    const tickLen = isMajor ? glassR * 0.30 : glassR * 0.18;
    ctx.lineWidth = Math.max(0.8, glassR * (isMajor ? 0.072 : 0.052));
    const cA = Math.cos(angle);
    const sA = Math.sin(angle);
    ctx.beginPath();
    ctx.moveTo(wheelCx + cA * tickOuterR, wheelCy + sA * tickOuterR);
    ctx.lineTo(wheelCx + cA * (tickOuterR - tickLen), wheelCy + sA * (tickOuterR - tickLen));
    ctx.stroke();

    if (isMajor) {
      const textR = tickOuterR - glassR * 0.66;
      const tx = wheelCx + cA * textR;
      const ty = wheelCy + sA * textR;
      ctx.save();
      ctx.translate(tx, ty);
      ctx.rotate(angle + Math.PI * 0.5);
      ctx.fillStyle = '#1A1B1C';
      ctx.font = `600 ${Math.max(7, Math.round(glassR * 0.54))}px "Inter", "SF Pro Display", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(fVal), 0, 0);
      ctx.restore();
    }
  }

  // Glossy black inverted index pointer triangle at 12:00 matching the reference asset
  ctx.fillStyle = '#141517';
  ctx.beginPath();
  ctx.moveTo(fcX - glassR * 0.19, fcY - glassR * 1.03);
  ctx.lineTo(fcX + glassR * 0.19, fcY - glassR * 1.03);
  ctx.lineTo(fcX + glassR * 0.035, fcY - glassR * 0.43);
  ctx.lineTo(fcX - glassR * 0.035, fcY - glassR * 0.43);
  ctx.closePath();
  ctx.fill();

  // Inner bezel recess shadow & tilt-reactive crystal glass glint
  const recessShadow = ctx.createRadialGradient(
    fcX,
    fcY + glassR * 0.06,
    glassR * 0.68,
    fcX,
    fcY,
    glassR,
  );
  recessShadow.addColorStop(0, 'rgba(12, 14, 18, 0)');
  recessShadow.addColorStop(0.82, 'rgba(12, 14, 18, 0.18)');
  recessShadow.addColorStop(1, 'rgba(12, 14, 18, 0.48)');
  ctx.fillStyle = recessShadow;
  ctx.fillRect(fcX - glassR, fcY - glassR, glassR * 2, glassR * 2);

  const glintX = fcX - glassR * (0.28 + tiltX * 0.20);
  const glintY = fcY - glassR * (0.30 + tiltY * 0.16);
  const glintGrad = ctx.createRadialGradient(glintX, glintY, 0, glintX, glintY, glassR * 0.78);
  glintGrad.addColorStop(0, 'rgba(255, 255, 255, 0.44)');
  glintGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.12)');
  glintGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = glintGrad;
  ctx.fillRect(fcX - glassR, fcY - glassR, glassR * 2, glassR * 2);

  ctx.restore();
}

function drawVintageHardwareAssembly(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pressed: boolean,
  frameCount: number | undefined,
  tiltX: number,
  tiltY: number,
) {
  ctx.clearRect(0, 0, w, h);
  const halfH = Math.max(8, h * 0.5);

  // Generous satin top-plate breathing space between chrome shutter (LEFT) and chrome exposure dial (RIGHT)
  const sx = w * 0.5 - 0.56 * halfH;
  const sy = h * 0.5 + 0.02 * halfH;
  const shutterR = 0.82 * halfH;

  const fcX = w * 0.5 + 1.32 * halfH;
  const fcY = sy;
  const dialR = 0.56 * halfH;

  const drawChromeContactShadow = (cx: number, cy: number, r: number) => {
    ctx.save();
    const shGrad = ctx.createRadialGradient(
      cx + r * 0.07,
      cy + r * 0.10,
      r * 0.80,
      cx + r * 0.07,
      cy + r * 0.10,
      r * 1.15,
    );
    shGrad.addColorStop(0, 'rgba(12, 15, 20, 0.42)');
    shGrad.addColorStop(0.55, 'rgba(12, 15, 20, 0.22)');
    shGrad.addColorStop(1, 'rgba(12, 15, 20, 0)');
    ctx.fillStyle = shGrad;
    ctx.beginPath();
    ctx.arc(cx + r * 0.07, cy + r * 0.10, r * 1.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const drawTiltChromeSheen = (cx: number, cy: number, r: number, alpha: number) => {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();
    const shiftX = tiltX * r * 0.55;
    const shiftY = tiltY * r * 0.45;
    const sheen = ctx.createLinearGradient(
      cx - r * 1.1 + shiftX,
      cy - r * 0.9 + shiftY,
      cx + r * 1.1 + shiftX,
      cy + r * 0.9 + shiftY,
    );
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0)');
    sheen.addColorStop(0.36, `rgba(255, 255, 255, ${(alpha * 0.45).toFixed(3)})`);
    sheen.addColorStop(0.50, `rgba(255, 255, 255, ${alpha.toFixed(3)})`);
    sheen.addColorStop(0.64, `rgba(218, 228, 242, ${(alpha * 0.25).toFixed(3)})`);
    sheen.addColorStop(1, 'rgba(12, 16, 22, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  };

  // 1. Photorealistic chrome shutter surround + concentric lathe plunger
  drawChromeContactShadow(sx, sy, shutterR);
  const shutterImg = vintageCache.shutter;
  if (shutterImg && shutterImg.complete && shutterImg.naturalWidth > 0) {
    ctx.drawImage(shutterImg, sx - shutterR, sy - shutterR, shutterR * 2, shutterR * 2);
    drawTiltChromeSheen(sx, sy, shutterR, 0.22);
    if (pressed) {
      // Tactile plunger depression inside the chrome guard ring
      const pR = shutterR * 0.45;
      ctx.save();
      ctx.beginPath();
      ctx.arc(sx, sy, pR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = 'rgba(10, 12, 16, 0.30)';
      ctx.fillRect(sx - pR, sy - pR, pR * 2, pR * 2);
      const pressInner = ctx.createRadialGradient(sx, sy + pR * 0.14, pR * 0.2, sx, sy, pR);
      pressInner.addColorStop(0, 'rgba(0, 0, 0, 0.06)');
      pressInner.addColorStop(1, 'rgba(0, 0, 0, 0.42)');
      ctx.fillStyle = pressInner;
      ctx.fillRect(sx - pR, sy - pR, pR * 2, pR * 2);
      ctx.restore();
    }
  } else {
    // Immediate clean chrome placeholder while image decodes
    ctx.fillStyle = '#d4d8de';
    ctx.beginPath();
    ctx.arc(sx, sy, shutterR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#181a1c';
    ctx.beginPath();
    ctx.arc(sx, sy, shutterR * 0.50, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pressed ? '#aeb3ba' : '#e4e7ec';
    ctx.beginPath();
    ctx.arc(sx, sy, shutterR * 0.44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#101214';
    ctx.beginPath();
    ctx.arc(sx, sy, shutterR * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2. Photorealistic circular chrome exposure-counter dial bezel + live rotating count
  drawChromeContactShadow(fcX, fcY, dialR);
  const dialImg = vintageCache.dial;
  if (dialImg && dialImg.complete && dialImg.naturalWidth > 0) {
    ctx.drawImage(dialImg, fcX - dialR, fcY - dialR, dialR * 2, dialR * 2);
    if (typeof frameCount === 'number') {
      drawLiveExposureDialInner(ctx, fcX, fcY, dialR * 0.625, frameCount, tiltX, tiltY);
    }
    drawTiltChromeSheen(fcX, fcY, dialR, 0.20);
  } else {
    ctx.fillStyle = '#cfd4da';
    ctx.beginPath();
    ctx.arc(fcX, fcY, dialR, 0, Math.PI * 2);
    ctx.fill();
    if (typeof frameCount === 'number') {
      drawLiveExposureDialInner(ctx, fcX, fcY, dialR * 0.625, frameCount, tiltX, tiltY);
    }
  }
}

/**
 * Draws only crisp pantograph-engraved micro-legends (C2/C1 for Sony, ISO/± for Nikon)
 * directly over the milled metallic button caps rendered inside MachinedDeckCard's unified PBR shader.
 */
function drawBilletMicroLegends(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  model: ShutterButtonModel,
) {
  ctx.clearRect(0, 0, w, h);
  if (model !== 'sony_modern' && model !== 'nikon_modern') return;

  // This overlay box covers height = 44% of card H and width = 64% of card H (anchored top-right)
  const cardH = h / 0.44;
  const xFromDxR = (dxR: number) => w - dxR * cardH;
  const yFromV = (v: number) => v * cardH;

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const drawEtched = (text: string, x: number, y: number, fontPx: number) => {
    ctx.font = `700 ${Math.max(5.5, fontPx)}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.fillText(text, x + 0.6, y + 0.8);
    ctx.fillStyle = 'rgba(20, 24, 23, 0.82)';
    ctx.fillText(text, x, y);
  };

  if (model === 'sony_modern') {
    const fs = cardH * 0.032;
    drawEtched('C2', xFromDxR(0.458), yFromV(0.296), fs);
    drawEtched('C1', xFromDxR(0.278), yFromV(0.296), fs);
  } else if (model === 'nikon_modern') {
    drawEtched('ISO', xFromDxR(0.362), yFromV(0.304), cardH * 0.025);
    drawEtched('±', xFromDxR(0.248), yFromV(0.284), cardH * 0.031);
  }
  ctx.restore();
}

export interface HardwareShutterButtonProps {
  cameraName: string;
  isDigital?: boolean;
  frameCount?: number;
  onClick: () => void;
  onPressChange?: (pressed: boolean) => void;
  ariaLabel: string;
  title?: string;
  guideAnchorId?: string;
  widthPx?: number;
  heightPx?: number;
  className?: string;
}

export const HardwareShutterButton: React.FC<HardwareShutterButtonProps> = ({
  cameraName,
  isDigital = false,
  frameCount,
  onClick,
  onPressChange,
  ariaLabel,
  title,
  guideAnchorId,
  widthPx = 128,
  heightPx = 54,
  className = '',
}) => {
  const model = resolveShutterButtonModel(cameraName, isDigital);
  const isMonolithicGrip = model !== 'leica_vintage';
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [pressed, setPressed] = useState(false);

  const updatePressed = (next: boolean) => {
    setPressed(next);
    onPressChange?.(next);
  };

  useEffect(() => {
    const dstCanvas = canvasRef.current;
    const btn = buttonRef.current;
    if (!dstCanvas || !btn) return;
    const ctx2d = dstCanvas.getContext('2d');
    if (!ctx2d) return;

    if (isMonolithicGrip) {
      const renderLegends = () => {
        const rect = btn.getBoundingClientRect();
        if (rect.width < 4 || rect.height < 4) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const w = Math.max(32, Math.round(rect.width * dpr));
        const h = Math.max(24, Math.round(rect.height * dpr));
        if (dstCanvas.width !== w || dstCanvas.height !== h) {
          dstCanvas.width = w;
          dstCanvas.height = h;
        }
        drawBilletMicroLegends(ctx2d, w, h, model);
      };
      renderLegends();
      const ro = new ResizeObserver(renderLegends);
      ro.observe(btn);
      return () => ro.disconnect();
    }

    const releaseTilt = tiltSensorHub.acquire();
    let disposed = false;
    let rafId = 0;
    let lastTiltX = 99;
    let lastTiltY = 99;
    let lastKey = '';

    const draw = (ts: number, force: boolean) => {
      if (disposed) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const w = Math.max(48, Math.round(widthPx * dpr));
      const h = Math.max(24, Math.round(heightPx * dpr));

      const tilt = tiltSensorHub.read(ts, true);
      const moved = Math.abs(tilt.x - lastTiltX) > 0.007 || Math.abs(tilt.y - lastTiltY) > 0.007;
      const assetsReady = `${Boolean(vintageCache.shutter?.complete)}_${Boolean(vintageCache.dial?.complete)}`;
      const stateKey = `${model}_${pressed}_${w}_${h}_${frameCount ?? 'x'}_${assetsReady}`;
      if (!force && !moved && stateKey === lastKey) {
        return;
      }

      lastTiltX = tilt.x;
      lastTiltY = tilt.y;
      lastKey = stateKey;

      if (dstCanvas.width !== w || dstCanvas.height !== h) {
        dstCanvas.width = w;
        dstCanvas.height = h;
      }

      drawVintageHardwareAssembly(ctx2d, w, h, pressed, frameCount, tilt.x, tilt.y);
    };

    const unsubAssets = ensureVintageAssetsLoaded(() => draw(performance.now(), true));

    const loop = (ts: number) => {
      if (disposed) return;
      draw(ts, false);
      rafId = requestAnimationFrame(loop);
    };
    draw(performance.now(), true);
    rafId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      unsubAssets();
      releaseTilt();
    };
  }, [model, isMonolithicGrip, pressed, widthPx, heightPx, frameCount]);

  // For modern monolithic grips, this button aligns 1:1 with the sculpted top-right grip head (height 44%, width 64% of H)
  const buttonStyle: React.CSSProperties = isMonolithicGrip
    ? { height: '44%', aspectRatio: '64 / 44', width: 'auto' }
    : { width: widthPx, height: heightPx };

  // Physical hardware component: never faded or visually deactivated
  return (
    <button
      ref={buttonRef}
      type="button"
      data-guide-anchor={guideAnchorId}
      onClick={onClick}
      onPointerDown={() => updatePressed(true)}
      onPointerUp={() => updatePressed(false)}
      onPointerLeave={() => updatePressed(false)}
      onPointerCancel={() => updatePressed(false)}
      aria-label={ariaLabel}
      title={title}
      style={buttonStyle}
      className={`inline-flex items-center justify-center shrink-0 bg-transparent border-0 p-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 ${className}`}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="w-full h-full block pointer-events-none"
      />
    </button>
  );
};
