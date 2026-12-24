import React, { useEffect, useRef, useState } from 'react';
import { ThemeSpec } from '../types/rollbook';
import {
  CameraMaterialComposition,
  resolveMaterialComposition,
} from '../lib/materialLibrary';
import {
  packMaterialForGpu,
  resolveEvaluationFidelity,
  stepCompositionMorph,
} from '../lib/materialEvaluator';
import { DEFAULT_THEME } from '../lib/theme';

interface MachinedDeckCardProps {
  theme?: ThemeSpec;
  materialComposition?: CameraMaterialComposition;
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
 * mechanical exposure counter numerals. Driven by --rb-engraving-text-shadow so
 * carving depth physically softens/sharpens when morphing between cameras.
 */
export const ENGRAVED_TITLE_STYLE: React.CSSProperties = {
  color: '#161A19',
  textShadow:
    'var(--rb-engraving-text-shadow, -0.35px -0.5px 0px rgba(10, 14, 16, 0.36), 0.55px 0.9px 0px rgba(244, 248, 252, 0.86))',
};

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Unified 7-Layer Parametric Material Deck Evaluator (Zero discrete mode switches).
// Continuously interpolates Optical (n+ik), Surface Finish (roughness/anisotropy/radial lathe),
// Microstructure (bead grain/polish trace), Coating (inlay/clearcoat), Geometry (bevel width,
// chamfer sharpness, corner fillet radius, engraving groove depth), Pigmentation, and Ageing
// (patina/oxidation/wear polishing) — plus decoupled fidelity evaluation (full_spectral vs balanced_approx).
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform vec2 uBounds;
uniform float uPxPerDp;
uniform vec3 uPaperTint;
uniform vec3 uHeaderTint;
uniform vec2 uTilt;
uniform float uReflMoveAmt;
uniform float uScrollParallax;
uniform float uScrollPx;
uniform float uCardOffsetPx;
uniform float uContinuousParallax;
uniform vec3 uLightColor;
uniform vec3 uLightDir;
uniform float uEnvContrast;

// Unified 7-Layer Parametric Material Uniforms (from materialEvaluator.ts)
uniform vec3 uOptN;
uniform vec3 uOptK;
uniform vec4 uFinish;      // roughness, anisotropy, polishAngle, radialPolish
uniform vec4 uMicroA;      // grainAmp, grainFreq, brushAmp, leatherRelief
uniform vec4 uCoating;     // thicknessNm, ior, clearcoatWeight, inlayGold
uniform vec4 uGeom;        // bevelWidthDp, chamferSharpness, filletRadiusDp, engravingDepth
uniform vec3 uPigmentTint; // metallicTintRgb
uniform vec4 uAgeing;      // patina, oxidation, wearPolishing, evalQuality

const float PI = 3.14159265;
const mat2 OCT_ROT = mat2(0.80, -0.60, 0.60, 0.80);
const mat2 OCT_ROT_T = mat2(0.80, 0.60, -0.60, 0.80);

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  vec2 g = fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
  return normalize(g + vec2(0.0001));
}

// Analytical C2-continuous 2D quintic gradient noise: returns vec3(val_01, dVal/dx, dVal/dy)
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

// Decoupled conductor Fresnel evaluator: full complex-IOR (n + ik) at full_spectral,
// or faster F0-derived Schlick approximation when evalQuality <= 0.75
vec3 evalConductorFresnel(float cosTheta, vec3 n, vec3 k, float evalQuality) {
  float c = clamp(cosTheta, 0.001, 1.0);
  if (evalQuality < 0.75) {
    vec3 f0Num = (n - vec3(1.0)) * (n - vec3(1.0)) + k * k;
    vec3 f0Den = (n + vec3(1.0)) * (n + vec3(1.0)) + k * k;
    vec3 F0 = clamp(f0Num / max(vec3(0.0001), f0Den), 0.0, 1.0);
    return F0 + (vec3(1.0) - F0) * pow(1.0 - c, 5.0);
  }
  float c2 = c * c;
  vec3 n2k2 = n * n + k * k;
  vec3 twoNC = 2.0 * n * c;
  vec3 rs = (n2k2 - twoNC + vec3(c2)) / max(vec3(0.0001), n2k2 + twoNC + vec3(c2));
  vec3 rp = (n2k2 * c2 - twoNC + vec3(1.0)) / max(vec3(0.0001), n2k2 * c2 + twoNC + vec3(1.0));
  return clamp(0.5 * (rs + rp), 0.0, 1.0);
}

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

