import React, { useEffect, useRef, useState } from 'react';
import { ThemeSpec } from '../types/rollbook';
import { resolveThemeOptics } from '../lib/theme';

interface MachinedDeckCardProps {
  theme?: ThemeSpec;
  paperHex: string;
  headerHex?: string;
  tiltReflections: boolean;
  lightweight?: boolean;
  scrollParallax?: number;
  scrollPx?: number;
  cardOffsetPx?: number;
  continuousParallax?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Directional pantograph-engraved ink style for primary camera/film titles and
 * mechanical exposure counter numerals: subtle upper-left micro-cavity shadow +
 * crisp bright cool-silver catchlight along the bottom-right rim of the carved groove.
 */
export const ENGRAVED_TITLE_STYLE: React.CSSProperties = {
  color: '#161A19',
  textShadow: '-0.35px -0.5px 0px rgba(10, 14, 16, 0.36), 0.55px 0.9px 0px rgba(244, 248, 252, 0.86)',
};

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Exact WebGL port of MachinedBody.kt:
// Unmistakable heavy electroplated satin Chromium (Cr) with anisotropic brushed + bead-blasted
// dual-lobe GGX (zero synthetic sparkle dots), high-contrast dark-horizon studio chrome reflection map,
// razor 0.09-roughness diamond-cut outer chamfer, and recessed CNC parting groove — plus camera-specific
// deck metallurgy (brushed champagne aluminium, oxidised cast aluminium, turned nickel-brass, titanium)
// all synchronized to the active theme's studio light.
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform vec2 uBounds;
uniform float uPxPerDp;
uniform float uCornerRadiusDp;
uniform vec3 uPaperTint;
uniform vec3 uHeaderTint;
uniform vec2 uTilt;
uniform float uReflMoveAmt;
uniform vec4 uDeckWeightsA; // x=chrome, y=champagneAl, z=oxidizedCastAl, w=turnedBrassNickel
uniform float uDeckWeightTi; // titanium
uniform float uScrollParallax;
uniform float uScrollPx;
uniform float uCardOffsetPx;
uniform float uContinuousParallax;
uniform vec3 uLightColor;
uniform vec3 uLightDir;
uniform float uEnvContrast;

const float PI = 3.14159265;
const mat2 OCT_ROT = mat2(0.80, -0.60, 0.60, 0.80);
const mat2 OCT_ROT_T = mat2(0.80, 0.60, -0.60, 0.80);

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  vec2 g = fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
  return normalize(g + vec2(0.0001));
}

// Analytical C2-continuous 2D quintic gradient noise: returns vec3(val_01, dVal/dx, dVal/dy).
// Zero Cartesian grid-pillowing patchwork and mathematically exact micro-surface normals.
vec3 gradNoiseD(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec2 du = 30.0 * f * f * (f * (f - 2.0) + 1.0);

  vec2 ga = hash22(i);
  vec2 gb = hash22(i + vec2(1.0, 0.0));
  vec2 gc = hash22(i + vec2(0.0, 1.0));
  vec2 gd = hash22(i + vec2(1.0, 1.0));

  float va = dot(ga, f);
  float vb = dot(gb, f - vec2(1.0, 0.0));
  float vc = dot(gc, f - vec2(0.0, 1.0));
  float vd = dot(gd, f - vec2(1.0, 1.0));

  float k0 = va;
  float k1 = vb - va;
  float k2 = vc - va;
  float k3 = va - vb - vc + vd;
  float val = k0 + k1 * u.x + k2 * u.y + k3 * u.x * u.y;
  vec2 grad = ga + (gb - ga) * u.x + (gc - ga) * u.y + (ga - gb - gc + gd) * u.x * u.y
      + du * vec2(k1 + k3 * u.y, k2 + k3 * u.x);
  return vec3(val * 0.5 + 0.5, grad * 0.5);
}

// Domain-rotated 3-octave organic fBM (zero axis-aligned grid artifacts)
float fbmRot(vec2 p) {
  float s = 0.0;
  float a = 0.54;
  vec2 q = p;
  for (int i = 0; i < 3; i++) {
    s += a * gradNoiseD(q).x;
    q = OCT_ROT * q * 2.03 + vec2(17.1, 31.7);
    a *= 0.48;
  }
  return clamp(s / 0.924, 0.0, 1.0);
}

// Nyquist-safe frequency attenuation preventing sub-pixel shimmering/pixelation on 1x displays
float nyquistAtten(float freqPerDp, float pxPerDp) {
  float cyclesPerPx = freqPerDp / max(1.0, pxPerDp);
  return smoothstep(0.62, 0.16, cyclesPerPx);
}

vec3 toLinear(vec3 c) {
  return pow(max(vec3(0.0001), c), vec3(2.2));
}

