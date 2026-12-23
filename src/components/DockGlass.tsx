import React, { useEffect, useRef, useState } from 'react';
import { DockTab, ThemeSpec } from '../types/rollbook';
import { deriveThemeTokens } from '../lib/theme';

export type ChamferFinish = 'glossy' | 'satin' | 'matte';

export type GlassMaterial = 'crown' | 'float' | 'flint' | 'sapphire';

export interface GlassMaterialSpec {
  id: GlassMaterial;
  label: string;
  code: string;
  summary: string;
  ior: [number, number, number];
  sigma: [number, number, number];
}

export const GLASS_MATERIALS: Record<GlassMaterial, GlassMaterialSpec> = {
  crown: {
    id: 'crown',
    label: 'Crown',
    code: 'N-BK7 · n 1.52 · Vd 64',
    summary: 'Classic low-dispersion optical lens glass with crisp, water-white clarity and soft reflections.',
    ior: [1.513, 1.517, 1.525],
    sigma: [0.14, 0.10, 0.13],
  },
  float: {
    id: 'float',
    label: 'Float',
    code: 'Soda-Lime · n 1.52 · Fe²⁺',
    summary: '10mm beveled architectural glass with authentic iron-tinted emerald edge absorption.',
    ior: [1.515, 1.523, 1.536],
    sigma: [0.42, 0.14, 0.30],
  },
  flint: {
    id: 'flint',
    label: 'Flint',
    code: 'SF11 · n 1.78 · Vd 26',
    summary: 'Dense high-index optical flint crystal with vivid prismatic Cauchy dispersion and bright bevel fire.',
    ior: [1.745, 1.785, 1.842],
    sigma: [0.22, 0.17, 0.24],
  },
  sapphire: {
    id: 'sapphire',
    label: 'Sapphire',
    code: 'Al₂O₃ · n 1.77 · Vd 72',
    summary: 'Watch-crystal corundum with blazing high-index mirror brilliance and razor-sharp apochromatic edges.',
    ior: [1.762, 1.768, 1.778],
    sigma: [0.12, 0.11, 0.10],
  },
};

export const GLASS_MATERIAL_ORDER: GlassMaterial[] = ['crown', 'float', 'flint', 'sapphire'];

export const CHAMFER_MATTE_AMT: Record<ChamferFinish, number> = {
  glossy: 0.0,
  satin: 0.35,
  matte: 1.0,
};