vec3 metalToneMap(vec3 x) {
  vec3 a = max(vec3(0.0), x);
  vec3 hi = vec3(1.0) - exp(-max(vec3(0.0), a - vec3(0.76)) * 1.45);
  return mix(a, vec3(0.76) + hi * 0.24, step(vec3(0.76), a));
}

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

  // --- 1. CONTINUOUS PARAMETRIC GEOMETRY LAYER (FILLET, BEVEL WIDTH, CHAMFER SHARPNESS, ENGRAVING) ---
  float bevelDp = max(1.6, uGeom.x);
  float chamferSharp = clamp(uGeom.y, 0.0, 1.0);
  float cornerR = clamp(uGeom.z * pxScale, 2.0, min(halfSize.x, halfSize.y));
  float engraveDepth = clamp(uGeom.w, 0.2, 1.2);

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

  // Morph continuously between crisp 2-facet machined chamfer (Retina/Leica, sharp=1.0)
  // and smooth organic rolled edge (Canon EOS 50e, sharp=0.28)
  float edgeFeather = mix(1.05, 0.32, chamferSharp);
  float inBevel = smoothstep(bevelDp + edgeFeather, bevelDp - edgeFeather * 0.85, eDp);
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float secondaryFacet = smoothstep(0.54, 0.86, tBevel) * chamferSharp;
  float sharpSlope = mix(0.46, 0.82, pow(max(0.0001, tBevel), 1.08)) + secondaryFacet * 0.28;
  float organicSlope = sin(tBevel * 1.48) * 0.64;
  float chamferSlope = inBevel * mix(organicSlope, sharpSlope, chamferSharp);

  // Parting groove scales smoothly with engravingDepth & chamfer sharpness
  float stepCenter = bevelDp + mix(1.05, 0.70, chamferSharp);
  float stepDelta = eDp - stepCenter;
  float grooveWidth = mix(0.18, 0.092, chamferSharp);
  float stepGroove = exp(-(stepDelta * stepDelta) / grooveWidth) * engraveDepth;
  float stepSlope = -stepDelta * stepGroove * mix(0.72, 1.35, chamferSharp);

  // --- 2. CONTINUOUS MICROSTRUCTURE & AGEING LAYERS WITH DEPTH PARALLAX ---
  float satinMask = 1.0 - inBevel * mix(0.55, 0.84, chamferSharp);
  float sheetOffset = uContinuousParallax * (uCardOffsetPx - uScrollPx * 0.56);
  vec2 matXy = dpXy + vec2(sheetOffset * satinMask, 0.0);

  float grainAmp = uMicroA.x;
  float grainFreq = max(0.35, uMicroA.y);
  float brushAmp = uMicroA.z;
  float radialPolish = clamp(uFinish.w, 0.0, 1.0);
  float patinaAmt = clamp(uAgeing.x, 0.0, 1.0);
  float oxidationAmt = clamp(uAgeing.y, 0.0, 1.0);
  float wearAmt = clamp(uAgeing.z, 0.0, 1.0);
  float evalQuality = uAgeing.w;

  // Isotropic dual-octave satin micro-peening / bead-blasting
  float aaMed = nyquistAtten(grainFreq, pxScale);
  float aaFine = nyquistAtten(grainFreq * 1.92, pxScale);
  vec3 beadA = gradNoiseD(matXy * grainFreq + vec2(3.1, 7.7));
  vec3 beadB = gradNoiseD(OCT_ROT * (matXy * grainFreq * 1.92) + vec2(14.3, 5.9));
  vec2 beadGrad = beadA.yz * (0.60 * aaMed) + (OCT_ROT_T * beadB.yz) * (0.40 * aaFine);
  float beadVal = mix(0.5, beadA.x, aaMed) * 0.62 + mix(0.5, beadB.x, aaFine) * 0.38;

  // Fine directional satin polish trace (scaled smoothly by brushAmp; 0 on EOS 50e satin Al)
  vec2 brushGrad = vec2(0.0);
  float brushTrace = 0.0;
  if (brushAmp > 0.005) {
    float cAng = cos(uFinish.z);
    float sAng = sin(uFinish.z);
    vec2 bXy = vec2(matXy.x * cAng - matXy.y * sAng, matXy.x * sAng + matXy.y * cAng);
    float aaBr = nyquistAtten(1.60, pxScale);
    vec3 br1 = gradNoiseD(vec2(bXy.x * 0.055, bXy.y * 1.60) + vec2(1.7, 4.3));
    brushTrace = (mix(0.5, br1.x, aaBr) - 0.5) * 0.065 * brushAmp;
    brushGrad = vec2(-sAng, cAng) * (br1.z * 0.14 * aaBr * brushAmp);
  }

  // Concentric CNC lathe-turned tracks (scaled smoothly by radialPolish)
  vec2 dialC = vec2(uBounds.x * 0.5, uBounds.y * 0.5) / pxScale;
  vec2 dRel = matXy - dialC;
  float dRad = length(dRel);
  vec2 radDir = dRel / max(0.5, dRad);
  vec2 tanDir = vec2(-radDir.y, radDir.x);
  vec2 latheGrad = vec2(0.0);
  float latheVar = 0.0;
  if (radialPolish > 0.005) {
    float aaLathe = nyquistAtten(0.75, pxScale);
    float latheWave = (sin(dRad * 4.4) * 0.5 + 0.5) * aaLathe + 0.5 * (1.0 - aaLathe);
    float aaHarm = nyquistAtten(1.45, pxScale);
    float latheHarm = (sin(dRad * 9.2 + 1.1) * 0.5 + 0.5) * aaHarm + 0.5 * (1.0 - aaHarm);
    latheGrad = radDir * (((latheWave - 0.5) * 0.13 + (latheHarm - 0.5) * 0.055) * radialPolish);
    latheVar = ((latheWave - 0.5) * 0.054 + (latheHarm - 0.5) * 0.022) * radialPolish;
  }

  // Organic atmospheric oxide patina bloom & cast micro-dimples (scaled smoothly by patinaAmt)
  float oxBloom = 0.5;
  float oxBurnish = 0.0;
  float softDimple = 0.0;
  vec2 patinaGrad = vec2(0.0);
  if (patinaAmt > 0.005) {
    vec2 oxWarp = vec2(
      gradNoiseD(matXy * 0.015 + vec2(2.3, 8.1)).x - 0.5,
      gradNoiseD(matXy * 0.015 + vec2(11.7, 4.2)).x - 0.5
    ) * 14.0;
    oxBloom = evalQuality > 0.75
        ? fbmRot((matXy + oxWarp) * 0.014 + vec2(3.7, 9.2))
        : gradNoiseD((matXy + oxWarp) * 0.016 + vec2(3.7, 9.2)).x;
    float edgeBurnish = smoothstep(16.0, 2.8, eDp) * (0.45 * wearAmt);
    oxBurnish = clamp(smoothstep(0.30, 0.82, oxBloom) * 0.58 + edgeBurnish, 0.0, 1.0);
    vec3 dimpleN = gradNoiseD(OCT_ROT * (matXy * 0.82) + vec2(14.1, 3.3));
    softDimple = smoothstep(0.76, 0.94, dimpleN.x) * nyquistAtten(0.82, pxScale) * patinaAmt;
    patinaGrad = -(OCT_ROT_T * dimpleN.yz) * (softDimple * 0.065);
  }

  float grainScale = grainAmp * mix(1.0, mix(1.0, 0.62, oxBurnish), patinaAmt);
  vec2 microNormal = beadGrad * grainScale + brushGrad + latheGrad + patinaGrad;

  vec3 N = normalize(vec3(
    n2.x * (chamferSlope + stepSlope) + (u - 0.5) * 0.048 + microNormal.x * satinMask,
    n2.y * (chamferSlope + stepSlope) + (v - 0.5) * 0.056 + microNormal.y * satinMask,
    1.0
  ));
  vec3 V = normalize(vec3((u - 0.5) * 0.16, (v - 0.5) * 0.11, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // --- 3. STUDIO LIGHTING COUPLED TO CAROUSEL PARALLAX ---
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

  // --- 4. CONTINUOUS OPTICAL (n + ik), PIGMENTATION & SURFACE FINISH ---
  vec3 tint = mix(uPigmentTint, uPigmentTint * vec3(1.06, 1.06, 1.06), patinaAmt * oxBurnish);
  float microVar = (beadVal - 0.5) * (0.18 * grainAmp + 0.012)
      + brushTrace
      + latheVar
      + patinaAmt * ((oxBloom - 0.5) * 0.055 - softDimple * 0.048);

  vec3 F0_raw = evalConductorFresnel(1.0, uOptN, uOptK, evalQuality) * tint;
  vec3 F_view_raw = evalConductorFresnel(ndotv, uOptN, uOptK, evalQuality) * tint;
  // High-k aluminium alloys have naturally higher raw Fresnel (~0.92); keep satin ink legibility calibrated smoothly
  float alAtten = smoothstep(4.8, 6.6, uOptK.g);
  vec3 F0 = clamp(F0_raw * mix(1.0, 0.78, alAtten) * (1.0 + microVar * satinMask), vec3(0.32), vec3(0.84));
  vec3 F_view = clamp(F_view_raw * mix(1.0, 0.80, alAtten) * (1.0 + microVar * satinMask), vec3(0.32), vec3(0.94));
  F0 = mix(F0, F0 * 1.07, inBevel * (0.38 + 0.22 * chamferSharp));

  float baseRough = clamp(uFinish.x, 0.08, 0.85);
  float deckRough = mix(baseRough, max(0.22, baseRough - 0.16), patinaAmt * oxBurnish);
  float bevelRough = mix(0.145, 0.068, chamferSharp);
  float surfRough = mix(deckRough, bevelRough, inBevel);

  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlKey = clamp(dot(N, Lkey), 0.0, 1.0);
  float ndotlBounce = clamp(dot(N, Lbounce), 0.0, 1.0);
  float onOxide = oxidationAmt > 0.02 ? orenNayarDiffuse(N, V, Lside, 0.56) : ndotlSide;

  vec3 R = reflect(-V, N);
  vec3 envChrome = sampleChromeEnv(R, surfRough, uEnvContrast, uLightColor);

  // Continuous isotropic + directional linear/radial anisotropic GGX
  float specSideIso = ggxSpec(N, V, Lside, surfRough);
  float specKeyIso = ggxSpec(N, V, Lkey, mix(deckRough + 0.04, bevelRough + 0.035, inBevel));
  float anisoAmt = clamp(uFinish.y, 0.0, 1.0);
  vec2 linDir = vec2(cos(uFinish.z), sin(uFinish.z));
  float specAnisoLin = anisoGGX(N, V, Lside, linDir, 0.22, 0.34);
  float specAnisoRad = radialPolish > 0.01 ? anisoGGX(N, V, Lside, tanDir, 0.10, 0.46) : 0.0;
  float specAniso = mix(specAnisoLin * (0.14 + 0.45 * anisoAmt), specAnisoRad * 0.94, radialPolish) * satinMask;

  vec3 msComp = kullaContyComp(ndotv, surfRough, F0);

  // CNC parting groove cavity AO & lit edge wall
  float grooveAo = 1.0 - stepGroove * (0.34 + 0.14 * sideOpp);
  float grooveLitWall = stepGroove * clamp(-stepDelta * 2.8, 0.0, 1.0) * sideLit;
  float bevelContrast = 1.0 + inBevel * (mix(0.18, 0.28, chamferSharp) * sideLit - mix(0.30, 0.45, chamferSharp) * sideOpp - 0.04 * tBevel);

  vec3 keyLight = mix(vec3(1.02, 1.01, 1.00), uLightColor, 0.46);
  vec3 studioFill = vec3(0.93, 0.96, 1.00);
  vec3 paperBounce = toLinear(clamp(uPaperTint, vec3(0.2), vec3(0.98)));
  vec3 headerBounce = toLinear(clamp(uHeaderTint, vec3(0.08), vec3(0.98)));

  float diffuseTerm = mix(ndotlSide, onOxide, oxidationAmt * (1.0 - oxBurnish * 0.65));
  vec3 velvetBase = F0 * msComp * (
    keyLight * (0.12 + 0.19 * diffuseTerm)
    + studioFill * (0.21 + 0.14 * ndotlKey)
    + envChrome * mix(0.49, 0.78, inBevel) * mix(1.0, 0.84, patinaAmt * (1.0 - oxBurnish))
    + paperBounce * (0.048 * inBevel * ndotlBounce * smoothstep(0.2, 0.9, n2.y))
    + headerBounce * (0.048 * inBevel * smoothstep(0.2, 0.9, -n2.y))
  ) * bevelContrast * grooveAo;

  // Continuous anodized gold inlay inside the lower groove (e.g. Canon EOS 50e USM gold band)
  float inlayGold = uCoating.w * stepGroove * smoothstep(0.4, 0.92, n2.y) * 0.28;
  velvetBase += vec3(0.66, 0.48, 0.15) * inlayGold;

  vec3 chromeSpec = F_view * msComp * (
    keyLight * specSideIso * (0.042 + mix(0.36, 0.58, chamferSharp) * inBevel * sideLit) * mix(1.0, 0.62 + 0.38 * oxBurnish, patinaAmt)
    + keyLight * specAniso * 0.112
    + studioFill * specKeyIso * (0.046 + 0.20 * inBevel)
    + keyLight * (grooveLitWall * 0.34)
  );

  // Outer arris highlight softens organically when chamferSharpness decreases
  float outerRim = smoothstep(mix(1.15, 0.72, chamferSharp), 0.04, eDp);
  vec3 rimHighlight = F_view * keyLight * outerRim * pow(max(0.0001, sideLit), 1.25) * mix(0.30, 0.52, chamferSharp);
  float outerUndercut = 1.0 - outerRim * sideOpp * mix(0.28, 0.42, chamferSharp);

  vec3 totalLin = max(vec3(0.0), (velvetBase + chromeSpec + rimHighlight) * outerUndercut);
  vec3 finalSrgb = clamp(toSrgb(metalToneMap(totalLin)), 0.0, 1.0);

  gl_FragColor = vec4(finalSrgb, outerAlpha);
}
`;

export const MachinedDeckCard: React.FC<MachinedDeckCardProps> = ({
  theme,
  materialComposition,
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

  const targetComp =
    materialComposition ?? resolveMaterialComposition(theme ?? DEFAULT_THEME);
  const targetCompRef = useRef<CameraMaterialComposition>(targetComp);
  const tiltEnabledRef = useRef(tiltReflections);
  const scrollParallaxRef = useRef(scrollParallax);
  const scrollPxRef = useRef(scrollPx);
  const cardOffsetPxRef = useRef(cardOffsetPx);
  const continuousParallaxRef = useRef(continuousParallax);
  const fidelityRef = useRef(resolveEvaluationFidelity(lightweight));

  targetCompRef.current = targetComp;
  tiltEnabledRef.current = tiltReflections;
  scrollParallaxRef.current = scrollParallax;
  scrollPxRef.current = scrollPx;
  cardOffsetPxRef.current = cardOffsetPx;
  continuousParallaxRef.current = continuousParallax;
  fidelityRef.current = resolveEvaluationFidelity(lightweight);

  const tiltRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const morphRef = useRef<{
    comp: CameraMaterialComposition | null;
    scrollP: number;
    scrollPx: number;
    continuousAmt: number;
  }>({
    comp: null,
    scrollP: 0,
    scrollPx: 0,
    continuousAmt: continuousParallax ? 1.0 : 0.0,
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
      paperTint: gl.getUniformLocation(prog, 'uPaperTint'),
      headerTint: gl.getUniformLocation(prog, 'uHeaderTint'),
      tilt: gl.getUniformLocation(prog, 'uTilt'),
      reflMoveAmt: gl.getUniformLocation(prog, 'uReflMoveAmt'),
      scrollParallax: gl.getUniformLocation(prog, 'uScrollParallax'),
      scrollPx: gl.getUniformLocation(prog, 'uScrollPx'),
      cardOffsetPx: gl.getUniformLocation(prog, 'uCardOffsetPx'),
      continuousParallax: gl.getUniformLocation(prog, 'uContinuousParallax'),
      lightColor: gl.getUniformLocation(prog, 'uLightColor'),
      lightDir: gl.getUniformLocation(prog, 'uLightDir'),
      envContrast: gl.getUniformLocation(prog, 'uEnvContrast'),
      optN: gl.getUniformLocation(prog, 'uOptN'),
      optK: gl.getUniformLocation(prog, 'uOptK'),
      finish: gl.getUniformLocation(prog, 'uFinish'),
      microA: gl.getUniformLocation(prog, 'uMicroA'),
      coating: gl.getUniformLocation(prog, 'uCoating'),
      geom: gl.getUniformLocation(prog, 'uGeom'),
      pigmentTint: gl.getUniformLocation(prog, 'uPigmentTint'),
      ageing: gl.getUniformLocation(prog, 'uAgeing'),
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

      // Continuously interpolate all 7 physical material layers (~760ms physical transformation)
      const m = morphRef.current;
      m.comp = stepCompositionMorph(m.comp, targetCompRef.current, dt, 4.0);
      const comp = m.comp;
      const packed = packMaterialForGpu(comp.deck, fidelityRef.current);

      // Synchronize live DOM border radius with the interpolated SDF fillet radius
      const radiusCss = `${packed.geom[2].toFixed(2)}px`;
      if (container.style.borderRadius !== radiusCss) {
        container.style.borderRadius = radiusCss;
        canvas.style.borderRadius = radiusCss;
      }

      const kPar = 1 - Math.exp(-dt * 4.5);
      m.continuousAmt += ((continuousParallaxRef.current ? 1 : 0) - m.continuousAmt) * kPar;
      const kScroll = 1 - Math.exp(-dt * 18);
      m.scrollP += (scrollParallaxRef.current - m.scrollP) * kScroll;
      m.scrollPx += (scrollPxRef.current - m.scrollPx) * kScroll;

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
      gl.uniform3f(uLoc.paperTint, comp.paperRgb[0], comp.paperRgb[1], comp.paperRgb[2]);
      gl.uniform3f(uLoc.headerTint, comp.headerRgb[0], comp.headerRgb[1], comp.headerRgb[2]);
      gl.uniform2f(uLoc.tilt, tiltRef.current.x, tiltRef.current.y);
      gl.uniform1f(uLoc.reflMoveAmt, tiltEnabledRef.current ? 1.0 : 0.0);
      gl.uniform1f(uLoc.scrollParallax, m.scrollP);
      gl.uniform1f(uLoc.scrollPx, m.scrollPx);
      gl.uniform1f(uLoc.cardOffsetPx, cardOffsetPxRef.current);
      gl.uniform1f(uLoc.continuousParallax, m.continuousAmt);
      gl.uniform3f(uLoc.lightColor, comp.lighting.color[0], comp.lighting.color[1], comp.lighting.color[2]);
      gl.uniform3f(uLoc.lightDir, comp.lighting.direction[0], comp.lighting.direction[1], comp.lighting.direction[2]);
      gl.uniform1f(uLoc.envContrast, comp.lighting.envContrast);

      gl.uniform3f(uLoc.optN, packed.optN[0], packed.optN[1], packed.optN[2]);
      gl.uniform3f(uLoc.optK, packed.optK[0], packed.optK[1], packed.optK[2]);
      gl.uniform4f(uLoc.finish, packed.finish[0], packed.finish[1], packed.finish[2], packed.finish[3]);
      gl.uniform4f(uLoc.microA, packed.microA[0], packed.microA[1], packed.microA[2], packed.microA[3]);
      gl.uniform4f(uLoc.coating, packed.coating[0], packed.coating[1], packed.coating[2], packed.coating[3]);
      gl.uniform4f(uLoc.geom, packed.geom[0], packed.geom[1], packed.geom[2], packed.geom[3]);
      gl.uniform3f(uLoc.pigmentTint, packed.pigmentTint[0], packed.pigmentTint[1], packed.pigmentTint[2]);
      gl.uniform4f(uLoc.ageing, packed.ageing[0], packed.ageing[1], packed.ageing[2], packed.ageing[3]);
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

  // Keep paperHex & headerHex props honored even in CSS lightweight fallback
  const fallbackBg = `linear-gradient(135deg, ${headerHex} 0%, ${paperHex} 100%)`;

  return (
    <div
      ref={containerRef}
      className={`relative overflow-hidden ${className}`}
      style={{
        borderRadius: 'var(--rb-deck-radius, 20px)',
        border: lightweight ? '1px solid rgba(90, 96, 102, 0.28)' : undefined,
        boxShadow: lightweight
          ? '0 2px 6px rgba(18, 22, 26, 0.10)'
          : '0 1px 2px rgba(18, 16, 14, 0.24), 3px 6px 14px -6px rgba(20, 18, 16, 0.30)',
        background:
          webglReady && !lightweight
            ? 'transparent'
            : lightweight
              ? fallbackBg
              : 'linear-gradient(135deg, #D5D9DD 0%, #C7CBCF 52%, #B8BDC3 100%)',
      }}
    >
      {!lightweight && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ borderRadius: 'var(--rb-deck-radius, 20px)' }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