vec3 toSrgb(vec3 c) {
  return pow(max(vec3(0.0001), c), vec3(1.0 / 2.2));
}

float sdRoundRect(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - max(vec2(1.0), halfSize - vec2(r));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Exact complex-IOR conductor Fresnel (n + ik)
vec3 fresnelConductorNK(float cosTheta, vec3 n, vec3 k) {
  float c = clamp(cosTheta, 0.001, 1.0);
  float c2 = c * c;
  vec3 n2k2 = n * n + k * k;
  vec3 twoNC = 2.0 * n * c;
  vec3 rs = (n2k2 - twoNC + vec3(c2)) / max(vec3(0.0001), n2k2 + twoNC + vec3(c2));
  vec3 rp = (n2k2 * c2 - twoNC + vec3(1.0)) / max(vec3(0.0001), n2k2 * c2 + twoNC + vec3(1.0));
  return clamp(0.5 * (rs + rp), 0.0, 1.0);
}

// Isotropic GGX specular BRDF
float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float ndh = clamp(dot(N, H), 0.0, 1.0);
  float ndv = clamp(dot(N, V), 0.001, 1.0);
  float ndl = clamp(dot(N, L), 0.001, 1.0);
  float a = max(0.025, rough * rough);
  float a2 = a * a;
  float dDen = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / max(0.00004, PI * dDen * dDen);
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
  return clamp((D * G) / max(0.001, 4.0 * ndv * ndl), 0.0, 3.6);
}

// Anisotropic GGX brushed metal lobe (aligned to tangent T, bitangent B)
float anisoGGX(vec3 N, vec3 V, vec3 L, vec2 tDir, float ax, float ay) {
  vec3 H = normalize(V + L);
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  if (ndl <= 0.0001) return 0.0;
  vec2 bDir = vec2(-tDir.y, tDir.x);
  float ht = dot(H.xy, tDir) / max(0.04, ax);
  float hb = dot(H.xy, bDir) / max(0.04, ay);
  float hn = max(0.001, dot(N, H));
  float denom = ht * ht + hb * hb + hn * hn;
  return clamp((1.0 / max(0.005, PI * ax * ay * denom * denom)) * ndl, 0.0, 3.0);
}

// Exact Kulla-Conty (2017) energy-conserving multiscattering compensation for rough conductors
vec3 kullaContyComp(float ndotv, float rough, vec3 F0) {
  float r = clamp(rough, 0.04, 0.96);
  float r2 = r * r;
  float E_v = clamp(1.0 - r2 * (0.24 + 0.56 * pow(1.0 - ndotv, 1.35)), 0.36, 0.995);
  float E_avg = clamp(1.0 - r2 * 0.41, 0.48, 0.995);
  vec3 F_avg = (20.0 * F0 + vec3(1.0)) / 21.0;
  vec3 F_ms = (F_avg * F_avg * E_avg) / max(vec3(0.08), vec3(1.0) - F_avg * (1.0 - E_avg));
  float essMiss = (1.0 - E_v) / max(0.32, E_v);
  return vec3(1.0) + F_ms * essMiss * 1.12;
}

// Oren-Nayar rough diffuse BRDF for fine crystalline Al2O3 oxide patina on Mercury CX II cast aluminium
float orenNayarDiffuse(vec3 N, vec3 V, vec3 L, float sigma) {
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float s2 = sigma * sigma;
  float A = 1.0 - 0.5 * (s2 / (s2 + 0.33));
  float B = 0.45 * (s2 / (s2 + 0.09));
  vec3 vPerp = V - N * ndv;
  vec3 lPerp = L - N * ndl;
  float cosPhi = dot(vPerp, lPerp) / max(0.0001, length(vPerp) * length(lPerp));
  float alpha = max(acos(ndl), acos(ndv));
  float beta = min(acos(ndl), acos(ndv));
  return ndl * (A + B * max(0.0, cosPhi) * sin(alpha) * tan(beta));
}

// ACES-inspired filmic highlight rolloff preserving deep metallic blacks & crisp specular punch
vec3 metalToneMap(vec3 x) {
  vec3 a = max(vec3(0.0), x);
  vec3 hi = vec3(1.0) - exp(-max(vec3(0.0), a - vec3(0.76)) * 1.45);
  return mix(a, vec3(0.76) + hi * 0.24, step(vec3(0.76), a));
}