export interface DockNavItem {
  id: DockTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface DockGlassProps {
  items: DockNavItem[];
  activeTab: DockTab;
  theme: ThemeSpec;
  chamferFinish: ChamferFinish;
  glassMaterial: GlassMaterial;
  topFaceReflection: boolean;
  onSelect: (tab: DockTab) => void;
}

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Physically based 10mm planar beveled crystal glass over metallic automotive paint.
// True angle-driven hemispherical reflections (R = reflect(-V, N)) with high-contrast
// negative fill, crisp 26.6 deg planar bevel facet with micro-arris, Snell refraction &
// Cauchy dispersion, and multi-layer automotive paint (metallic flop + 2-depth candy flakes).
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPigmentTex;
uniform sampler2D uSilverTex;
uniform vec2 uBounds;
uniform float uShift;
uniform vec3 uDockRgb;
uniform vec3 uDockGlow;
uniform float uUseNativeOxblood;
uniform float uReflMoveAmt;
uniform float uMatteAmt;
uniform float uSparkleAmt;
uniform float uPlateShiftPx;
uniform vec2 uTilt;
uniform vec3 uGlassIor;
uniform vec3 uGlassSigma;
uniform float uTopReflAmt;

const float PI = 3.14159265;

vec3 toLinear(vec3 s) {
  return pow(max(vec3(0.0001), s), vec3(2.2));
}

vec3 toSrgb(vec3 l) {
  return pow(max(vec3(0.0001), l), vec3(1.0 / 2.2));
}

// C1-continuous filmic shoulder: exact 1:1 linear below 0.65, smooth HDR compression above
vec3 opticalToneMap(vec3 c) {
  vec3 lo = min(c, vec3(0.65));
  vec3 hi = max(vec3(0.0), c - vec3(0.65));
  return lo + (hi * 0.35) / (hi + vec3(0.35));
}

vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// Real 10mm beveled glass thickness profile z(d) in units of radius:
// Flat table (h = 0.36r) -> micro-polished arris at shoulderD = 0.273 -> flat planar 26.6 deg
// bevel facet (slope = 0.50) dropping to 0.223r -> crisp polished outer vertical edge wall.
float glassHeight(float d) {
  float dc = clamp(d, 0.0, 1.0);
  float shoulderD = 0.273;
  float arrisW = 0.022; // ~0.7dp microscopic polished facet transition
  float tArris = clamp((shoulderD + arrisW - dc) / (2.0 * arrisW), 0.0, 1.0);
  float sInt = tArris * tArris * tArris * (1.0 - 0.5 * tArris);
  float drop = (dc < shoulderD - arrisW)
      ? ((shoulderD - arrisW - dc) + arrisW)
      : (2.0 * arrisW * sInt);
  float outerWall = smoothstep(0.042, 0.0, dc);
  return 0.36 - 0.50 * drop - 0.045 * outerWall * outerWall;
}

// Exact analytical slope dz/dd matching glassHeight(d)
float glassSlope(float d) {
  float dc = clamp(d, 0.0, 1.0);
  float shoulderD = 0.273;
  float arrisW = 0.022;
  float inBevel = smoothstep(shoulderD + arrisW, shoulderD - arrisW, dc);
  float outerLip = smoothstep(0.042, 0.0, dc);
  return 0.50 * inBevel + 2.35 * pow(max(0.0001, outerLip), 1.55);
}

// Subtle float-glass roll wave, annealing striae, and ground-bevel micro-abrasion (dp space)
float surfaceImperfection(vec2 dpXy, float inBevel, float matteAmt) {
  float floatWave = (vnoise(dpXy * 0.038 + vec2(2.7, 6.1)) - 0.5) * 0.0014;
  float striae = (vnoise(vec2(dpXy.x * 0.10 + dpXy.y * 0.03, dpXy.y * 0.14) + vec2(11.3, 4.1)) - 0.5) * 0.0008;
  float bevelGrit = (vnoise(dpXy * 0.90 + vec2(17.4, 8.2)) - 0.5) * 0.0022 * inBevel * (0.10 + 0.90 * matteAmt);
  return floatWave + striae + bevelGrit;
}

float pillSdf(vec2 pt, float pillCx, float radius, float pillHalfW, float pillHalfH, float pillR) {
  vec2 q = abs(pt - vec2(pillCx, radius)) - vec2(pillHalfW - pillR, pillHalfH - pillR);
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - pillR;
}

vec3 tintPigment(vec3 raw) {
  if (uUseNativeOxblood > 0.5) return raw;
  float ref = 0.472;
  vec3 s = (uDockRgb / ref) * 0.72 + 0.30;
  vec3 o = uDockRgb - s * ref;
  float lum = dot(raw, vec3(0.35, 0.35, 0.30));
  vec3 mono = vec3(raw.r * 0.65 + lum * 0.35);
  return clamp(mono * s + o, 0.0, 1.0);
}

vec3 evalSubstrateLinear(vec2 coord, float pillCx, float radius, float pillHalfW, float pillHalfH, float pillR) {
  vec2 lo = vec2(1.0, 1.0);
  vec2 hi = max(lo, uBounds - vec2(1.0, 1.0));
  vec2 c = clamp(coord, lo, hi);

  vec2 pigUv = vec2(fract((c.x - uPlateShiftPx) / max(1.0, uBounds.x)), c.y / max(1.0, uBounds.y));
  vec3 pigCol = toLinear(tintPigment(texture2D(uPigmentTex, pigUv).rgb));

  float d = pillSdf(c, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float silMask = 1.0 - smoothstep(-1.0, 1.0, d);
  if (silMask > 0.001) {
    vec2 silUv = clamp(
      vec2(
        (c.x - (pillCx - pillHalfW)) / max(1.0, 2.0 * pillHalfW),
        (c.y - (radius - pillHalfH)) / max(1.0, 2.0 * pillHalfH)
      ),
      vec2(0.0),
      vec2(1.0)
    );
    vec3 silCol = toLinear(texture2D(uSilverTex, silUv).rgb);
    return mix(pigCol, silCol, silMask);
  }
  return pigCol;
}

// Exact unpolarized dielectric Fresnel reflectance F(cosTi, n1 -> n2)
float fresnelDielectric(float cosTi, float n1, float n2) {
  float ci = clamp(cosTi, 0.0, 1.0);
  float eta = n1 / n2;
  float sin2Tt = eta * eta * max(0.0, 1.0 - ci * ci);
  if (sin2Tt >= 1.0) return 1.0; // Total Internal Reflection
  float ct = sqrt(max(0.0, 1.0 - sin2Tt));
  float rs = (n1 * ci - n2 * ct) / max(0.0001, n1 * ci + n2 * ct);
  float rp = (n2 * ci - n1 * ct) / max(0.0001, n2 * ci + n1 * ct);
  return clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
}

// Exact 3D vector Snell refraction ray T (unit vector inside glass, pointing toward -z)
vec3 snellRefractDir(vec3 N, vec3 V, float ior) {
  float ndotv = clamp(dot(N, V), 0.001, 1.0);
  float eta = 1.0 / ior;
  float k = max(0.0, 1.0 - eta * eta * (1.0 - ndotv * ndotv));
  return normalize(-eta * V + (eta * ndotv - sqrt(k)) * N);
}

// Lateral ray displacement & exact optical path length L through local glass thickness h
vec3 traceSlabRay(vec3 N, vec3 V, float ior, float h) {
  vec3 T = snellRefractDir(N, V, ior);
  float pathL = h / max(0.25, -T.z);
  float eta = 1.0 / ior;
  float tz0 = -sqrt(max(0.1, 1.0 - eta * eta * (1.0 - V.z * V.z)));
  float path0 = h / max(0.25, -tz0);
  vec2 dxy = T.xy * pathL - (-eta * V.xy) * path0;
  return vec3(dxy.x, dxy.y, pathL);
}

// Energy-conserving Cook-Torrance GGX specular BRDF (Trowbridge-Reitz D + Smith Schlick-GGX G)
float cookTorranceGGX(vec3 N, vec3 V, vec3 L, float rough, float ior) {
  float ndotl = clamp(dot(N, L), 0.0, 1.0);
  float ndotv = clamp(dot(N, V), 0.001, 1.0);
  if (ndotl <= 0.0001) return 0.0;
  vec3 H = normalize(L + V);
  float ndoth = clamp(dot(N, H), 0.0, 1.0);
  float vdoth = clamp(dot(V, H), 0.0, 1.0);

  float a = max(0.032, rough * rough);
  float a2 = a * a;
  float dDen = ndoth * ndoth * (a2 - 1.0) + 1.0;
  float D = a2 / max(0.0001, PI * dDen * dDen);

  float k = rough + 1.0;
  k = (k * k) * 0.125;
  float gV = ndotv / (ndotv * (1.0 - k) + k);
  float gL = ndotl / (ndotl * (1.0 - k) + k);
  float G = gV * gL;

  float F = fresnelDielectric(vdoth, 1.0, ior);
  return min(12.0, (D * G * F) / max(0.002, 4.0 * ndotv * ndotl)) * ndotl;
}

// Anisotropic brushed silver conductor GGX
float anisoBrushedGGX(vec3 N, vec3 V, vec3 L, float ax, float ay) {
  float ndotl = clamp(dot(N, L), 0.0, 1.0);
  if (ndotl <= 0.0001) return 0.0;
  vec3 H = normalize(L + V);
  float hx = H.x / max(0.04, ax);
  float hy = H.y / max(0.04, ay);
  float hz = max(0.001, H.z);
  float denom = hx * hx + hy * hy + hz * hz;
  return min(6.0, (1.0 / (PI * ax * ay * denom * denom)) * ndotl);
}

// True angle-driven hemispherical studio/window reflection map (R = reflect(-V, N) + tiny ~3% room parallax).
// Flat center looks squarely into calm dark overhead negative fill (zero broad distracting glare),
// while the ~26.6 deg planar bevel swings R by ~53 deg straight into the warm upper-left key window,
// cool right sky fill, upper architectural lintel, and warm cream-paper bounce below.
vec3 sampleSurroundingsRadiance(vec3 R, float isoX, float isoY, float reflShift, float tiltX, float tiltY, float rough, float topReflAmt) {
  float ex = R.x + isoX * 0.028 + reflShift * 0.11 - tiltX * 0.36;
  float ey = R.y + isoY * 0.045 - tiltY * 0.30;
  float blur = 0.024 + rough * 0.50;

  // 1. Primary warm upper-left architectural window (~4550K) positioned strictly on the bevel reflection cone
  float sL = ex + 0.32 * ey;
  float winLX = smoothstep(-1.52 - blur, -1.36 + blur * 0.35, sL)
      - smoothstep(-0.68 - blur * 0.35, -0.58 + blur, sL);
  float winLY = smoothstep(-1.26 - blur, -1.06 + blur * 0.35, ey)
      - smoothstep(0.24 - blur * 0.35, 0.40 + blur, ey);
  float winL = clamp(winLX * winLY, 0.0, 1.0);
  // Crisp architectural mullion crossbars inside the primary window
  float mH = (ey + 0.34) / (0.042 + rough * 0.14);
  float mV = (sL + 1.02) / (0.036 + rough * 0.12);
  float mullionL = max(0.16, 1.0 - (0.76 * exp(-(mH * mH)) + 0.52 * exp(-(mV * mV))) * (1.0 - rough * 0.58));
  float fL = (sL + 0.62) / (0.09 + rough * 0.18);
  float frameOccL = exp(-(fL * fL)) * 0.64;

  // 2. Secondary cool right sky window (~6200K, ~42% luminance of primary left window)
  float sR = ex - 0.28 * ey;
  float winRX = smoothstep(0.60 - blur, 0.72 + blur * 0.35, sR)
      - smoothstep(1.38 - blur * 0.35, 1.54 + blur, sR);
  float winRY = smoothstep(-1.20 - blur, -1.00 + blur * 0.35, ey)
      - smoothstep(0.22 - blur * 0.35, 0.38 + blur, ey);
  float winR = clamp(winRX * winRY, 0.0, 1.0);
  float mR = (ey + 0.24) / (0.055 + rough * 0.16);
  float sillR = max(0.32, 1.0 - 0.55 * exp(-(mR * mR)) * (1.0 - rough * 0.55));
  float fR = (sR - 0.64) / (0.10 + rough * 0.18);
  float frameOccR = exp(-(fR * fR)) * 0.50;

  // 3. Crisp upper architectural skylight strip along high negative ey (catches top bevel plane cleanly)
  float skyStrip = (smoothstep(-1.16 - blur, -0.96 + blur * 0.35, ey) - smoothstep(-0.76 - blur * 0.35, -0.64 + blur, ey))
      * smoothstep(1.08, 0.15, abs(ex + 0.12));

  // 4. Overhead dark negative fill with optional sleek diagonal glass reflection & gentle ceiling sheen
  float negX = ex / (0.58 + rough * 0.22);
  float negY = (ey + 0.02) / (0.54 + rough * 0.22);
  float negFill = exp(-(negX * negX + negY * negY));
  float roomOcc = clamp(negFill * mix(0.96, 0.92, topReflAmt) + frameOccL + frameOccR, 0.0, 0.985);

  // Subtle diagonal overhead room-ceiling gradient + slim architectural reflection ribbon on flat table
  float flatDiag = ex * 0.84 + ey * 0.54;
  float flatSoftGrad = smoothstep(0.24 + blur, -0.34 - blur, flatDiag) * negFill;
  float ribPos = (flatDiag + 0.16) / (0.11 + rough * 0.24);
  float flatSlimRibbon = exp(-(ribPos * ribPos)) * negFill * (1.0 - rough * 0.45);
  vec3 flatTableSheen = vec3(1.04, 0.99, 0.92) * (flatSoftGrad * 0.34 + flatSlimRibbon * 0.56) * topReflAmt;

  // 5. Warm #F6F3EB cream-paper bounce below horizon (naturally catches bottom bevel where R.y > 0.50)
  float groundBand = smoothstep(0.50 - blur * 0.5, 0.82 + blur * 0.5, ey);
  vec3 groundBounce = vec3(0.925, 0.900, 0.836) * groundBand * 0.58;

  vec3 warmWindow = vec3(4.35, 3.70, 2.76) * winL * mullionL;
  vec3 coolWindow = vec3(1.60, 1.78, 2.00) * winR * sillR;
  vec3 topLintel = vec3(1.18, 1.15, 1.08) * skyStrip * 0.72;
  vec3 roomBase = mix(vec3(0.012, 0.014, 0.018), vec3(0.10, 0.10, 0.098), smoothstep(0.55, -0.75, ey)) * (1.0 - roomOcc);

  return roomBase + flatTableSheen + warmWindow + coolWindow + topLintel + groundBounce;
}

// 3D stochastic microfacet metallic flake evaluation inside the candy clearcoat
float evalFlakeGlint(vec2 cell, vec3 H_in, float flakeSpread, float coneWidth, float densityThresh) {
  vec3 h = hash32(cell);
  float densityGate = smoothstep(densityThresh, 0.98, h.z);
  vec3 nf = normalize(vec3((h.x - 0.5) * flakeSpread, (h.y - 0.5) * flakeSpread, 1.0));
  float ndh = clamp(dot(nf, H_in), 0.0, 1.0);
  float sin2 = max(0.0, 1.0 - ndh * ndh);
  return exp(-sin2 / max(0.0004, coneWidth)) * densityGate;
}

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);

  float radius = max(1.0, uBounds.y * 0.5);
  float pxPerDp = radius / 32.0;
  vec2 dpXy = xy / pxPerDp;
  vec2 p = xy - uBounds * 0.5;
  float spanX = max(0.0, uBounds.x * 0.5 - radius);
  vec2 radial = p - vec2(clamp(p.x, -spanX, spanX), 0.0);
  float len = length(radial);

  float outerAlpha = 1.0 - smoothstep(radius - 0.85, radius + 0.35, len);
  if (outerAlpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 n2 = radial / max(0.0005, len);
  float d = clamp(1.0 - len / radius, 0.0, 1.0);
  float eDp = d * 32.0;
  float u = xy.x / max(1.0, uBounds.x);
  float v = xy.y / max(1.0, uBounds.y);
  float isoX = p.x / radius;
  float isoY = p.y / radius;

  // --- 1. REAL 10MM PLANAR BEVELED GLASS GEOMETRY + FLOAT-GLASS IMPERFECTIONS ---
  float shoulderD = 0.273;
  float arrisW = 0.022;
  float inBevel = smoothstep(shoulderD + arrisW, shoulderD - arrisW, d);
  float outerWall = smoothstep(0.042, 0.0, d);
  float hCenter = glassHeight(d);
  float geomSlope = glassSlope(d);

  // Subtle physical float-glass wave & bevel micro-grinding normal perturbation
  float impEps = 0.65;
  float impC = surfaceImperfection(dpXy, inBevel, uMatteAmt);
  float impX = surfaceImperfection(dpXy + vec2(impEps, 0.0), inBevel, uMatteAmt);
  float impY = surfaceImperfection(dpXy + vec2(0.0, impEps), inBevel, uMatteAmt);
  vec2 impGrad = vec2(impX - impC, impY - impC) / impEps * 16.0;

  // True planar top (zero fake dome!) -> crisp 26.6 deg planar bevel -> polished outer vertical edge
  vec3 N = normalize(vec3(
    n2.x * geomSlope + impGrad.x,
    n2.y * geomSlope + impGrad.y,
    1.0
  ));
  float slabH = max(2.0 * pxPerDp, (hCenter + impC * 2.0) * radius);

  // Viewing ray V (subtle phone-distance perspective)
  vec3 V = normalize(vec3((u - 0.5) * 0.18, (v - 0.5) * 0.10, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // --- 2. EXACT SPECTRAL FRESNEL & CAUCHY DISPERSION (MATERIAL-DRIVEN IOR) ---
  float nR = uGlassIor.r;
  float nG = uGlassIor.g;
  float nB = uGlassIor.b;

  vec3 F_enter = vec3(
    fresnelDielectric(ndotv, 1.0, nR),
    fresnelDielectric(ndotv, 1.0, nG),
    fresnelDielectric(ndotv, 1.0, nB)
  );
  vec3 T_enter = vec3(1.0) - F_enter;

  // --- 3. EXACT VECTOR SNELL REFRACTION & CAUCHY RGB DISPERSION ---
  float opticalDepth = slabH * (1.15 + 0.55 * F_enter.g);
  vec3 rayR = traceSlabRay(N, V, nR, opticalDepth);
  vec3 rayG = traceSlabRay(N, V, nG, opticalDepth);
  vec3 rayB = traceSlabRay(N, V, nB, opticalDepth);

  vec2 sampleAt = xy + rayG.xy;
  vec2 sampleR = xy + rayG.xy + (rayR.xy - rayG.xy) * 2.6;
  vec2 sampleB = xy + rayG.xy + (rayB.xy - rayG.xy) * 2.6;

  // Recessed silver selector plate geometry
  float inset = radius * 0.1875;
  float cellW = (uBounds.x - 2.0 * inset) / 5.0;
  float pillCx = inset + (uShift + 0.5) * cellW;
  float pillHalfW = max(1.0, cellW * 0.5 - radius * 0.03125);
  float pillHalfH = max(1.0, radius - inset);
  float pillR = min(pillHalfH, radius * 0.75);

  vec3 subG = evalSubstrateLinear(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  vec3 subDisp = vec3(
    evalSubstrateLinear(sampleR, pillCx, radius, pillHalfW, pillHalfH, pillR).r,
    subG.g,
    evalSubstrateLinear(sampleB, pillCx, radius, pillHalfW, pillHalfH, pillR).b
  );
  vec3 dispDelta = subDisp - subG;

  // Acid-etched / ground bevel finish (Walter microfacet transmission scatter ONLY on the bevel facet)
  float surfRough = mix(0.036, mix(0.044, 0.32, uMatteAmt), inBevel);
  float frostWeight = uMatteAmt * inBevel;
  vec3 subAlbedo = subDisp;
  if (frostWeight > 0.01) {
    vec3 mj = hash32(xy);
    float scatterConePx = slabH * surfRough * (1.0 - 1.0 / nG) * 1.50;
    vec2 jit = (mj.xy - 0.5) * scatterConePx * 1.25;
    vec3 f0 = evalSubstrateLinear(sampleAt + jit, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f1 = evalSubstrateLinear(sampleAt + vec2(scatterConePx, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f2 = evalSubstrateLinear(sampleAt - vec2(scatterConePx, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f3 = evalSubstrateLinear(sampleAt + vec2(0.0, scatterConePx), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f4 = evalSubstrateLinear(sampleAt - vec2(0.0, scatterConePx), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 frosted = (f0 + f1 + f2 + f3 + f4) * 0.20;
    subAlbedo = mix(subG, frosted, frostWeight * 0.70) + dispDelta * (1.0 - frostWeight * 0.35);
  }

  float pillDist = pillSdf(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pillFeather = (0.80 + 2.0 * frostWeight) * pxPerDp;
  float silver = 1.0 - smoothstep(-pillFeather, pillFeather, pillDist);
  float pigment = 1.0 - silver;

  // --- 4. LIGHTING: UPPER-LEFT ~19 DEG IN-PLANE LIGHT + ANGULAR WINDOWS + CREAM PAPER BOUNCE ---
  vec3 Lside = normalize(vec3(-0.88 + uTilt.x * 0.26 * uSparkleAmt, -0.34 + uTilt.y * 0.22 * uSparkleAmt, 0.33));
  vec3 Lbounce = normalize(vec3(0.12, 0.92, 0.37));
  vec3 creamPaperLin = vec3(0.925, 0.900, 0.836);
  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);
  float bottomFacing = clamp(dot(N, Lbounce), 0.0, 1.0);

  // Recessed silver plate pocket shadow cast along the upper-left in-plane light
  float pillShadowDist = pillSdf(sampleAt - sideDir2 * (2.4 * pxPerDp), pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pocketShadow = smoothstep(4.0 * pxPerDp, -0.4 * pxPerDp, pillShadowDist) * pigment;

  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float F_sideIn = fresnelDielectric(ndotlSide, 1.0, nG);

  // Substrate illuminance: refracted warm 4550K upper-left light + ambient room + subtle bottom paper bounce
  vec3 E_side = vec3(1.16, 1.01, 0.83) * (1.0 - F_sideIn) * (0.28 + 0.72 * ndotlSide) * (1.0 - pocketShadow * 0.48);
  vec3 E_bounce = creamPaperLin * (0.08 * inBevel * smoothstep(0.15, 0.90, n2.y));
  float wallHemisphere = 1.0 - 0.26 * smoothstep(0.14, 0.0, d) * (0.40 + 0.60 * sideOpp);
  vec3 E_sub = (E_side + E_bounce + vec3(0.74, 0.73, 0.72)) * wallHemisphere;

  // --- 5. BEER-LAMBERT OPTICAL VOLUME & OUTER VERTICAL-EDGE ATTENUATION ---
  vec3 T_viewIn = snellRefractDir(N, V, nG);
  vec3 T_sideIn = snellRefractDir(N, Lside, nG);
  float pathOut = rayG.z / radius;
  float pathIn = (slabH / max(0.28, -T_sideIn.z)) / radius;
  // Real 10mm glass vertical outer wall traps grazing light over a long lateral TIR path -> crisp dark perimeter edge
  float edgeLongPath = outerWall * (2.85 + 1.80 * sideOpp) * (1.0 - 0.40 * uMatteAmt);
  float totalPath = pathOut + pathIn + edgeLongPath;
  // Material-specific Beer-Lambert optical glass absorption spectrum
  vec3 sigmaGlass = uGlassSigma;
  vec3 beerGlass = exp(-sigmaGlass * totalPath);

  // --- 6. AUTOMOTIVE METALLIC PAINT BRDF (VELVET FLOP + CANDY METALLIC SHEEN) & BRUSHED SILVER ---
  vec3 V_in = -T_viewIn;
  vec3 L_inSide = -T_sideIn;
  vec3 H_in = normalize(L_inSide + V_in);

  // Subtle micro-crowned substrate normal beneath the flat glass for classic, understated metallic flop
  vec3 nPaint = normalize(vec3(isoX * 0.020 + (uShift - 2.0) * 0.012, isoY * 0.040, 1.0));
  float ndhPaint = clamp(dot(nPaint, H_in), 0.0, 1.0);
  float flopTravel = clamp(1.0 - ndhPaint, 0.0, 1.0);

  // Candy-coat chromatic dye filter derived directly from the active dock theme pigment
  float maxPig = max(0.06, max(subG.r, max(subG.g, subG.b)));
  vec3 candyDye = pow(max(vec3(0.02), subG / maxPig), vec3(0.78));

  // Rich classic metallic flop: deep saturated velvet at travel angles, refined silky sheen toward light
  vec3 deepVelvet = pow(max(vec3(0.0001), subAlbedo), vec3(1.24)) * 0.86;
  vec3 paintBase = mix(subAlbedo, deepVelvet, smoothstep(0.05, 0.28, flopTravel) * 0.65);
  // Smooth continuous metallic microflake sheen lobe (restrained so the flat pane stays deep and classic)
  float aFlop = 0.34;
  float aFlop2 = aFlop * aFlop;
  float flopDen = ndhPaint * ndhPaint * (aFlop2 - 1.0) + 1.0;
  float metallicContinuum = clamp(aFlop2 / max(0.001, PI * flopDen * flopDen), 0.0, 1.8);
  vec3 candyFlopSheen = pigment * candyDye * vec3(1.06, 0.92, 0.78) * metallicContinuum * 0.065 * (1.0 - pocketShadow * 0.55);

  vec3 baseReflectance = mix(subAlbedo * E_sub, paintBase * E_sub + candyFlopSheen, pigment);

  // Anisotropic brushed silver selector plate BRDF
  float brushSpec = anisoBrushedGGX(vec3(0.0, 0.0, 1.0), V_in, L_inSide, 0.16, 0.56);
  float pillRimMask = smoothstep(-2.6 * pxPerDp, -0.9 * pxPerDp, pillDist) * (1.0 - smoothstep(-0.9 * pxPerDp, 0.2 * pxPerDp, pillDist));
  vec2 pillEdgeVec = sampleAt - vec2(clamp(sampleAt.x, pillCx - (pillHalfW - pillR), pillCx + (pillHalfW - pillR)), radius);
  float pillRimLit = clamp(dot(normalize(pillEdgeVec + vec2(0.0001, 0.0001)), sideDir2), 0.0, 1.0);
  vec3 silverSpec = silver * (vec3(0.96, 0.92, 0.84) * brushSpec * 0.12
      + vec3(1.00, 0.92, 0.78) * pillRimMask * (0.05 + 0.18 * pillRimLit));

  // --- 7. ULTRA-DENSE TWO-DEPTH METALLIC MICRO-SHEEN (MERGED SILKY FLAKES + WHISPER MICRO-GLINTS) ---
  vec3 texAvg = (
    evalSubstrateLinear(sampleAt + vec2(1.2, 0.0) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt - vec2(1.2, 0.0) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt + vec2(0.0, 1.2) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt - vec2(0.0, 1.2) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR)
  ) * 0.25;
  float grainBoost = smoothstep(0.003, 0.032, dot(subG - texAvg, vec3(0.2126, 0.7152, 0.0722)));
  float flakeDensity = 0.62 + 0.38 * grainBoost;

  // Dense sub-dp primary metallic dust layer (0.50dp cells, high fill -> merges into liquid metallic sheen)
  vec2 flakeCellA = floor((sampleAt - vec2(uPlateShiftPx, 0.0)) / (0.50 * pxPerDp));
  float gA0 = evalFlakeGlint(flakeCellA, H_in, 0.92, 0.078, 0.14);
  float gAN = evalFlakeGlint(flakeCellA + vec2(1.0, 0.0), H_in, 0.92, 0.115, 0.14);
  float gAS = evalFlakeGlint(flakeCellA - vec2(1.0, 0.0), H_in, 0.92, 0.115, 0.14);
  float gAE = evalFlakeGlint(flakeCellA + vec2(0.0, 1.0), H_in, 0.92, 0.115, 0.14);
  float gAW = evalFlakeGlint(flakeCellA - vec2(0.0, 1.0), H_in, 0.92, 0.115, 0.14);
  float silkySheen = (gA0 * 0.36 + (gAN + gAS + gAE + gAW) * 0.16);
  float microSpark = pow(max(0.0001, gA0), 3.4) * (1.0 - 0.72 * frostWeight);
  vec3 sheenTint = mix(candyDye * 1.12, vec3(1.00, 0.88, 0.68), 0.28);

  // Deeper dense suspended metallic layer (0.78dp cells + subtle parallax + double candy dye absorption)
  vec2 deepParallax = T_viewIn.xy * (1.35 * pxPerDp);
  vec2 flakeCellB = floor((sampleAt + deepParallax - vec2(uPlateShiftPx, 0.0)) / (0.78 * pxPerDp) + vec2(37.2, 19.7));
  float gB0 = evalFlakeGlint(flakeCellB, H_in, 1.18, 0.098, 0.18);
  float gBN = evalFlakeGlint(flakeCellB + vec2(1.0, 0.0), H_in, 1.18, 0.130, 0.18);
  float gBS = evalFlakeGlint(flakeCellB - vec2(1.0, 0.0), H_in, 1.18, 0.130, 0.18);
  float deepSheen = gB0 * 0.50 + (gBN + gBS) * 0.25;
  vec3 deepTint = candyDye * candyDye * vec3(1.18, 1.02, 0.88);

  float flakeShadow = 1.0 - pocketShadow * 0.58;
  vec3 flakeRadiance = pigment * uSparkleAmt * flakeDensity * flakeShadow
      * (sheenTint * (silkySheen * 0.26 + microSpark * 0.42)
         + deepTint * (deepSheen * 0.24 * (1.0 - 0.45 * frostWeight)));

  vec3 transmittedRadiance = (baseReflectance + silverSpec + flakeRadiance) * beerGlass * T_enter;

  // --- 8. REAL SECOND-SURFACE INTERNAL REFLECTION & OPPOSING-BEVEL TIR LIGHT PIPING ---
  float tanTt = length(T_viewIn.xy) / max(0.30, -T_viewIn.z);
  vec2 ghostOffset = -n2 * (2.0 * slabH * tanTt);
  vec3 ghostSub = evalSubstrateLinear(sampleAt + ghostOffset, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float F_internal = fresnelDielectric(clamp(N.z, 0.0, 1.0), nG, 1.0);
  float outerGhostLine = exp(-((eDp - 2.3) * (eDp - 2.3)) / 0.55) * inBevel * (1.0 - 0.65 * uMatteAmt);
  vec3 beerGhost = exp(-sigmaGlass * (totalPath * 2.0));
  vec3 secondSurfaceGhost = (ghostSub * 0.22 + vec3(0.32, 0.36, 0.35) * outerGhostLine)
      * beerGhost * F_internal * inBevel * (1.0 - 0.45 * uMatteAmt);

  // Light from upper-left key enters left edge wall, pipes via TIR across slab, exits opposing bevel
  vec3 dockGlowLin = toLinear(clamp(uDockGlow * 2.4, 0.0, 1.0));
  float pipedTir = inBevel * pow(max(0.0001, sideOpp), 1.35) * (0.28 + 0.72 * F_internal) * (1.0 - 0.38 * uMatteAmt);
  vec3 pipedCaustic = mix(dockGlowLin * 1.5, vec3(1.00, 0.82, 0.52), 0.38) * pipedTir * mix(0.55, 0.26, silver);
  vec3 tirSpark = inBevel * F_internal * (0.35 + 0.65 * sideLit) * silkySheen * flakeDensity * uSparkleAmt * pigment * (1.0 - 0.50 * uMatteAmt) * dockGlowLin * 0.85;

  vec3 internalRadiance = secondSurfaceGhost + pipedCaustic + tirSpark;

  // --- 9. FRONT-SURFACE REFLECTIONS: TRUE ANGULAR WINDOWS + UPPER-LEFT GGX + CREAM BOUNCE ---
  float reflShift = uReflMoveAmt * (uShift - 2.0) * 0.72;
  float tiltReflX = uTilt.x * 0.42 * uSparkleAmt;
  float tiltReflY = uTilt.y * 0.30 * uSparkleAmt;
  vec3 R = reflect(-V, N);
  vec3 envRad = sampleSurroundingsRadiance(R, isoX, isoY, reflShift, tiltReflX, tiltReflY, surfRough, uTopReflAmt);

  // Primary upper-left in-plane key light Cook-Torrance GGX (concentrated strictly on the angled bevel facet)
  float ggxSide = cookTorranceGGX(N, V, Lside, surfRough, nG);
  float ggxBounce = cookTorranceGGX(N, V, Lbounce, max(0.28, surfRough), nG);
  float travelCoord = isoX + reflShift * 1.85 - tiltReflX * 1.40;
  float et1 = (travelCoord + 1.15) / 2.10;
  float et2 = (travelCoord - 2.15) / 1.55;
  float edgeTravel = clamp(0.55 + 0.65 * exp(-(et1 * et1)) + 0.45 * exp(-(et2 * et2)), 0.30, 1.35);

  vec3 envRefl = envRad * F_enter * mix(1.0, 0.68, silver);
  vec3 sideInPlaneSpec = vec3(1.60, 1.34, 0.96) * ggxSide * (0.12 + 0.84 * inBevel * edgeTravel) * mix(1.0, 0.62, silver);
  vec3 paperBounceRefl = creamPaperLin * (ggxBounce * 0.10 + 0.08 * bottomFacing * inBevel * F_enter.g)
      * smoothstep(-0.10, 0.75, n2.y) * mix(1.0, 0.52, silver);
  // Subtle micro-facet satin sheen on acid-etched Matte bevel facing the upper-left light
  vec3 satinSheen = frostWeight * vec3(0.28, 0.23, 0.17) * (0.18 + 0.82 * sideLit * edgeTravel) * mix(0.82, 0.42, silver);

  vec3 surfaceReflection = envRefl + sideInPlaneSpec + paperBounceRefl + satinSheen;

  // --- 10. WAVE-OPTICAL FRESNEL EDGE DIFFRACTION & OUTER POLISHED EDGE ARRIS ---
  float coherence = exp(-surfRough * surfRough * 7.5);
  float diffEnv = smoothstep(4.6, 0.25, eDp) * (0.20 + 0.80 * sideLit) * coherence;
  float fR = exp(-eDp * 0.52) * cos(eDp * 1.32 - 0.55) * diffEnv;
  float fG = exp(-eDp * 0.55) * cos(eDp * 1.47 - 0.55) * diffEnv;
  float fB = exp(-eDp * 0.60) * cos(eDp * 1.78 - 0.55) * diffEnv;
  vec3 diffractionRad = vec3(fR, fG, fB) * F_enter * mix(0.26, 0.14, silver);

  // Razor-thin outer polished edge arris catchlight (upper-left primary + subtle cream bounce on lower edge)
  float outerArris = smoothstep(mix(0.80, 1.25, uMatteAmt), 0.04, eDp);
  float arrisDir = clamp((0.92 * pow(max(0.0001, sideLit), 1.15) + 0.14) * edgeTravel, 0.0, 1.35);
  float lowerArrisBounce = smoothstep(0.25, 0.95, n2.y) * 0.12;
  vec3 outerArrisRad = (vec3(1.55, 1.28, 0.86) * arrisDir + creamPaperLin * lowerArrisBounce)
      * outerArris * F_enter * mix(0.95, 0.58, uMatteAmt);

  // --- 11. LINEAR RADIANCE -> FILMIC SHOULDER -> sRGB ---
  vec3 totalLinear = max(vec3(0.0), transmittedRadiance + internalRadiance + surfaceReflection + diffractionRad + outerArrisRad);
  vec3 finalSrgb = clamp(toSrgb(opticalToneMap(totalLinear)), 0.0, 1.0);

  gl_FragColor = vec4(finalSrgb, outerAlpha);
}
`;

function hexToFloatRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 6 ? clean : '6E1B2B', 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function lerpHexColor(a: string, b: string, t: number): string {
  const [ar, ag, ab] = hexToFloatRgb(a);
  const [br, bg, bb] = hexToFloatRgb(b);
  const k = Math.max(0, Math.min(1, t));
  const r = Math.round((ar + (br - ar) * k) * 255);
  const g = Math.round((ag + (bg - ag) * k) * 255);
  const bl = Math.round((ab + (bb - ab) * k) * 255);
  return `rgb(${r}, ${g}, ${bl})`;
}

function createSolidTexture(gl: WebGLRenderingContext, r: number, g: number, b: number) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.RGBA,
    1,
    1,
    0,
    gl.RGBA,
    gl.UNSIGNED_BYTE,
    new Uint8Array([r, g, b, 255]),
  );
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export const DockGlass: React.FC<DockGlassProps> = ({
  items,
  activeTab,
  theme,
  chamferFinish,
  glassMaterial,
  topFaceReflection,
  onSelect,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeTab),
  );

  // Smooth spring-interpolated dock position for both WebGL optical lens and label ink blending
  const [webglReady, setWebglReady] = useState<boolean>(true);
  const [displayPos, setDisplayPos] = useState<number>(activeIndex);
  const targetPosRef = useRef<number>(activeIndex);
  const currentPosRef = useRef<number>(activeIndex);
  const velocityRef = useRef<number>(0);
  const draggingRef = useRef<boolean>(false);
  const tiltRef = useRef<{ x: number; y: number; tx: number; ty: number }>({
    x: 0,
    y: 0,
    tx: 0,
    ty: 0,
  });

  const themeRef = useRef(theme);
  const finishRef = useRef(chamferFinish);
  const materialRef = useRef(glassMaterial);
  const topReflRef = useRef(topFaceReflection);
  themeRef.current = theme;
  finishRef.current = chamferFinish;
  materialRef.current = glassMaterial;
  topReflRef.current = topFaceReflection;

  useEffect(() => {
    if (!draggingRef.current) {
      targetPosRef.current = activeIndex;
    }
  }, [activeIndex]);

  useEffect(() => {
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
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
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
      pigmentTex: gl.getUniformLocation(prog, 'uPigmentTex'),
      silverTex: gl.getUniformLocation(prog, 'uSilverTex'),
      bounds: gl.getUniformLocation(prog, 'uBounds'),
      shift: gl.getUniformLocation(prog, 'uShift'),
      dockRgb: gl.getUniformLocation(prog, 'uDockRgb'),
      dockGlow: gl.getUniformLocation(prog, 'uDockGlow'),
      useNativeOxblood: gl.getUniformLocation(prog, 'uUseNativeOxblood'),
      reflMoveAmt: gl.getUniformLocation(prog, 'uReflMoveAmt'),
      matteAmt: gl.getUniformLocation(prog, 'uMatteAmt'),
      sparkleAmt: gl.getUniformLocation(prog, 'uSparkleAmt'),
      plateShiftPx: gl.getUniformLocation(prog, 'uPlateShiftPx'),
      tilt: gl.getUniformLocation(prog, 'uTilt'),
      glassIor: gl.getUniformLocation(prog, 'uGlassIor'),
      glassSigma: gl.getUniformLocation(prog, 'uGlassSigma'),
      topReflAmt: gl.getUniformLocation(prog, 'uTopReflAmt'),
    };

    const pigmentTex = createSolidTexture(gl, 110, 27, 43);
    const silverTex = createSolidTexture(gl, 223, 219, 210);

    let disposed = false;
    const loadImgTexture = (url: string, tex: WebGLTexture | null) => {
      if (!tex) return;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (disposed) return;
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      };
      img.src = url;
    };

    loadImgTexture('/textures/oxblood_pigment.png', pigmentTex);
    loadImgTexture('/textures/silver_metal.png', silverTex);

    let cssW = 360;
    let cssH = 64;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      cssW = Math.max(1, rect.width);
      cssH = Math.max(1, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pw = Math.round(cssW * dpr);
      const ph = Math.round(cssH * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let raf = 0;
    let lastTs = performance.now();

    const frame = (ts: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      // Damped spring physics matching Rollbook Native's glideSpring
      const diff = targetPosRef.current - currentPosRef.current;
      if (draggingRef.current) {
        currentPosRef.current += diff * Math.min(1, dt * 28);
        velocityRef.current = 0;
      } else {
        const stiffness = 260;
        const damping = 28;
        const accel = diff * stiffness - velocityRef.current * damping;
        velocityRef.current += accel * dt;
        currentPosRef.current += velocityRef.current * dt;
        if (Math.abs(diff) < 0.0015 && Math.abs(velocityRef.current) < 0.005) {
          currentPosRef.current = targetPosRef.current;
          velocityRef.current = 0;
        }
      }

      // Smooth pointer tilt
      const tilt = tiltRef.current;
      tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 10);
      tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 10);

      // Update React label color blending when moving
      setDisplayPos((prev) =>
        Math.abs(prev - currentPosRef.current) > 0.004 ? currentPosRef.current : prev,
      );

      // Render single-piece optical glass shader
      const t = themeRef.current;
      const [dr, dg, db] = hexToFloatRgb(t.dockHex);
      const isOxblood = t.dockHex.toUpperCase() === '#4E121E';
      const glowR = isOxblood ? 0.21 : Math.max(0.04, Math.min(0.36, dr * 0.42 + 0.16));
      const glowG = isOxblood ? 0.075 : Math.max(0.04, Math.min(0.32, dg * 0.42 + 0.11));
      const glowB = isOxblood ? 0.03 : Math.max(0.03, Math.min(0.30, db * 0.42 + 0.05));

      const radius = cssH * 0.5;
      const inset = radius * 0.1875;
      const cellW = (cssW - 2 * inset) / items.length;
      const plateShiftPx = (currentPosRef.current - 2.0) * cellW * 0.22;

      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(prog);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pigmentTex);
      gl.uniform1i(uLoc.pigmentTex, 0);

      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, silverTex);
      gl.uniform1i(uLoc.silverTex, 1);

      gl.uniform2f(uLoc.bounds, cssW, cssH);
      gl.uniform1f(uLoc.shift, currentPosRef.current);
      gl.uniform3f(uLoc.dockRgb, dr, dg, db);
      gl.uniform3f(uLoc.dockGlow, glowR, glowG, glowB);
      gl.uniform1f(uLoc.useNativeOxblood, 0.0);
      gl.uniform1f(uLoc.reflMoveAmt, 1.0);
      gl.uniform1f(uLoc.matteAmt, CHAMFER_MATTE_AMT[finishRef.current]);
      gl.uniform1f(uLoc.sparkleAmt, 1.0);
      gl.uniform1f(uLoc.plateShiftPx, plateShiftPx);
      gl.uniform2f(uLoc.tilt, tilt.x, tilt.y);
      const mat = GLASS_MATERIALS[materialRef.current] ?? GLASS_MATERIALS.flint;
      gl.uniform3f(uLoc.glassIor, mat.ior[0], mat.ior[1], mat.ior[2]);
      gl.uniform3f(uLoc.glassSigma, mat.sigma[0], mat.sigma[1], mat.sigma[2]);
      gl.uniform1f(uLoc.topReflAmt, topReflRef.current ? 1.0 : 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      gl.deleteTexture(pigmentTex);
      gl.deleteTexture(silverTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [items.length]);

  const tokens = deriveThemeTokens(theme);
  const darkDock = tokens.dockInactive === '#FFF6EA';

  const posFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return activeIndex;
    const rect = el.getBoundingClientRect();
    const radius = rect.height * 0.5;
    const inset = radius * 0.1875;
    const innerW = Math.max(1, rect.width - 2 * inset);
    const cellW = innerW / items.length;
    const raw = (clientX - rect.left - inset) / cellW - 0.5;
    return Math.max(0, Math.min(items.length - 1, raw));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    targetPosRef.current = posFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = containerRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
      tiltRef.current.tx = Math.max(-1, Math.min(1, nx * 0.55));
      tiltRef.current.ty = Math.max(-1, Math.min(1, ny * 0.45));
    }
    if (draggingRef.current) {
      targetPosRef.current = posFromClientX(e.clientX);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const idx = Math.round(posFromClientX(e.clientX));
    const chosen = items[Math.max(0, Math.min(items.length - 1, idx))];
    targetPosRef.current = idx;
    if (chosen) onSelect(chosen.id);
  };

  const handlePointerLeave = () => {
    tiltRef.current.tx = 0;
    tiltRef.current.ty = 0;
  };

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-[430px] select-none touch-none"
    >
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
        className="relative h-16 rounded-full overflow-hidden cursor-pointer"
        style={{
          boxShadow:
            '0 14px 30px rgba(0, 0, 0, 0.30), 0 4px 10px rgba(0, 0, 0, 0.16)',
          backgroundColor: webglReady ? 'transparent' : theme.dockHex,
        }}
      >
        {/* Unified Single-Piece Optical Glass Canvas (pigment + recessed silver selector + chamfer refraction) */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full block pointer-events-none"
          aria-hidden="true"
        />

        {/* Crisp Labels Sibling Layer (painted above glass so glyphs stay razor sharp) */}
        <div className="relative z-10 h-full grid grid-cols-5 px-[6px]">
          {items.map((item, idx) => {
            const Icon = item.icon;
            const overlap = Math.max(0, Math.min(1, 1 - Math.abs(displayPos - idx)));
            const color = lerpHexColor(tokens.dockInactive, tokens.dockActive, overlap);
            const shadowAlpha = darkDock ? (1 - overlap) * 0.34 : 0;

            return (
              <button
                key={item.id}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  targetPosRef.current = idx;
                  onSelect(item.id);
                }}
                className="flex flex-col items-center justify-center h-full cursor-pointer focus:outline-none"
                style={{ color }}
                aria-current={activeTab === item.id ? 'page' : undefined}
              >
                <span
                  style={{
                    filter:
                      shadowAlpha > 0.02
                        ? `drop-shadow(0 0.8px 1.2px rgba(0, 0, 0, ${shadowAlpha.toFixed(2)}))`
                        : undefined,
                  }}
                >
                  <Icon className="w-[19px] h-[19px]" />
                </span>
                <span
                  className="text-[11px] leading-[14px] font-bold mt-[3px] tracking-[0.01em]"
                  style={{
                    textShadow:
                      shadowAlpha > 0.02
                        ? `0 1px 1.5px rgba(0, 0, 0, ${shadowAlpha.toFixed(2)})`
                        : undefined,
                  }}
                >
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
};