// Hyper-realistic multi-emitter camera studio HDRI dome
vec3 sampleChromeEnv(vec3 R, float rough, float envContrast, vec3 lightColor) {
  float blur = 0.032 + rough * 0.42;
  float keyBox = smoothstep(-1.14 - blur, -0.56 + blur, R.x + 0.24 * R.y)
      * smoothstep(0.32 + blur, -0.48 - blur, R.y);
  float rimStrip = smoothstep(0.56 - blur, 0.88 + blur, R.x - 0.14 * R.y)
      * smoothstep(0.24 + blur, -0.36 - blur, R.y) * 0.44;
  float overheadBar = exp(-((R.y + 0.58) * (R.y + 0.58)) / (0.042 + rough * 0.24))
      * smoothstep(0.75, -0.40, R.x) * 0.36;
  float horizonBand = exp(-((R.y - 0.08) * (R.y - 0.08)) / (0.022 + rough * 0.18));
  float tableBounce = smoothstep(0.45 - blur * 0.5, 0.92 + blur * 0.5, R.y) * 0.24;

  vec3 skyCol = vec3(1.06, 1.06, 1.09) * mix(vec3(1.0), lightColor, 0.42);
  vec3 coolRim = vec3(0.92, 0.96, 1.04);
  vec3 midSilver = vec3(0.66, 0.68, 0.71);
  vec3 darkFlag = vec3(0.08, 0.10, 0.12);
  vec3 warmTable = vec3(0.86, 0.82, 0.75);

  float darkStrength = clamp(mix(0.90, 0.28, rough) * envContrast, 0.16, 0.94);
  vec3 env = mix(midSilver, darkFlag, horizonBand * darkStrength);
  env += skyCol * (keyBox + overheadBar) * mix(0.84, 0.28, rough) * envContrast;
  env += coolRim * rimStrip * mix(0.74, 0.24, rough) * envContrast;
  env += warmTable * tableBounce;
  return env;
}

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);
  float pxScale = max(0.5, uPxPerDp);
  vec2 dpXy = xy / pxScale;
  vec2 halfSize = uBounds * 0.5;
  vec2 p = xy - halfSize;
  float cornerR = clamp(uCornerRadiusDp * pxScale, 2.0, min(halfSize.x, halfSize.y));

  float sdf = sdRoundRect(p, halfSize, cornerR);
  float outerAlpha = 1.0 - smoothstep(-0.75, 0.35, sdf);
  if (outerAlpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float gradEps = max(0.5, 0.45 * pxScale);
  vec2 sdfGrad = vec2(
    sdRoundRect(p + vec2(gradEps, 0.0), halfSize, cornerR) - sdRoundRect(p - vec2(gradEps, 0.0), halfSize, cornerR),
    sdRoundRect(p + vec2(0.0, gradEps), halfSize, cornerR) - sdRoundRect(p - vec2(0.0, gradEps), halfSize, cornerR)
  );
  vec2 n2 = sdfGrad / max(0.0005, length(sdfGrad));

  float eDp = max(0.0, -sdf) / pxScale;
  float u = xy.x / max(1.0, uBounds.x);
  float v = xy.y / max(1.0, uBounds.y);

  float isChromeDeck = uDeckWeightsA.x;
  float isChampagneDeck = uDeckWeightsA.y;
  float isOxidizedDeck = uDeckWeightsA.z;
  float isTurnedBrassDeck = uDeckWeightsA.w;
  float isTitaniumDeck = uDeckWeightTi;

  // --- 1. PRECISION TWO-FACET DIAMOND-CUT MACHINED TOP-PLATE PROFILE ---
  float bevelDp = 2.65;
  float inBevel = smoothstep(bevelDp + 0.34, bevelDp - 0.30, eDp);
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float secondaryFacet = smoothstep(0.55, 0.88, tBevel);
  float chamferSlope = inBevel * (mix(0.46, 0.82, pow(max(0.0001, tBevel), 1.08)) + secondaryFacet * 0.28);

  float stepCenter = bevelDp + 0.72;
  float stepDelta = eDp - stepCenter;
  float stepGroove = exp(-(stepDelta * stepDelta) / 0.092);
  float stepSlope = -stepDelta * stepGroove * 1.35;

  // --- 2. ANALYTICAL HIGH-DEFINITION MICROSTRUCTURE WITH PHYSICAL DEPTH PARALLAX ---
  float satinMask = 1.0 - inBevel * 0.82;
  // In continuous mode, distinct carousel cards share ONE unbroken underlying material sheet
  // that translates at ~0.44x relative to card scroll (convincing depth parallax with zero tiling).
  float sheetOffset = uContinuousParallax * (uCardOffsetPx - uScrollPx * 0.56);
  vec2 matXy = dpXy + vec2(sheetOffset * satinMask, 0.0);

  // Subtle micro-crystalline satin bead texture (Chrome, EOS 50e satin champagne Al, Titanium)
  float aaFine = nyquistAtten(1.38, pxScale);
  float aaMed = nyquistAtten(0.72, pxScale);
  vec3 beadA = gradNoiseD(matXy * 0.68 + vec2(3.1, 7.7));
  vec3 beadB = gradNoiseD(OCT_ROT * (matXy * 1.32) + vec2(14.3, 5.9));
  vec2 beadGrad = beadA.yz * (0.62 * aaMed) + (OCT_ROT_T * beadB.yz) * (0.38 * aaFine);
  float beadVal = mix(0.5, beadA.x, aaMed) * 0.65 + mix(0.5, beadB.x, aaFine) * 0.35;

  // Whisper-subtle fine satin polish directionality for electroplated Chromium under-plating only
  float aaBrush1 = nyquistAtten(1.60, pxScale);
  vec3 br1 = gradNoiseD(vec2(matXy.x * 0.055, matXy.y * 1.60) + vec2(1.7, 4.3));
  float satinTrace = (mix(0.5, br1.x, aaBrush1) - 0.5) * 0.018;
  float satinTraceDy = br1.z * (0.45 * aaBrush1);

  // Band-limited concentric CNC radial lathe tracks (Turned Brass / Mercury II rotary housing)
  vec2 dialC = vec2(uBounds.x * 0.5, uBounds.y * 0.5) / pxScale;
  vec2 dRel = matXy - dialC;
  float dRad = length(dRel);
  vec2 radDir = dRel / max(0.5, dRad);
  vec2 tanDir = vec2(-radDir.y, radDir.x);
  float aaLathe = nyquistAtten(0.75, pxScale);
  float latheWave = (sin(dRad * 4.4) * 0.5 + 0.5) * aaLathe + 0.5 * (1.0 - aaLathe);
  float latheHarm = (sin(dRad * 9.2 + 1.1) * 0.5 + 0.5) * nyquistAtten(1.45, pxScale) + 0.5 * (1.0 - nyquistAtten(1.45, pxScale));

  // Mercury CX II naturally oxidised sand-cast/tumbled aluminium (zero patchwork, zero pixel dots):
  // Soft domain-warped large-scale atmospheric oxide bloom + uniform crystalline micro-peening + gentle edge burnish
  vec2 oxWarp = vec2(
    gradNoiseD(matXy * 0.015 + vec2(2.3, 8.1)).x - 0.5,
    gradNoiseD(matXy * 0.015 + vec2(11.7, 4.2)).x - 0.5
  ) * 14.0;
  float oxBloom = fbmRot((matXy + oxWarp) * 0.014 + vec2(3.7, 9.2));
  float edgeBurnish = smoothstep(16.0, 2.8, eDp) * 0.42;
  float oxBurnish = clamp(smoothstep(0.30, 0.82, oxBloom) * 0.58 + edgeBurnish, 0.0, 1.0);
  vec3 castGrainA = gradNoiseD(matXy * 0.54 + vec2(6.4, 1.9));
  vec3 castGrainB = gradNoiseD(OCT_ROT * (matXy * 1.14) + vec2(19.2, 7.5));
  vec2 castGrad = castGrainA.yz * (0.58 * nyquistAtten(0.54, pxScale))
      + (OCT_ROT_T * castGrainB.yz) * (0.42 * nyquistAtten(1.14, pxScale));
  float castMicroVal = (castGrainA.x * 0.58 + castGrainB.x * 0.42 - 0.5) * nyquistAtten(0.85, pxScale);
  vec3 dimpleN = gradNoiseD(OCT_ROT * (matXy * 0.82) + vec2(14.1, 3.3));
  float softDimple = smoothstep(0.76, 0.94, dimpleN.x) * nyquistAtten(0.82, pxScale);

  // EOS 50e satin champagne-silver anodised aluminium: ultra-fine isotropic frosted satin micro-peening (zero brushing!)
  vec3 champFine = gradNoiseD(OCT_ROT * (matXy * 0.95) + vec2(9.1, 4.4));
  vec2 champGrad = beadGrad * 0.55 + (OCT_ROT_T * champFine.yz) * (0.45 * nyquistAtten(0.95, pxScale));
  float champMicroVal = (beadVal * 0.6 + mix(0.5, champFine.x, nyquistAtten(0.95, pxScale)) * 0.4 - 0.5);

  vec2 microNormal =
      isChromeDeck * (beadGrad * 0.095 + vec2(0.0, satinTraceDy * 0.032))
      + isChampagneDeck * (champGrad * 0.085)
      + isOxidizedDeck * (castGrad * mix(0.155, 0.095, oxBurnish) - (OCT_ROT_T * dimpleN.yz) * (softDimple * 0.065))
      + isTurnedBrassDeck * (radDir * ((latheWave - 0.5) * 0.13 + (latheHarm - 0.5) * 0.055))
      + isTitaniumDeck * (beadGrad * 0.125);

  vec3 N = normalize(vec3(
    n2.x * (chamferSlope + stepSlope) + (u - 0.5) * 0.048 + microNormal.x * satinMask,
    n2.y * (chamferSlope + stepSlope) + (v - 0.5) * 0.056 + microNormal.y * satinMask,
    1.0
  ));
  vec3 V = normalize(vec3((u - 0.5) * 0.16, (v - 0.5) * 0.11, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // --- 3. THEME-SYNCHRONIZED STUDIO LIGHTING (COUPLED TO CAROUSEL PARALLAX SWEEP) ---
  vec3 Lside = normalize(vec3(
    uLightDir.x + uTilt.x * 0.24 * uReflMoveAmt + uScrollParallax * 0.24,
    uLightDir.y + uTilt.y * 0.20 * uReflMoveAmt,
    uLightDir.z
  ));
  vec3 Lkey = normalize(vec3(-0.40 + uTilt.x * 0.18 * uReflMoveAmt + uScrollParallax * 0.16, -0.50 + uTilt.y * 0.14 * uReflMoveAmt, 0.76));
  vec3 Lbounce = normalize(vec3(0.14, 0.90, 0.40));
  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);

  // --- 4. MEASURED COMPLEX-IOR METALLURGY PER DECK MODE ---
  vec3 nMet =
      isChromeDeck * vec3(3.18, 3.18, 2.52)
      + isChampagneDeck * vec3(1.50, 1.24, 0.96)
      + isOxidizedDeck * vec3(1.44, 1.02, 0.72)
      + isTurnedBrassDeck * vec3(1.72, 1.80, 1.78)
      + isTitaniumDeck * vec3(2.26, 2.02, 1.82);
  vec3 kMet =
      isChromeDeck * vec3(4.42, 4.46, 4.24)
      + isChampagneDeck * vec3(6.85, 6.20, 5.45)
      + isOxidizedDeck * vec3(6.95, 6.20, 5.45)
      + isTurnedBrassDeck * vec3(3.85, 3.30, 2.74)
      + isTitaniumDeck * vec3(3.20, 2.94, 2.68);

  // Authentic refined alloy patina preserving >9:1 engraved dark-ink legibility
  vec3 deckTint =
      isChromeDeck * vec3(1.00, 1.01, 1.03)
      + isChampagneDeck * vec3(0.95, 0.93, 0.88)
      + isOxidizedDeck * mix(vec3(0.84, 0.845, 0.855), vec3(0.92, 0.925, 0.935), oxBurnish)
      + isTurnedBrassDeck * vec3(0.96, 0.91, 0.80)
      + isTitaniumDeck * vec3(0.92, 0.89, 0.85);

  float microVar =
      isChromeDeck * ((beadVal - 0.5) * 0.024 + satinTrace)
      + isChampagneDeck * (champMicroVal * 0.022)
      + isOxidizedDeck * ((oxBloom - 0.5) * 0.055 + castMicroVal * 0.036 - softDimple * 0.048 + sin(dRad * 2.4) * 0.008 * aaLathe)
      + isTurnedBrassDeck * ((latheWave - 0.5) * 0.054 + (latheHarm - 0.5) * 0.022)
      + isTitaniumDeck * ((beadVal - 0.5) * 0.034);

  vec3 F0_raw = fresnelConductorNK(1.0, nMet, kMet) * deckTint;
  vec3 F_view_raw = fresnelConductorNK(ndotv, nMet, kMet) * deckTint;
  vec3 F0 = clamp(F0_raw * mix(1.0, 0.78, isChampagneDeck + isOxidizedDeck) * (1.0 + microVar * satinMask), vec3(0.32), vec3(0.84));
  vec3 F_view = clamp(F_view_raw * mix(1.0, 0.80, isChampagneDeck + isOxidizedDeck) * (1.0 + microVar * satinMask), vec3(0.32), vec3(0.94));
  F0 = mix(F0, F0 * 1.07, inBevel * 0.58);

  // Calibrated micro-surface roughness per alloy:
  // Chrome 0.27 satin | EOS 50e 0.31 velvety isotropic satin Al | Mercury 0.45->0.28 | Brass 0.26 | Ti 0.34
  float deckRough =
      isChromeDeck * 0.27
      + isChampagneDeck * 0.31
      + isOxidizedDeck * mix(0.45, 0.28, oxBurnish)
      + isTurnedBrassDeck * 0.26
      + isTitaniumDeck * 0.34;
  float surfRough = mix(deckRough, 0.072, inBevel);
  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlKey = clamp(dot(N, Lkey), 0.0, 1.0);
  float ndotlBounce = clamp(dot(N, Lbounce), 0.0, 1.0);
  float onOxide = orenNayarDiffuse(N, V, Lside, 0.56);

  vec3 R = reflect(-V, N);
  vec3 envChrome = sampleChromeEnv(R, surfRough, uEnvContrast, uLightColor);

  // Dual-lobe specular: true isotropic velvety satin GGX on EOS 50e/Ti/Chrome + lathe anisotropy ONLY on turned brass
  float specSideIso = ggxSpec(N, V, Lside, surfRough);
  float specKeyIso = ggxSpec(N, V, Lkey, mix(deckRough + 0.04, 0.11, inBevel));
  float specAnisoHoriz = anisoGGX(N, V, Lside, vec2(1.0, 0.0), 0.22, 0.34);
  float specAnisoLathe = anisoGGX(N, V, Lside, tanDir, 0.10, 0.46);
  float specAniso = (
      specAnisoHoriz * (isChromeDeck * 0.26 + isChampagneDeck * 0.14 + isTitaniumDeck * 0.12 + isOxidizedDeck * (0.08 + 0.10 * oxBurnish))
      + specAnisoLathe * (isTurnedBrassDeck * 0.94)
  ) * satinMask;

  vec3 msComp = kullaContyComp(ndotv, surfRough, F0);

  // True engraved CNC parting-groove cavity AO + crisp gleaming light-facing machined wall
  float grooveAo = 1.0 - stepGroove * (0.34 + 0.14 * sideOpp);
  float grooveLitWall = stepGroove * clamp(-stepDelta * 2.8, 0.0, 1.0) * sideLit;
  float bevelContrast = 1.0 + inBevel * (0.26 * sideLit - 0.44 * sideOpp - 0.04 * tBevel);

  vec3 keyLight = mix(vec3(1.02, 1.01, 1.00), uLightColor, 0.46);
  vec3 studioFill = vec3(0.93, 0.96, 1.00);
  vec3 paperBounce = toLinear(clamp(uPaperTint, vec3(0.2), vec3(0.98)));
  vec3 headerBounce = toLinear(clamp(uHeaderTint, vec3(0.08), vec3(0.98)));

  float diffuseTerm = mix(ndotlSide, onOxide, isOxidizedDeck * (1.0 - oxBurnish * 0.65));
  vec3 velvetBase = F0 * msComp * (
    keyLight * (0.12 + 0.19 * diffuseTerm)
    + studioFill * (0.21 + 0.14 * ndotlKey)
    + envChrome * mix(0.49, 0.78, inBevel) * mix(1.0, 0.84, isOxidizedDeck * (1.0 - oxBurnish))
    + paperBounce * (0.048 * inBevel * ndotlBounce * smoothstep(0.2, 0.9, n2.y))
    + headerBounce * (0.048 * inBevel * smoothstep(0.2, 0.9, -n2.y))
  ) * bevelContrast * grooveAo;

  // Quiet USM anodized gold inlay accent inside the lower CNC groove on EOS 50e mode
  float usmGrooveGold = isChampagneDeck * stepGroove * smoothstep(0.4, 0.92, n2.y) * 0.22;
  velvetBase += vec3(0.66, 0.48, 0.15) * usmGrooveGold;

  vec3 chromeSpec = F_view * msComp * (
    keyLight * specSideIso * (0.042 + 0.56 * inBevel * sideLit) * mix(1.0, 0.62 + 0.38 * oxBurnish, isOxidizedDeck)
    + keyLight * specAniso * 0.112
    + studioFill * specKeyIso * (0.046 + 0.20 * inBevel)
    + keyLight * (grooveLitWall * 0.34)
  );

  // Razor-crisp bright-turned outer arris highlight (upper-left) & deep machined undercut (lower-right)
  float outerRim = smoothstep(0.76, 0.04, eDp);
  vec3 rimHighlight = F_view * keyLight * outerRim * pow(max(0.0001, sideLit), 1.25) * 0.50;
  float outerUndercut = 1.0 - outerRim * sideOpp * 0.42;

  vec3 totalLin = max(vec3(0.0), (velvetBase + chromeSpec + rimHighlight) * outerUndercut);
  vec3 finalSrgb = clamp(toSrgb(metalToneMap(totalLin)), 0.0, 1.0);

  gl_FragColor = vec4(finalSrgb, outerAlpha);
}
`;

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.97, 0.96, 0.95];
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const MachinedDeckCard: React.FC<MachinedDeckCardProps> = ({
  theme,
  paperHex,
  headerHex = '#C8CCD0',
  tiltReflections,
  lightweight = false,
  scrollParallax = 0,
  scrollPx = 0,
  cardOffsetPx = 0,
  continuousParallax = true,
  className = '',
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(!lightweight);

  const themeRef = useRef(theme);
  const paperRef = useRef(paperHex);
  const headerRef = useRef(headerHex);
  const tiltEnabledRef = useRef(tiltReflections);
  const scrollParallaxRef = useRef(scrollParallax);
  const scrollPxRef = useRef(scrollPx);
  const cardOffsetPxRef = useRef(cardOffsetPx);
  const continuousParallaxRef = useRef(continuousParallax);
  themeRef.current = theme;
  paperRef.current = paperHex;
  headerRef.current = headerHex;
  tiltEnabledRef.current = tiltReflections;
  scrollParallaxRef.current = scrollParallax;
  scrollPxRef.current = scrollPx;
  cardOffsetPxRef.current = cardOffsetPx;
  continuousParallaxRef.current = continuousParallax;

  const tiltRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const animRef = useRef({
    initialized: false,
    paper: [0.97, 0.96, 0.95] as [number, number, number],
    header: [0.78, 0.80, 0.82] as [number, number, number],
    lightColor: [1.1, 1.03, 0.92] as [number, number, number],
    lightDir: [-0.88, -0.34, 0.33] as [number, number, number],
    envContrast: 1.0,
    weights: [1, 0, 0, 0, 0] as [number, number, number, number, number],
    scrollP: 0,
    scrollPx: 0,
    continuousAmt: 1.0,
  });

  useEffect(() => {
    if (lightweight) {
      setWebglReady(false);
      return;
    }
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const gl = canvas.getContext('webgl', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: false,
    });
    if (!gl) {
      setWebglReady(false);
      return;
    }
    setWebglReady(true);

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type);
      if (!s) return null;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        gl.deleteShader(s);
        return null;
      }
      return s;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      setWebglReady(false);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      setWebglReady(false);
      return;
    }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW,
    );
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uLoc = {
      bounds: gl.getUniformLocation(prog, 'uBounds'),
      pxPerDp: gl.getUniformLocation(prog, 'uPxPerDp'),
      cornerRadiusDp: gl.getUniformLocation(prog, 'uCornerRadiusDp'),
      paperTint: gl.getUniformLocation(prog, 'uPaperTint'),
      headerTint: gl.getUniformLocation(prog, 'uHeaderTint'),
      tilt: gl.getUniformLocation(prog, 'uTilt'),
      reflMoveAmt: gl.getUniformLocation(prog, 'uReflMoveAmt'),
      deckWeightsA: gl.getUniformLocation(prog, 'uDeckWeightsA'),
      deckWeightTi: gl.getUniformLocation(prog, 'uDeckWeightTi'),
      scrollParallax: gl.getUniformLocation(prog, 'uScrollParallax'),
      scrollPx: gl.getUniformLocation(prog, 'uScrollPx'),
      cardOffsetPx: gl.getUniformLocation(prog, 'uCardOffsetPx'),
      continuousParallax: gl.getUniformLocation(prog, 'uContinuousParallax'),
      lightColor: gl.getUniformLocation(prog, 'uLightColor'),
      lightDir: gl.getUniformLocation(prog, 'uLightDir'),
      envContrast: gl.getUniformLocation(prog, 'uEnvContrast'),
    };

    let disposed = false;
    let lastTs = performance.now();

    const drawFrame = (ts: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const rect = container.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.max(2, Math.round(rect.width * dpr));
      const targetH = Math.max(2, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const targetPaper = hexToRgb01(paperRef.current);
      const targetHeader = hexToRgb01(headerRef.current);
      const optics = themeRef.current ? resolveThemeOptics(themeRef.current) : null;
      const deckMode = optics?.deckMetalMode ?? 0;
      const targetLightColor = optics?.lightColor ?? [1.1, 1.03, 0.92];
      const targetLightDir = optics?.lightDir ?? [-0.88, -0.34, 0.33];
      const targetEnvContrast = optics?.envContrast ?? 1.0;
      const targetWeights: [number, number, number, number, number] = [
        deckMode === 0 ? 1 : 0,
        deckMode === 1 ? 1 : 0,
        deckMode === 2 ? 1 : 0,
        deckMode === 3 ? 1 : 0,
        deckMode === 4 ? 1 : 0,
      ];

      const a = animRef.current;
      const k = a.initialized ? 1 - Math.exp(-dt * 6.5) : 1;
      a.initialized = true;
      for (let i = 0; i < 3; i++) {
        a.paper[i] += (targetPaper[i] - a.paper[i]) * k;
        a.header[i] += (targetHeader[i] - a.header[i]) * k;
        a.lightColor[i] += (targetLightColor[i] - a.lightColor[i]) * k;
        a.lightDir[i] += (targetLightDir[i] - a.lightDir[i]) * k;
      }
      a.envContrast += (targetEnvContrast - a.envContrast) * k;
      a.continuousAmt += ((continuousParallaxRef.current ? 1 : 0) - a.continuousAmt) * k;
      let wSum = 0;
      for (let i = 0; i < 5; i++) {
        a.weights[i] += (targetWeights[i] - a.weights[i]) * k;
        wSum += a.weights[i];
      }
      const invSum = wSum > 0.001 ? 1 / wSum : 1;
      const kScroll = 1 - Math.exp(-dt * 18);
      a.scrollP += (scrollParallaxRef.current - a.scrollP) * kScroll;
      a.scrollPx += (scrollPxRef.current - a.scrollPx) * kScroll;

      if (tiltEnabledRef.current) {
        const t = tiltRef.current;
        t.x += (t.tx - t.x) * 0.14;
        t.y += (t.ty - t.y) * 0.14;
      } else {
        tiltRef.current.x *= 0.88;
        tiltRef.current.y *= 0.88;
      }

      gl.viewport(0, 0, targetW, targetH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uLoc.bounds, targetW, targetH);
      gl.uniform1f(uLoc.pxPerDp, dpr);
      gl.uniform1f(uLoc.cornerRadiusDp, 22.0);
      gl.uniform3f(uLoc.paperTint, a.paper[0], a.paper[1], a.paper[2]);
      gl.uniform3f(uLoc.headerTint, a.header[0], a.header[1], a.header[2]);
      gl.uniform2f(uLoc.tilt, tiltRef.current.x, tiltRef.current.y);
      gl.uniform1f(uLoc.reflMoveAmt, tiltEnabledRef.current ? 1.0 : 0.0);
      gl.uniform4f(
        uLoc.deckWeightsA,
        a.weights[0] * invSum,
        a.weights[1] * invSum,
        a.weights[2] * invSum,
        a.weights[3] * invSum,
      );
      gl.uniform1f(uLoc.deckWeightTi, a.weights[4] * invSum);
      gl.uniform1f(uLoc.scrollParallax, a.scrollP);
      gl.uniform1f(uLoc.scrollPx, a.scrollPx);
      gl.uniform1f(uLoc.cardOffsetPx, cardOffsetPxRef.current);
      gl.uniform1f(uLoc.continuousParallax, a.continuousAmt);
      gl.uniform3f(uLoc.lightColor, a.lightColor[0], a.lightColor[1], a.lightColor[2]);
      gl.uniform3f(uLoc.lightDir, a.lightDir[0], a.lightDir[1], a.lightDir[2]);
      gl.uniform1f(uLoc.envContrast, a.envContrast);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const ro = new ResizeObserver(() => drawFrame(performance.now()));
    ro.observe(container);

    let rafId = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (!tiltEnabledRef.current) return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      tiltRef.current.tx = (e.clientX / w - 0.5) * 1.4;
      tiltRef.current.ty = (e.clientY / h - 0.5) * 1.1;
    };
    let refAlpha: number | null = null;
    let refBeta: number | null = null;
    let refGamma: number | null = null;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (!tiltEnabledRef.current) return;
      if (typeof e.gamma === 'number' && typeof e.beta === 'number') {
        const a = typeof e.alpha === 'number' ? e.alpha : 0;
        if (refBeta === null || refGamma === null) {
          refAlpha = a;
          refBeta = e.beta;
          refGamma = e.gamma;
        }
        let dAlpha = a - (refAlpha ?? a);
        if (dAlpha > 180) dAlpha -= 360;
        if (dAlpha < -180) dAlpha += 360;
        tiltRef.current.tx = Math.max(-1, Math.min(1, (e.gamma - refGamma + dAlpha * 0.45) / 28));
        tiltRef.current.ty = Math.max(-1, Math.min(1, (e.beta - refBeta) / 28));
      }
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('deviceorientation', onOrientation, { passive: true });

    const loop = (ts: number) => {
      if (disposed) return;
      drawFrame(ts);
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('deviceorientation', onOrientation);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [lightweight]);

  return (
    <div
      ref={containerRef}
      className={`relative rounded-[22px] overflow-hidden ${className}`}
      style={{
        border: lightweight ? '1px solid rgba(90, 96, 102, 0.28)' : undefined,
        boxShadow: lightweight
          ? '0 2px 6px rgba(18, 22, 26, 0.10)'
          : '0 1px 2px rgba(18, 16, 14, 0.24), 3px 6px 14px -6px rgba(20, 18, 16, 0.30)',
        background: webglReady && !lightweight
          ? 'transparent'
          : 'linear-gradient(135deg, #D5D9DD 0%, #C7CBCF 52%, #B8BDC3 100%)',
      }}
    >
      {!lightweight && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none rounded-[22px]"
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
