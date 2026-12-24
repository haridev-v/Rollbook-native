import React, { useEffect, useRef, useState } from 'react';
import { DockTab, ThemeSpec } from '../types/rollbook';
import { deriveThemeTokens, resolveThemeOptics } from '../lib/theme';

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
    code: 'N-BK7 · n 1.517 · Vd 64.2',
    summary: 'Schott N-BK7 optical crown glass (nC 1.5143, nd 1.5168, nF 1.5224) with water-white 99.8% transmittance.',
    ior: [1.5143, 1.5168, 1.5224],
    sigma: [0.020, 0.010, 0.020],
  },
  float: {
    id: 'float',
    label: 'Float',
    code: 'Soda-Lime · n 1.520 · Vd 58.6',
    summary: '10mm architectural soda-lime float glass (Fe²⁺/Fe³⁺) with authentic measured emerald-teal edge absorption.',
    ior: [1.5171, 1.5200, 1.5260],
    sigma: [0.157, 0.057, 0.089],
  },
  flint: {
    id: 'flint',
    label: 'Flint',
    code: 'N-SF11 · n 1.785 · Vd 25.7',
    summary: 'Schott N-SF11 dense optical flint (nC 1.7760, nd 1.7847, nF 1.8065) with high-index brilliance and crisp prismatic dispersion.',
    ior: [1.7760, 1.7847, 1.8065],
    sigma: [0.015, 0.018, 0.048],
  },
  sapphire: {
    id: 'sapphire',
    label: 'Sapphire',
    code: 'Al₂O₃ · n 1.768 · Vd 72.2',
    summary: 'Synthetic corundum watch crystal (nC 1.7649, nd 1.7682, nF 1.7755) with apochromatic clarity and mirror brilliance.',
    ior: [1.7649, 1.7682, 1.7755],
    sigma: [0.008, 0.008, 0.010],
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
  tiltReflections: boolean;
  arCoatingEnabled: boolean;
  fullBleedBase: boolean;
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
// True angle-driven hemispherical reflections (R = reflect(-V, N)) driven strictly by tilt,
// crisp 26.6 deg planar bevel facet with micro-arris, Snell refraction & Cauchy dispersion,
// and multi-layer automotive paint (metallic flop + 2-depth candy flakes) with optional
// full-bleed continuous lacquered base tray.
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPigmentTex;
uniform sampler2D uSilverTex;
uniform vec2 uCanvasBounds;
uniform vec2 uDockOrigin;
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
uniform float uArCoatAmt;
uniform float uVulcaniteAmt;
uniform float uDockSubMode;
uniform vec3 uLightColor;
uniform vec3 uLightDir;
uniform float uEnvContrast;
uniform float uFullBleed;

const float PI = 3.14159265;
const mat2 OCT_ROT = mat2(0.80, -0.60, 0.60, 0.80);
const mat2 OCT_ROT_T = mat2(0.80, 0.60, -0.60, 0.80);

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

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  vec2 g = fract((p3.xx + p3.yz) * p3.zy) * 2.0 - 1.0;
  return normalize(g + vec2(0.0001));
}

// Analytical C2 quintic 2D gradient noise: returns vec3(val_01, dVal/dx, dVal/dy)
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

float vnoise(vec2 p) {
  return gradNoiseD(p).x;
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

// Real 10mm beveled crystal thickness profile z(d) in units of radius:
// Thick flat table (h = 0.40r) -> razor-crisp polished arris at shoulderD = 0.195 (~6.2dp) ->
// sculpted curving 3D bevel (24 deg at arris rolling smoothly to 45 deg at outer wall) -> vertical edge.
float glassHeight(float d) {
  float dc = clamp(d, 0.0, 1.0);
  float shoulderD = 0.195;
  float arrisW = 0.018; // ~0.58dp microscopic polished facet transition
  float tArris = clamp((shoulderD + arrisW - dc) / (2.0 * arrisW), 0.0, 1.0);
  float sInt = tArris * tArris * tArris * (1.0 - 0.5 * tArris);
  float drop = (dc < shoulderD - arrisW)
      ? ((shoulderD - arrisW - dc) + arrisW)
      : (2.0 * arrisW * sInt);
  float outerWall = smoothstep(0.042, 0.0, dc);
  return 0.40 - (0.44 * drop + 0.187 * drop * drop / shoulderD) - 0.05 * outerWall * outerWall;
}

// Analytical curving 3D bevel slope dz/dd matching glassHeight(d) so reflections wrap in 3D
float glassSlope(float d) {
  float dc = clamp(d, 0.0, 1.0);
  float shoulderD = 0.195;
  float arrisW = 0.018;
  float inBevel = smoothstep(shoulderD + arrisW, shoulderD - arrisW, dc);
  float tB = clamp((shoulderD - dc) / shoulderD, 0.0, 1.0);
  float outerLip = smoothstep(0.042, 0.0, dc);
  return inBevel * (0.44 + 0.56 * tB * tB) + 2.40 * pow(max(0.0001, outerLip), 1.55);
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

// Quarter-wave MgF2 thin-film anti-reflective Airy interference reflectance (nf = 1.38, nd = 138nm @ 552nm)
float fresnelMgF2(float cosTi, float nGlass, float lambdaNm) {
  float nf = 1.38;
  float ci = clamp(cosTi, 0.001, 1.0);
  float sin2Tf = (1.0 - ci * ci) / (nf * nf);
  float cf = sqrt(max(0.001, 1.0 - sin2Tf));
  float r1 = sqrt(max(0.0, fresnelDielectric(ci, 1.0, nf)));
  float r2 = sqrt(max(0.0, fresnelDielectric(cf, nf, nGlass)));
  float delta = (4.0 * PI * 138.0 * cf) / lambdaNm;
  float cDel = cos(delta);
  float num = r1 * r1 + r2 * r2 + 2.0 * r1 * r2 * cDel;
  float den = 1.0 + r1 * r1 * r2 * r2 + 2.0 * r1 * r2 * cDel;
  return clamp(num / max(0.0001, den), 0.0, 1.0);
}

// Exact complex-IOR conductor Fresnel (n + ik) for precious Silver (Ag) selector plate
vec3 fresnelConductorNK(float cosTi, vec3 n, vec3 k) {
  float c = clamp(cosTi, 0.001, 1.0);
  float c2 = c * c;
  vec3 n2k2 = n * n + k * k;
  vec3 twoNC = 2.0 * n * c;
  vec3 rs = (n2k2 - twoNC + vec3(c2)) / max(vec3(0.0001), n2k2 + twoNC + vec3(c2));
  vec3 rp = (n2k2 * c2 - twoNC + vec3(1.0)) / max(vec3(0.0001), n2k2 * c2 + twoNC + vec3(1.0));
  return clamp(0.5 * (rs + rp), 0.0, 1.0);
}

// Oren-Nayar rough diffuse BRDF for honest matte vulcanite camera ebonite
float orenNayarDiffuse(vec3 N, vec3 V, vec3 L, float sigma) {
  float ndl = clamp(dot(N, L), 0.0, 1.0);
  float ndv = clamp(dot(N, V), 0.0, 1.0);
  float s2 = sigma * sigma;
  float A = 1.0 - 0.5 * (s2 / (s2 + 0.33));
  float B = 0.45 * (s2 / (s2 + 0.09));
  float sinThetaI = sqrt(max(0.0, 1.0 - ndl * ndl));
  float sinThetaR = sqrt(max(0.0, 1.0 - ndv * ndv));
  vec3 vPerp = V - N * ndv;
  vec3 lPerp = L - N * ndl;
  float cosPhi = dot(vPerp, lPerp) / max(0.0001, length(vPerp) * length(lPerp));
  float alpha = max(acos(ndl), acos(ndv));
  float beta = min(acos(ndl), acos(ndv));
  return ndl * (A + B * max(0.0, cosPhi) * sin(alpha) * tan(beta));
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

// True angle-driven high-contrast studio reflection map (R = reflect(-V, N), driven strictly by tilt).
// High-contrast dark negative fill surrounds localized directional warm daylight windows so the
// upper-left bevel gleams cleanly while the lower-right bevel stays deep, dark translucent crystal.
vec3 sampleSurroundingsRadiance(vec3 R, float isoX, float isoY, float tiltX, float tiltY, float rough, float topReflAmt) {
  float ex = R.x + isoX * 0.028 - tiltX * 0.36;
  float ey = R.y + isoY * 0.045 - tiltY * 0.30;
  float blur = 0.020 + rough * 0.48;

  // 1. Primary warm upper-left architectural window (~4550K) tightly focused on the lit upper-left bevel
  float sL = ex + 0.34 * ey;
  float winLX = smoothstep(-1.32 - blur, -1.18 + blur * 0.35, sL)
      - smoothstep(-0.74 - blur * 0.35, -0.64 + blur, sL);
  float winLY = smoothstep(-1.14 - blur, -0.96 + blur * 0.35, ey)
      - smoothstep(-0.08 - blur * 0.35, 0.06 + blur, ey);
  float winL = clamp(winLX * winLY, 0.0, 1.0);
  // Crisp architectural mullion crossbars inside the primary window
  float mH = (ey + 0.44) / (0.040 + rough * 0.14);
  float mV = (sL + 0.98) / (0.034 + rough * 0.12);
  float mullionL = max(0.14, 1.0 - (0.78 * exp(-(mH * mH)) + 0.54 * exp(-(mV * mV))) * (1.0 - rough * 0.58));
  float fL = (sL + 0.66) / (0.08 + rough * 0.18);
  float frameOccL = exp(-(fL * fL)) * 0.72;

  // 2. Restrained narrow rim fill on steep right grazing bevel (keeps right bevel dark & 3D, never milky)
  float sR = ex - 0.28 * ey;
  float winRX = smoothstep(0.88 - blur, 0.98 + blur * 0.35, sR)
      - smoothstep(1.24 - blur * 0.35, 1.38 + blur, sR);
  float winRY = smoothstep(-0.98 - blur, -0.82 + blur * 0.35, ey)
      - smoothstep(-0.04 - blur * 0.35, 0.12 + blur, ey);
  float winR = clamp(winRX * winRY, 0.0, 1.0);
  float mR = (ey + 0.34) / (0.052 + rough * 0.16);
  float sillR = max(0.28, 1.0 - 0.55 * exp(-(mR * mR)) * (1.0 - rough * 0.55));
  float fR = (sR - 0.84) / (0.09 + rough * 0.18);
  float frameOccR = exp(-(fR * fR)) * 0.58;

  // 3. Directional upper skylight strip biased toward the left key side (avoids flat uniform top bar)
  float skyStrip = (smoothstep(-1.12 - blur, -0.96 + blur * 0.35, ey) - smoothstep(-0.82 - blur * 0.35, -0.72 + blur, ey))
      * smoothstep(0.62, -0.45, ex);

  // 4. Deep dark studio negative fill with optional still-water mirror reflection on the flat top pane
  float negX = ex / (0.64 + rough * 0.22);
  float negY = (ey + 0.04) / (0.60 + rough * 0.22);
  float negFill = exp(-(negX * negX + negY * negY));
  float roomOcc = clamp(negFill * mix(0.97, 0.96, topReflAmt) + frameOccL + frameOccR, 0.0, 0.99);

  // True still-water mirror reflection on the flat pane (moves strictly with tilt; zero tab-shift coupling):
  // Using length(R.xy) makes the reflection snap off cleanly right at the sculpted bevel crease!
  float mx = R.x + isoX * 0.038 - tiltX * 0.36;
  float my = R.y + isoY * 0.060 - tiltY * 0.32;
  float edgeW = 0.0032 + rough * 0.14;
  float flatDiag = mx * 0.80 + my * 0.60;
  float flatPerp = -mx * 0.60 + my * 0.80;
  float pane1 = smoothstep(-0.225 - edgeW, -0.225 + edgeW, flatDiag)
      - smoothstep(-0.125 - edgeW, -0.125 + edgeW, flatDiag);
  float pane2 = smoothstep(-0.095 - edgeW, -0.095 + edgeW, flatDiag)
      - smoothstep(-0.052 - edgeW, -0.052 + edgeW, flatDiag);
  float crossGap = smoothstep(-0.015 - edgeW, -0.015 + edgeW, flatPerp)
      - smoothstep(0.013 - edgeW, 0.013 + edgeW, flatPerp);
  float crossBar = 1.0 - crossGap * (0.94 * (1.0 - rough * 0.50));
  // Subtle crisp sunlit sky contour inside the reflected warm-daylight window panes
  float skyContour = smoothstep(-0.08, 0.16, flatPerp + 0.035 * sin(flatDiag * 26.0));
  vec3 skyColor = mix(vec3(1.16, 1.11, 1.00), vec3(0.98, 0.94, 0.87), skyContour);
  // Crisp outer reflection silhouette restricted strictly to the flat glass surface (breaks cleanly at bevel)
  float flatMask = smoothstep(0.42, 0.24, length(R.xy));
  vec3 flatTableSheen = skyColor * (pane1 * 2.45 + pane2 * 1.68) * crossBar * flatMask * topReflAmt;

  // 5. Tight warm #F6F3EB cream-paper bounce ONLY at steep bottom outer rim (keeps bottom bevel dark & 3D)
  float groundBand = smoothstep(0.74 - blur * 0.4, 0.94 + blur * 0.4, ey);
  vec3 groundBounce = vec3(0.925, 0.900, 0.836) * groundBand * 0.44;

  vec3 warmWindow = vec3(4.75, 4.32, 3.68) * winL * mullionL;
  vec3 fillWindow = vec3(0.62, 0.60, 0.56) * winR * sillR;
  vec3 topLintel = vec3(1.12, 1.07, 0.98) * skyStrip * 0.62;
  vec3 roomBase = mix(vec3(0.008, 0.008, 0.009), vec3(0.032, 0.030, 0.027), smoothstep(0.55, -0.75, ey)) * (1.0 - roomOcc);

  return roomBase + flatTableSheen + warmWindow + fillWindow + topLintel + groundBounce;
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

// Seamless mirrored pigment sample across full-bleed lacquered deck
vec3 sampleBarePigmentLinear(vec2 canvasXy) {
  float tx = (canvasXy.x - uDockOrigin.x) / max(1.0, uBounds.x);
  float mirroredU = 1.0 - abs(fract(tx * 0.5) * 2.0 - 1.0);
  float v = clamp(canvasXy.y / max(1.0, uCanvasBounds.y), 0.02, 0.98);
  return toLinear(tintPigment(texture2D(uPigmentTex, vec2(mirroredU, v)).rgb));
}

// High-fidelity bare automotive metallic lacquer base extending edge-to-edge under the glass capsule
vec3 evalBareLacquerSrgb(vec2 canvasXy, vec2 xy, float len, float radius, float pxPerDp, float spanX, vec2 n2) {
  vec3 rawPig = sampleBarePigmentLinear(canvasXy);
  float uTray = canvasXy.x / max(1.0, uCanvasBounds.x);
  float vTray = canvasXy.y / max(1.0, uCanvasBounds.y);
  float topDp = canvasXy.y / pxPerDp;
  float botDp = (uCanvasBounds.y - canvasXy.y) / pxPerDp;

  // Precision machined top rolled edge catching warm daylight where lacquer meets cream paper
  float topLipMask = smoothstep(2.6, 0.0, topDp);
  float topSlopeY = -0.34 * topLipMask;
  float botWrapY = 0.08 * smoothstep(10.0, 0.0, botDp);
  vec3 nTray = normalize(vec3((uTray - 0.5) * 0.04, topSlopeY + botWrapY + (vTray - 0.5) * 0.05, 1.0));
  vec3 V_tray = normalize(vec3((uTray - 0.5) * 0.18, (vTray - 0.5) * 0.10, 1.0));

  // Same upper-left ~19 deg warm daylight as the glass dock (tilts only when tilt-coupling is enabled)
  vec3 Lside = normalize(vec3(-0.88 + uTilt.x * 0.26 * uSparkleAmt * uReflMoveAmt, -0.34 + uTilt.y * 0.22 * uSparkleAmt * uReflMoveAmt, 0.33));
  vec2 sideDir2 = normalize(Lside.xy);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);

  // Physically grounded glass-on-lacquer contact AO + directional cast shadow + warm refracted caustic spill
  float outDp = max(0.0, len - radius) / pxPerDp;
  float contactAo = 1.0 - 0.56 * exp(-outDp / 1.45);
  vec2 pShadow = (xy - uBounds * 0.5) + sideDir2 * (3.6 * pxPerDp);
  vec2 radialSh = pShadow - vec2(clamp(pShadow.x, -spanX, spanX), 0.0);
  float shDistDp = (length(radialSh) - radius) / pxPerDp;
  float castShadow = smoothstep(5.6, -0.6, shDistDp);
  float lightShadow = (1.0 - 0.54 * castShadow) * contactAo;
  float ambShadow = (1.0 - 0.18 * castShadow) * (0.62 + 0.38 * contactAo);

  // Subtle vertical depth vignette toward bottom bezel so the lacquered base reads as a 3D camera deck
  float deckGrad = mix(1.02, 0.86, smoothstep(0.0, 1.0, vTray));
  float ndotl = clamp(dot(nTray, Lside), 0.0, 1.0);
  float ndotv = clamp(dot(nTray, V_tray), 0.001, 1.0);
  float F_clear = fresnelDielectric(ndotv, 1.0, 1.50);
  float F_clearIn = fresnelDielectric(ndotl, 1.0, 1.50);

  vec3 E_traySide = vec3(1.18, 1.02, 0.82) * (1.0 - F_clearIn) * (0.28 + 0.72 * ndotl) * lightShadow;
  vec3 E_tray = (E_traySide + vec3(0.76, 0.74, 0.70) * ambShadow) * deckGrad;

  float isPaintTray = step(uDockSubMode, 0.5);
  float isVulcTray = step(0.5, uDockSubMode) * step(uDockSubMode, 1.5);
  float isBakTray = step(3.5, uDockSubMode) * step(uDockSubMode, 4.5);
  float isKnurlTray = step(4.5, uDockSubMode) * step(uDockSubMode, 5.5);
  float isOxTray = step(5.5, uDockSubMode) * step(uDockSubMode, 6.5);
  float isUsmTray = step(6.5, uDockSubMode);

  // Matching automotive candy-coat velvet flop (metallic paint themes only)
  vec3 H_tray = normalize(Lside + V_tray);
  float ndhTray = clamp(dot(nTray, H_tray), 0.0, 1.0);
  float flopTravel = clamp(1.0 - ndhTray, 0.0, 1.0);
  float maxPig = max(0.06, max(rawPig.r, max(rawPig.g, rawPig.b)));
  vec3 candyDye = pow(max(vec3(0.02), rawPig / maxPig), vec3(0.78));
  vec3 deepVelvet = pow(max(vec3(0.0001), rawPig), vec3(1.24)) * 0.86;
  vec3 paintBase = mix(rawPig, deepVelvet, smoothstep(0.05, 0.28, flopTravel) * 0.68 * isPaintTray);
  float aFlop = 0.36;
  float aFlop2 = aFlop * aFlop;
  float flopDen = ndhTray * ndhTray * (aFlop2 - 1.0) + 1.0;
  float metallicContinuum = clamp(aFlop2 / max(0.001, PI * flopDen * flopDen), 0.0, 1.6);
  vec3 candyFlopSheen = isPaintTray * candyDye * vec3(1.14, 0.86, 0.56) * metallicContinuum * 0.055 * lightShadow;

  // Hyper-realistic camera material surround matching the glass capsule interior seamlessly
  vec2 trayDp = canvasXy / max(0.5, pxPerDp);
  vec3 nonPaintBase = paintBase * E_tray;
  vec3 nonPaintSpec = vec3(0.0);
  if (isVulcTray > 0.5) {
    // Continuous 2D Voronoi Stuttgart pebbled vulcanite domes + deep dark valleys + waxy crown sheen
    vec2 gPos = trayDp * 0.54;
    vec2 gId = floor(gPos);
    vec2 gFr = fract(gPos);
    float d1 = 8.0;
    float d2 = 8.0;
    vec2 bestVec = vec2(0.0);
    for (int gy = -1; gy <= 1; gy++) {
      for (int gx = -1; gx <= 1; gx++) {
        vec2 nb = vec2(float(gx), float(gy));
        vec3 rnd = hash32(gId + nb);
        vec2 pt = nb + 0.16 + 0.68 * rnd.xy;
        vec2 diff = pt - gFr;
        float dist = length(diff);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
          bestVec = diff;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
    }
    float edgeGap = clamp((d2 - d1) * 2.6, 0.0, 1.0);
    float creviceMask = smoothstep(0.04, 0.42, edgeGap);
    float pebbleDome = sqrt(max(0.0, 1.0 - clamp(d1 * d1 * 2.1, 0.0, 0.98))) * creviceMask;
    vec3 nV = normalize(vec3(-bestVec.x * 1.65 * creviceMask, -bestVec.y * 1.65 * creviceMask + topSlopeY, 1.0));
    float onD = orenNayarDiffuse(nV, V_tray, Lside, 0.78);
    // Dual-lobe elastomer: broad satin valley scatter + tighter rubbed crown sheen on high domes
    float vSpecBroad = cookTorranceGGX(nV, V_tray, Lside, 0.52, 1.52);
    float vSpecCrown = cookTorranceGGX(nV, V_tray, Lside, 0.26, 1.56) * smoothstep(0.45, 0.92, pebbleDome);
    float vAo = mix(0.20, 1.34, pebbleDome);
    nonPaintBase = max(rawPig * 1.15, vec3(0.016, 0.017, 0.018)) * vAo
        * (vec3(1.38, 1.32, 1.24) * uLightColor * (0.24 + 1.18 * onD) * lightShadow + vec3(0.42) * ambShadow) * deckGrad;
    nonPaintSpec = vec3(0.095, 0.094, 0.092) * uLightColor * (vSpecBroad * 0.28 + vSpecCrown * 0.24) * lightShadow;
  } else if (isBakTray > 0.5) {
    vec2 bw = vec2(gradNoiseD(trayDp * 0.045 + vec2(1.2, 4.7)).x - 0.5, gradNoiseD(trayDp * 0.045 + vec2(6.8, 2.3)).x - 0.5) * 4.5;
    vec3 flowN = gradNoiseD(vec2((trayDp.x + bw.x) * 0.14, (trayDp.y + bw.y) * 0.36));
    vec3 flourN = gradNoiseD(OCT_ROT * (trayDp * 1.10) + vec2(6.4, 1.8));
    vec3 nB = normalize(vec3(flowN.y * 0.10 + (OCT_ROT_T * flourN.yz).x * 0.08, topSlopeY + flowN.z * 0.10 + (OCT_ROT_T * flourN.yz).y * 0.08, 1.0));
    float bSpec = cookTorranceGGX(nB, V_tray, Lside, 0.24, 1.56);
    vec3 bTint = mix(rawPig * vec3(0.86, 0.80, 0.74), rawPig * vec3(1.22, 1.06, 0.90), flowN.x * 0.72 + flourN.x * 0.28);
    nonPaintBase = max(bTint, vec3(0.011, 0.009, 0.008)) * E_tray;
    nonPaintSpec = vec3(0.075, 0.062, 0.048) * uLightColor * bSpec * 0.42 * lightShadow;
  } else if (isKnurlTray > 0.5) {
    // True 4-faceted 3D diamond-knurled blued steel with anti-aliased truncated lathe-crowned micro-flats
    float fu = fract((trayDp.x + trayDp.y) * 0.40) - 0.5;
    float fv = fract((trayDp.x - trayDp.y) * 0.40) - 0.5;
    float au = abs(fu) * 2.0;
    float av = abs(fv) * 2.0;
    float pyrH = min(1.0 - au, 1.0 - av);
    float kAa = 0.08;
    float crownFlat = smoothstep(0.74 - kAa, 0.88 + kAa, pyrH);
    float grooveAo = mix(0.18, 1.42, smoothstep(0.05, 0.84, pyrH));
    float useU = smoothstep(-kAa, kAa, au - av);
    vec2 slopeDir = mix(vec2(sign(fv), -sign(fv)), vec2(sign(fu), sign(fu)), useU) * (0.76 * smoothstep(0.02, 0.20, pyrH) * (1.0 - crownFlat * 0.85));
    vec3 nK = normalize(vec3(slopeDir.x, slopeDir.y + topSlopeY, 1.0));
    vec3 F_st = fresnelConductorNK(clamp(dot(nK, V_tray), 0.001, 1.0), vec3(2.70, 2.66, 2.58), vec3(3.18, 3.12, 3.04));
    float kSpec = cookTorranceGGX(nK, V_tray, Lside, mix(0.24, 0.14, crownFlat), 1.88);
    float fLit = clamp(dot(nK, Lside), 0.0, 1.0);
    nonPaintBase = max(rawPig * 1.12, vec3(0.018, 0.022, 0.028)) * grooveAo * (0.46 + 0.84 * fLit) * E_tray;
    nonPaintSpec = F_st * mix(vec3(0.42, 0.46, 0.52), vec3(0.66, 0.69, 0.74), crownFlat) * uLightColor * kSpec * 0.56 * lightShadow;
  } else if (isOxTray > 0.5) {
    // Smooth dark weathered magnesium-aluminium base (zero patchwork, zero black pixel dots)
    vec2 ow = vec2(gradNoiseD(trayDp * 0.020 + vec2(2.1, 7.4)).x - 0.5, gradNoiseD(trayDp * 0.020 + vec2(9.4, 3.2)).x - 0.5) * 10.0;
    float oxBloom = fbmRot((trayDp + ow) * 0.022 + vec2(2.2, 6.4));
    vec3 oxG1 = gradNoiseD(trayDp * 0.62 + vec2(4.1, 7.3));
    vec3 oxG2 = gradNoiseD(OCT_ROT * (trayDp * 1.24) + vec2(13.2, 5.1));
    vec2 oxGrad = oxG1.yz * 0.60 + (OCT_ROT_T * oxG2.yz) * 0.40;
    float oxMicro = (oxG1.x * 0.60 + oxG2.x * 0.40 - 0.5);
    vec3 nO = normalize(vec3(oxGrad.x * 0.14, topSlopeY + oxGrad.y * 0.14, 1.0));
    float onO = orenNayarDiffuse(nO, V_tray, Lside, 0.64);
    float oSpec = cookTorranceGGX(nO, V_tray, Lside, mix(0.46, 0.32, smoothstep(0.35, 0.80, oxBloom)), 1.62);
    nonPaintBase = rawPig * (0.94 + (oxBloom - 0.5) * 0.12 + oxMicro * 0.06)
        * (vec3(1.24) * uLightColor * (0.30 + 0.90 * onO) * lightShadow + vec3(0.50) * ambShadow) * deckGrad;
    nonPaintSpec = vec3(0.11, 0.115, 0.12) * uLightColor * oSpec * 0.24 * lightShadow;
  } else if (isUsmTray > 0.5) {
    // True 3D trapezoidal Canon EF 28-135mm USM vertical elastomer ribs + recessed USM gold groove
    float rx = fract(trayDp.x * 0.34) - 0.5;
    float ax = abs(rx) * 2.0;
    float ribTop = smoothstep(0.16, 0.36, ax);
    float ribSlope = sign(rx) * (smoothstep(0.14, 0.24, ax) - smoothstep(0.32, 0.44, ax)) * 1.32;
    vec3 stipN = gradNoiseD(trayDp * 1.35 + vec2(2.1, 5.7));
    vec3 nU = normalize(vec3(ribSlope + stipN.y * 0.10, topSlopeY + stipN.z * 0.09, 1.0));
    float onU = orenNayarDiffuse(nU, V_tray, Lside, 0.78);
    float uSpec = cookTorranceGGX(nU, V_tray, Lside, 0.52, 1.48);
    float ribAo = mix(0.28, 1.24, ribTop);
    float goldBand = exp(-((topDp - 2.6) * (topDp - 2.6)) / 0.22);
    vec3 gripCol = max(rawPig * 1.08, vec3(0.015, 0.017, 0.019)) * ribAo
        * (vec3(1.32) * uLightColor * (0.26 + 1.05 * onU) * lightShadow + vec3(0.45) * ambShadow) * deckGrad;
    nonPaintBase = mix(gripCol, vec3(0.42, 0.30, 0.10) * E_tray, goldBand * 0.82);
    nonPaintSpec = (vec3(0.08, 0.082, 0.086) * uSpec * 0.30 + vec3(0.65, 0.48, 0.18) * goldBand * 0.34) * uLightColor * lightShadow;
  } else if (isPaintTray < 0.5) {
    // Fine bead-blasted anodized slate / piano lacquer surround
    vec3 anN = gradNoiseD(trayDp * 0.85 + vec2(2.3, 8.1));
    nonPaintBase = rawPig * (0.95 + 0.10 * anN.x) * E_tray;
  }

  // Matching dense two-depth metallic micro-sheen flakes (metallic paint themes ONLY)
  vec3 H_flake = normalize(H_tray - vec3(nTray.xy * 0.55, 0.0));
  vec3 E_flakeIn = (vec3(1.18, 1.02, 0.80) * (1.0 - F_clearIn) * (0.22 + 0.78 * ndotl) * lightShadow
      + vec3(0.18, 0.17, 0.15) * ambShadow) * deckGrad;
  vec2 flakeCellA = floor(canvasXy / (0.50 * pxPerDp));
  float gA0 = evalFlakeGlint(flakeCellA, H_flake, 0.92, 0.082, 0.14);
  float gAN = evalFlakeGlint(flakeCellA + vec2(1.0, 0.0), H_flake, 0.92, 0.118, 0.14);
  float gAS = evalFlakeGlint(flakeCellA - vec2(1.0, 0.0), H_flake, 0.92, 0.118, 0.14);
  float gAE = evalFlakeGlint(flakeCellA + vec2(0.0, 1.0), H_flake, 0.92, 0.118, 0.14);
  float gAW = evalFlakeGlint(flakeCellA - vec2(0.0, 1.0), H_flake, 0.92, 0.118, 0.14);
  float silkySheen = gA0 * 0.36 + (gAN + gAS + gAE + gAW) * 0.16;
  float microSpark = pow(max(0.0001, gA0), 3.6);
  vec3 sheenTint = mix(candyDye * 1.10, vec3(1.20, 0.82, 0.40), 0.42);

  vec2 flakeCellB = floor(canvasXy / (0.78 * pxPerDp) + vec2(37.2, 19.7));
  float gB0 = evalFlakeGlint(flakeCellB, H_flake, 1.18, 0.102, 0.18);
  float gBN = evalFlakeGlint(flakeCellB + vec2(1.0, 0.0), H_flake, 1.18, 0.132, 0.18);
  float gBS = evalFlakeGlint(flakeCellB - vec2(1.0, 0.0), H_flake, 1.18, 0.132, 0.18);
  float deepSheen = gB0 * 0.50 + (gBN + gBS) * 0.25;
  vec3 deepTint = candyDye * candyDye * vec3(1.32, 0.94, 0.54);

  vec3 flakeRad = isPaintTray * uSparkleAmt * 0.78 * E_flakeIn
      * (sheenTint * (silkySheen * 0.28 + microSpark * 0.36) + deepTint * (deepSheen * 0.24));

  // Subtle bare clearcoat / matte satin specular + crisp top-lip catchlight
  float clearSpec = cookTorranceGGX(nTray, V_tray, Lside, mix(0.46, 0.28, isPaintTray), 1.50);
  vec3 clearRefl = (vec3(1.16, 1.06, 0.92) * uLightColor) * clearSpec * (0.20 + 1.15 * topLipMask) * lightShadow * mix(0.42, 1.0, isPaintTray)
      + vec3(0.032, 0.031, 0.030) * F_clear * ambShadow;
  float topHairline = smoothstep(1.35, 0.0, topDp) * (1.0 - smoothstep(0.0, 0.35, topDp) * 0.25);
  vec3 topRimLight = (vec3(1.08, 0.98, 0.86) * uLightColor) * topHairline * 0.12 * (0.75 + 0.25 * (1.0 - uTray));

  vec3 dockGlowLin = toLinear(clamp(uDockGlow * 2.4, 0.0, 1.0));
  float causticBand = exp(-((outDp - 1.9) * (outDp - 1.9)) / 4.4) * pow(max(0.0001, sideOpp), 1.6) * (1.0 - 0.35 * uMatteAmt);
  vec3 glassCaustic = mix(dockGlowLin * 1.35, vec3(1.30, 0.80, 0.30) * uLightColor, 0.58 * isPaintTray) * causticBand * mix(0.10, 0.26, isPaintTray);

  vec3 traySurface = mix(nonPaintBase + nonPaintSpec, (paintBase * E_tray + candyFlopSheen + flakeRad) * (1.0 - F_clear), isPaintTray);
  vec3 totalTrayLin = max(vec3(0.0), traySurface + clearRefl + topRimLight + glassCaustic);
  return clamp(toSrgb(opticalToneMap(totalTrayLin)), 0.0, 1.0);
}

void main() {
  vec2 canvasXy = vec2(vUv.x * uCanvasBounds.x, (1.0 - vUv.y) * uCanvasBounds.y);
  vec2 xy = canvasXy - uDockOrigin;

  float radius = max(1.0, uBounds.y * 0.5);
  float pxPerDp = radius / 32.0;
  vec2 dpXy = xy / pxPerDp;
  vec2 p = xy - uBounds * 0.5;
  float spanX = max(0.0, uBounds.x * 0.5 - radius);
  vec2 radial = p - vec2(clamp(p.x, -spanX, spanX), 0.0);
  float len = length(radial);
  vec2 n2 = radial / max(0.0005, len);

  float outerAlpha = 1.0 - smoothstep(radius - 0.85, radius + 0.35, len);
  if (outerAlpha <= 0.001) {
    if (uFullBleed > 0.5) {
      gl_FragColor = vec4(evalBareLacquerSrgb(canvasXy, xy, len, radius, pxPerDp, spanX, n2), 1.0);
    } else {
      gl_FragColor = vec4(0.0);
    }
    return;
  }

  float d = clamp(1.0 - len / radius, 0.0, 1.0);
  float eDp = d * 32.0;
  float u = xy.x / max(1.0, uBounds.x);
  float v = xy.y / max(1.0, uBounds.y);
  float isoX = p.x / radius;
  float isoY = p.y / radius;

  // --- 1. REAL 10MM SCULPTED 3D BEVELED CRYSTAL GEOMETRY + FLOAT-GLASS IMPERFECTIONS ---
  float shoulderD = 0.195;
  float arrisW = 0.018;
  float inBevel = smoothstep(shoulderD + arrisW, shoulderD - arrisW, d);
  float tBevel = clamp((shoulderD - d) / shoulderD, 0.0, 1.0);
  float outerWall = smoothstep(0.042, 0.0, d);
  float hCenter = glassHeight(d);
  float geomSlope = glassSlope(d);

  // Subtle physical float-glass wave & bevel micro-grinding normal perturbation
  float impEps = 0.65;
  float impC = surfaceImperfection(dpXy, inBevel, uMatteAmt);
  float impX = surfaceImperfection(dpXy + vec2(impEps, 0.0), inBevel, uMatteAmt);
  float impY = surfaceImperfection(dpXy + vec2(0.0, impEps), inBevel, uMatteAmt);
  vec2 impGrad = vec2(impX - impC, impY - impC) / impEps * 16.0;

  // Dead-flat top table -> crisp polished arris -> curving 3D bevel -> polished outer vertical edge
  vec3 N = normalize(vec3(
    n2.x * geomSlope + impGrad.x,
    n2.y * geomSlope + impGrad.y,
    1.0
  ));
  float slabH = max(2.0 * pxPerDp, (hCenter + impC * 2.0) * radius);

  // Viewing ray V (subtle phone-distance perspective)
  vec3 V = normalize(vec3((u - 0.5) * 0.18, (v - 0.5) * 0.10, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // --- 2. EXACT SPECTRAL FRESNEL & TRUE FRAUNHOFER ABBE-NUMBER DISPERSION (MATERIAL-DRIVEN IOR) ---
  float nR = uGlassIor.r;
  float nG = uGlassIor.g;
  float nB = uGlassIor.b;
  // Exact reciprocal Abbe number: 1/Vd = (nF - nC) / (nd - 1)
  float invAbbe = max(0.002, nB - nR) / max(0.20, nG - 1.0);
  float dispScale = clamp(invAbbe / 0.040, 0.25, 1.0);

  vec3 F_bare = vec3(
    fresnelDielectric(ndotv, 1.0, nR),
    fresnelDielectric(ndotv, 1.0, nG),
    fresnelDielectric(ndotv, 1.0, nB)
  );
  vec3 F_ar = vec3(
    fresnelMgF2(ndotv, nR, 656.3),
    fresnelMgF2(ndotv, nG, 552.0),
    fresnelMgF2(ndotv, nB, 486.1)
  );
  // Subtle quarter-wave MgF2 coating reduces front glare & introduces authentic faint grazing violet-amber interference
  vec3 F_enter = mix(F_bare, F_ar, uArCoatAmt * 0.72);
  vec3 T_enter = vec3(1.0) - F_enter;

  // --- 3. PRIMARY REFRACTION: 5-BAND SPECTRAL SNELL + CHROMATIC + MONOCHROMATIC SEIDEL ABERRATIONS ---
  vec2 tang = vec2(-n2.y, n2.x);
  vec2 offAxis = vec2(p.x / max(1.0, uBounds.x * 0.5), p.y / max(1.0, radius));
  float r2 = clamp(dot(offAxis, offAxis), 0.0, 2.0);
  float cornerWeight = smoothstep(0.28, 1.15, r2);
  float bevelCurv = inBevel * (0.35 + 0.65 * tBevel * tBevel);

  // Stronger optical slab depth along the sloped bevel produces an unmistakable 3D lens refraction break at the arris
  float opticalDepth = slabH * (1.28 + 1.15 * inBevel + 0.55 * F_enter.g);
  vec3 rayR = traceSlabRay(N, V, nR, opticalDepth);
  vec3 rayG = traceSlabRay(N, V, nG, opticalDepth);
  vec3 rayB = traceSlabRay(N, V, nB, opticalDepth);

  // Monochromatic Distortion (barrel bow across curved bevel + mild radial corner curvature)
  vec2 barrelDistort = -n2 * (1.65 * bevelCurv * (0.45 + 0.55 * clamp(nG - 1.45, 0.0, 0.45)) * pxPerDp)
      + offAxis * (0.42 * r2 * inBevel * pxPerDp);

  // Transverse / Lateral Chromatic Aberration scaled by true reciprocal Abbe number
  vec2 latCaPx = offAxis * (0.08 + 0.34 * inBevel * (0.45 + 0.55 * tBevel)) * dispScale * pxPerDp;

  vec2 sampleAt = xy + rayG.xy + barrelDistort;
  vec2 sampleR = sampleAt + (rayR.xy - rayG.xy) + latCaPx;
  vec2 sampleB = sampleAt + (rayB.xy - rayG.xy) - latCaPx;

  // Recessed silver selector plate geometry
  float inset = radius * 0.1875;
  float cellW = (uBounds.x - 2.0 * inset) / 5.0;
  float pillCx = inset + (uShift + 0.5) * cellW;
  float pillHalfW = max(1.0, cellW * 0.5 - radius * 0.03125);
  float pillHalfH = max(1.0, radius - inset);
  float pillR = min(pillHalfH, radius * 0.75);

  vec3 subG = evalSubstrateLinear(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  vec3 subR = evalSubstrateLinear(sampleR, pillCx, radius, pillHalfW, pillHalfH, pillR);
  vec3 subB = evalSubstrateLinear(sampleB, pillCx, radius, pillHalfW, pillHalfH, pillR);
  vec3 subDisp = vec3(subR.r, subG.g, subB.b);
  // 5-band continuous spectral integration along curved bevel (656 / 612 / 555 / 508 / 465 nm)
  if (inBevel > 0.01) {
    vec2 sampleAmber = mix(sampleR, sampleAt, 0.48);
    vec2 sampleCyan = mix(sampleAt, sampleB, 0.48);
    vec3 subAmber = evalSubstrateLinear(sampleAmber, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 subCyan = evalSubstrateLinear(sampleCyan, pillCx, radius, pillHalfW, pillHalfH, pillR);
    subDisp = vec3(
      0.62 * subR.r + 0.38 * subAmber.r,
      0.18 * subAmber.g + 0.64 * subG.g + 0.18 * subCyan.g,
      0.34 * subCyan.b + 0.66 * subB.b
    );
  }
  vec3 dispDelta = subDisp - subG;

  // Shared Bevel Aberration Kernel: Astigmatism (sagittal vs tangential split) + Petzval Field Curvature
  // + Spherical Aberration (marginal ray soft halo) + subtle Axial / Longitudinal CA
  float surfRough = mix(0.036, mix(0.044, 0.32, uMatteAmt), inBevel);
  float frostWeight = uMatteAmt * inBevel;
  vec3 subAlbedo = subDisp;
  if (inBevel > 0.01) {
    float petzvalDefocus = inBevel * (0.22 + 0.78 * tBevel) * (0.58 + 0.42 * cornerWeight);
    // Astigmatic focus split: sagittal (radial along n2) stretches more than tangential (along rim)
    float rSag = (0.40 + 1.35 * tBevel) * petzvalDefocus * pxPerDp;
    float rTan = (0.14 + 0.44 * tBevel) * petzvalDefocus * pxPerDp;
    // Marginal spherical aberration softens outer bevel contrast with a subtle wide-open optical halo
    float sphWeight = clamp(0.12 * tBevel * tBevel * inBevel * (1.0 - 0.35 * uMatteAmt), 0.0, 0.18);

    vec3 sSagP = evalSubstrateLinear(sampleAt + n2 * rSag, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 sSagM = evalSubstrateLinear(sampleAt - n2 * rSag, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 sTanP = evalSubstrateLinear(sampleAt + tang * rTan, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 sTanM = evalSubstrateLinear(sampleAt - tang * rTan, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 astigBlur = (sSagP + sSagM) * 0.34 + (sTanP + sTanM) * 0.16;
    vec3 sphHalo = (sSagP + sSagM + sTanP + sTanM) * 0.25;

    // Subtle Axial / Longitudinal CA (balanced so high-contrast edges never turn green)
    float locaAmt = clamp(0.09 * dispScale * petzvalDefocus, 0.0, 0.12);
    float focusG = mix(subDisp.g, astigBlur.g, 0.16 * petzvalDefocus);
    float focusR = mix(subDisp.r, astigBlur.r, 0.16 * petzvalDefocus + locaAmt * 0.45);
    float focusB = mix(subDisp.b, astigBlur.b, 0.16 * petzvalDefocus + locaAmt * 0.55);
    vec3 aberrated = vec3(focusR, focusG, focusB);
    subAlbedo = mix(aberrated, sphHalo, sphWeight);
  }

  // Acid-etched / ground bevel finish (Walter microfacet transmission scatter ONLY on the bevel facet)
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
    subAlbedo = mix(subAlbedo, frosted, frostWeight * 0.70) + dispDelta * (1.0 - frostWeight * 0.35) * 0.15;
  }

  float pillDist = pillSdf(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pillFeather = (0.80 + 2.0 * frostWeight) * pxPerDp;
  float silver = 1.0 - smoothstep(-pillFeather, pillFeather, pillDist);
  float pigment = 1.0 - silver;

  // --- 4. THEME-COUPLED STUDIO LIGHTING (DIRECTION, COLOR TEMPERATURE & ENVIRONMENT CONTRAST) ---
  vec3 Lside = normalize(vec3(
    uLightDir.x + uTilt.x * 0.26 * uSparkleAmt * uReflMoveAmt,
    uLightDir.y + uTilt.y * 0.22 * uSparkleAmt * uReflMoveAmt,
    uLightDir.z
  ));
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

  // 3D bevel depth shading: shadowed lower-right slope drops into deep dark crystal volume while
  // upper-left lit slope stays luminous and clear (eliminates flat 2D ring look)
  float bevelDepthShade = 1.0 - inBevel * (0.48 * sideOpp + 0.24 * tBevel);
  float shadowCreaseDrop = 1.0 - 0.24 * smoothstep(shoulderD + 0.012, shoulderD - 0.025, d) * sideOpp;

  // Substrate illuminance driven by the theme's studio light spectrum
  vec3 E_side = (vec3(1.24, 1.14, 1.00) * uLightColor) * (1.0 - F_sideIn) * (0.18 + 0.82 * ndotlSide) * (1.0 - pocketShadow * 0.48);
  vec3 E_bounce = creamPaperLin * (0.07 * inBevel * tBevel * smoothstep(0.25, 0.92, n2.y));
  float wallHemisphere = (1.0 - 0.32 * smoothstep(0.12, 0.0, d) * (0.35 + 0.65 * sideOpp)) * bevelDepthShade * shadowCreaseDrop;
  vec3 E_sub = (E_side + E_bounce + vec3(0.60, 0.60, 0.59) * mix(vec3(1.0), uLightColor, 0.25)) * wallHemisphere;

  // --- 5. BEER-LAMBERT OPTICAL VOLUME & OUTER VERTICAL-EDGE ATTENUATION ---
  vec3 T_viewIn = snellRefractDir(N, V, nG);
  vec3 T_sideIn = snellRefractDir(N, Lside, nG);
  float pathOut = rayG.z / radius;
  float pathIn = (slabH / max(0.28, -T_sideIn.z)) / radius;
  // Thick glass vertical wall & lower-right bevel slope absorb over a longer optical path -> deep jewel rim
  float bevelPathBoost = inBevel * (0.65 * tBevel + 0.95 * sideOpp * tBevel);
  float edgeLongPath = outerWall * (3.10 + 1.90 * sideOpp) * (1.0 - 0.40 * uMatteAmt);
  float totalPath = pathOut + pathIn + bevelPathBoost + edgeLongPath;
  // Material-specific Beer-Lambert optical glass absorption spectrum
  vec3 sigmaGlass = uGlassSigma;
  vec3 beerGlass = exp(-sigmaGlass * totalPath);

  // --- 6. HONEST SUBSTRATE BRDF (8 CAMERA-AUTHENTIC DOCK MATERIALS) ---
  vec3 V_in = -T_viewIn;
  vec3 L_inSide = -T_sideIn;
  vec3 H_in = normalize(L_inSide + V_in);
  float isMetallicPaint = step(uDockSubMode, 0.5);
  float isVulcanite = step(0.5, uDockSubMode) * step(uDockSubMode, 1.5);
  float isAnodizedDock = step(1.5, uDockSubMode) * step(uDockSubMode, 2.5);
  float isPianoDock = step(2.5, uDockSubMode) * step(uDockSubMode, 3.5);
  float isBakelite = step(3.5, uDockSubMode) * step(uDockSubMode, 4.5);
  float isKnurledMetal = step(4.5, uDockSubMode) * step(uDockSubMode, 5.5);
  float isOxidizedAlloy = step(5.5, uDockSubMode) * step(uDockSubMode, 6.5);
  float isUsmGrip = step(6.5, uDockSubMode);

  // Subtle micro-crowned substrate normal beneath the flat glass for classic, understated metallic flop
  vec3 nPaint = normalize(vec3(isoX * 0.020 + (uShift - 2.0) * 0.012, isoY * 0.040, 1.0));
  float ndhPaint = clamp(dot(nPaint, H_in), 0.0, 1.0);
  float flopTravel = clamp(1.0 - ndhPaint, 0.0, 1.0);

  // Candy-coat chromatic dye filter derived directly from the active dock theme pigment
  float maxPig = max(0.06, max(subG.r, max(subG.g, subG.b)));
  vec3 candyDye = pow(max(vec3(0.02), subG / maxPig), vec3(0.78));

  // Rich classic metallic flop (metallic paint themes only)
  vec3 deepVelvet = pow(max(vec3(0.0001), subAlbedo), vec3(1.24)) * 0.86;
  vec3 paintBase = mix(subAlbedo, deepVelvet, smoothstep(0.05, 0.28, flopTravel) * 0.65 * isMetallicPaint);
  float aFlop = 0.34;
  float aFlop2 = aFlop * aFlop;
  float flopDen = ndhPaint * ndhPaint * (aFlop2 - 1.0) + 1.0;
  float metallicContinuum = clamp(aFlop2 / max(0.001, PI * flopDen * flopDen), 0.0, 1.8);
  vec3 candyFlopSheen = pigment * isMetallicPaint * candyDye * vec3(1.14, 0.86, 0.56) * metallicContinuum * 0.068 * (1.0 - pocketShadow * 0.55) * bevelDepthShade;

  // 6a. Honest matte pebbled vulcanite/ebonite leatherette: true 2D Voronoi pebble domes + tight crevices + Oren-Nayar BRDF
  vec3 vulcaniteRad = vec3(0.0);
  if (isVulcanite > 0.5 && pigment > 0.01) {
    vec2 vulcDp = (sampleAt - vec2(uPlateShiftPx, 0.0)) / max(0.5, pxPerDp);
    vec2 gPos = vulcDp * 0.54;
    vec2 gId = floor(gPos);
    vec2 gFr = fract(gPos);
    float d1 = 8.0;
    float d2 = 8.0;
    vec2 bestVec = vec2(0.0);
    for (int gy = -1; gy <= 1; gy++) {
      for (int gx = -1; gx <= 1; gx++) {
        vec2 nb = vec2(float(gx), float(gy));
        vec3 rnd = hash32(gId + nb);
        vec2 pt = nb + 0.16 + 0.68 * rnd.xy;
        vec2 diff = pt - gFr;
        float dist = length(diff);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
          bestVec = diff;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
    }
    float edgeGap = clamp((d2 - d1) * 2.6, 0.0, 1.0);
    float creviceMask = smoothstep(0.04, 0.42, edgeGap);
    float pebbleDome = sqrt(max(0.0, 1.0 - clamp(d1 * d1 * 2.1, 0.0, 0.98))) * creviceMask;
    float microTooth = (vnoise(vulcDp * 2.9 + vec2(7.3, 1.9)) - 0.5) * 0.18;
    vec2 domeSlope = -bestVec * (1.75 * creviceMask) + vec2(microTooth, -microTooth) * 0.35;
    vec3 nVulc = normalize(vec3(domeSlope.x, domeSlope.y, 1.0));

    float onDiff = orenNayarDiffuse(nVulc, V_in, L_inSide, 0.78);
    float pebbleCrownSpec = cookTorranceGGX(nVulc, V_in, L_inSide, 0.46, 1.54);
    float pebbleRimLight = clamp(dot(nVulc, L_inSide), 0.0, 1.0);
    float creviceAo = mix(0.28, 1.28, pebbleDome);
    vec3 vulcAlbedo = max(subAlbedo * 1.18, vec3(0.018, 0.019, 0.020));
    vec3 vulcE = (vec3(1.45, 1.38, 1.30) * uLightColor * (1.0 - F_sideIn) * (0.24 + 1.25 * onDiff)
        + vec3(0.42, 0.43, 0.44)) * wallHemisphere * (1.0 - pocketShadow * 0.48);
    vec3 crownSheen = vec3(0.095, 0.094, 0.092) * uLightColor
        * (pebbleCrownSpec * 0.34 + pow(pebbleRimLight, 2.2) * creviceMask * 0.18)
        * wallHemisphere * (1.0 - pocketShadow * 0.50);
    vulcaniteRad = vulcAlbedo * creviceAo * vulcE + crownSheen;
  }

  // 6b. Micro-blasted anodized slate aluminum dock (Titanium & Sapphire / Magnesium Electronic)
  vec3 anodizedDockRad = vec3(0.0);
  if (isAnodizedDock > 0.5 && pigment > 0.01) {
    vec2 anDp = (sampleAt - vec2(uPlateShiftPx, 0.0)) / max(0.5, pxPerDp);
    vec3 anA = gradNoiseD(anDp * 0.78 + vec2(2.3, 8.1));
    vec3 anB = gradNoiseD(OCT_ROT * (anDp * 1.45) + vec2(11.4, 3.7));
    vec2 anGrad = anA.yz * 0.58 + (OCT_ROT_T * anB.yz) * 0.42;
    float anVal = anA.x * 0.60 + anB.x * 0.40;
    vec3 nAn = normalize(vec3(anGrad.x * 0.14, anGrad.y * 0.14, 1.0));
    float anSpec = cookTorranceGGX(nAn, V_in, L_inSide, 0.32, 1.75);
    float anGrain = 0.94 + 0.12 * anVal;
    anodizedDockRad = subAlbedo * anGrain * E_sub + (subAlbedo * 1.42 + vec3(0.036)) * uLightColor * anSpec * 0.28 * wallHemisphere;
  }

  // 6c. Hand-lacquered obsidian black paint over brass
  vec3 pianoDockRad = vec3(0.0);
  if (isPianoDock > 0.5 && pigment > 0.01) {
    float brassWear = inBevel * pow(tBevel, 2.2) * (0.28 + 0.72 * sideLit) * 0.16;
    vec3 brassUndertone = vec3(0.46, 0.33, 0.14) * brassWear;
    pianoDockRad = (subAlbedo * 0.88 + brassUndertone) * E_sub;
  }

  // 6d. Compression-molded vintage Bakelite / phenolic ebonite meter housing (analytic gradNoiseD, fixed derivative!)
  vec3 bakeliteRad = vec3(0.0);
  if (isBakelite > 0.5 && pigment > 0.01) {
    vec2 bakDp = (sampleAt - vec2(uPlateShiftPx, 0.0)) / max(0.5, pxPerDp);
    vec2 bw = vec2(gradNoiseD(bakDp * 0.045 + vec2(1.2, 4.7)).x - 0.5, gradNoiseD(bakDp * 0.045 + vec2(6.8, 2.3)).x - 0.5) * 4.5;
    vec3 flowN = gradNoiseD(vec2((bakDp.x + bw.x) * 0.14, (bakDp.y + bw.y) * 0.38));
    vec3 flourN = gradNoiseD(OCT_ROT * (bakDp * 1.08) + vec2(6.4, 1.8));
    vec3 nBak = normalize(vec3(flowN.y * 0.10 + (OCT_ROT_T * flourN.yz).x * 0.08, flowN.z * 0.10 + (OCT_ROT_T * flourN.yz).y * 0.08, 1.0));
    float bakSpec = cookTorranceGGX(nBak, V_in, L_inSide, 0.26, 1.56);
    vec3 bakTint = mix(subAlbedo * vec3(0.86, 0.80, 0.74), subAlbedo * vec3(1.22, 1.06, 0.90), flowN.x * 0.72 + flourN.x * 0.28);
    bakeliteRad = max(bakTint, vec3(0.011, 0.009, 0.008)) * (E_sub * 0.86)
        + vec3(0.068, 0.056, 0.044) * uLightColor * bakSpec * 0.38 * wallHemisphere * (1.0 - pocketShadow * 0.50);
  }

  // 6e. 45-degree cross-hatched diamond-knurled blued gunmetal steel control barrel (anti-aliased truncated crowns)
  vec3 knurledMetalRad = vec3(0.0);
  if (isKnurledMetal > 0.5 && pigment > 0.01) {
    vec2 knDp = (sampleAt - vec2(uPlateShiftPx, 0.0)) / max(0.5, pxPerDp);
    float fu = fract((knDp.x + knDp.y) * 0.40) - 0.5;
    float fv = fract((knDp.x - knDp.y) * 0.40) - 0.5;
    float au = abs(fu) * 2.0;
    float av = abs(fv) * 2.0;
    float pyrHeight = min(1.0 - au, 1.0 - av);
    float kAa = 0.08;
    float crownFlat = smoothstep(0.74 - kAa, 0.88 + kAa, pyrHeight);
    float grooveAo = mix(0.24, 1.38, smoothstep(0.06, 0.86, pyrHeight));
    float useU = smoothstep(-kAa, kAa, au - av);
    vec2 slopeDir = mix(
      vec2(sign(fv), -sign(fv)),
      vec2(sign(fu), sign(fu)),
      useU
    ) * (0.72 * smoothstep(0.02, 0.20, pyrHeight) * (1.0 - crownFlat * 0.85));
    vec3 nKnurl = normalize(vec3(slopeDir.x, slopeDir.y, 1.0));
    vec3 F_steel = fresnelConductorNK(clamp(dot(nKnurl, V_in), 0.001, 1.0), vec3(2.86, 2.78, 2.66), vec3(3.22, 3.10, 2.94));
    float knurlSpec = cookTorranceGGX(nKnurl, V_in, L_inSide, mix(0.24, 0.14, crownFlat), 1.85);
    float facetLit = clamp(dot(nKnurl, L_inSide), 0.0, 1.0);
    vec3 steelBase = max(subAlbedo * 1.24, vec3(0.020, 0.023, 0.028));
    knurledMetalRad = steelBase * grooveAo * (E_sub * (0.48 + 0.88 * facetLit))
        + F_steel * uLightColor * (knurlSpec * 0.26 + pow(facetLit, 2.6) * 0.085 * smoothstep(0.30, 0.85, pyrHeight))
          * wallHemisphere * (1.0 - pocketShadow * 0.50);
  }

  // 6f. Weathered dark oxidised magnesium-aluminium camera base (smooth organic cast patina — ZERO patchwork/pixels)
  vec3 oxidizedAlloyRad = vec3(0.0);
  if (isOxidizedAlloy > 0.5 && pigment > 0.01) {
    vec2 oxDp = (sampleAt - vec2(uPlateShiftPx, 0.0)) / max(0.5, pxPerDp);
    vec2 ow = vec2(gradNoiseD(oxDp * 0.020 + vec2(4.2, 8.7)).x - 0.5, gradNoiseD(oxDp * 0.020 + vec2(1.9, 5.4)).x - 0.5) * 10.0;
    float oxBloom = fbmRot((oxDp + ow) * 0.022 + vec2(3.1, 6.8));
    vec3 oxG1 = gradNoiseD(oxDp * 0.62 + vec2(9.3, 3.1));
    vec3 oxG2 = gradNoiseD(OCT_ROT * (oxDp * 1.24) + vec2(14.7, 6.2));
    vec2 oxGrad = oxG1.yz * 0.60 + (OCT_ROT_T * oxG2.yz) * 0.40;
    float oxMicro = (oxG1.x * 0.60 + oxG2.x * 0.40 - 0.5);
    vec3 nOx = normalize(vec3(oxGrad.x * 0.15, oxGrad.y * 0.15, 1.0));
    float oxDiff = orenNayarDiffuse(nOx, V_in, L_inSide, 0.62);
    float wornEdge = clamp(smoothstep(0.35, 0.82, oxBloom) * 0.55 + inBevel * 0.45, 0.0, 1.0);
    float oxSpec = cookTorranceGGX(nOx, V_in, L_inSide, mix(0.46, 0.30, wornEdge), 1.65);
    vec3 patinaCol = mix(max(subAlbedo * 1.08, vec3(0.024, 0.026, 0.029)), vec3(0.068, 0.072, 0.075), wornEdge * 0.45);
    float oxAo = 0.94 + (oxBloom - 0.5) * 0.12 + oxMicro * 0.06;
    oxidizedAlloyRad = patinaCol * oxAo * (E_sub * (0.48 + 0.92 * oxDiff))
        + vec3(0.115, 0.120, 0.125) * uLightColor * oxSpec * mix(0.12, 0.26, wornEdge) * wallHemisphere * (1.0 - pocketShadow * 0.50);
  }

  // 6g. Canon EF 28-135mm USM vertical-ribbed soft-touch elastomer focus/zoom grip (EOS 50e · USM)
  vec3 usmGripRad = vec3(0.0);
  if (isUsmGrip > 0.5 && pigment > 0.01) {
    vec2 usmDp = (sampleAt - vec2(uPlateShiftPx, 0.0)) / max(0.5, pxPerDp);
    float ribPhase = fract(usmDp.x * 0.38) - 0.5;
    float ribDist = abs(ribPhase) * 2.0;
    float ribPlateau = smoothstep(0.68, 0.36, ribDist);
    float ribWallSlope = sign(ribPhase) * smoothstep(0.24, 0.50, ribDist) * smoothstep(0.92, 0.56, ribDist) * 1.40;
    vec3 rubN = gradNoiseD(usmDp * 1.35 + vec2(5.1, 2.7));
    vec3 nRib = normalize(vec3(ribWallSlope + rubN.y * 0.10, rubN.z * 0.09, 1.0));
    float ribDiff = orenNayarDiffuse(nRib, V_in, L_inSide, 0.78);
    float ribShoulderSpec = cookTorranceGGX(nRib, V_in, L_inSide, 0.50, 1.52);
    float ribAo = mix(0.26, 1.24, ribPlateau);
    float ringDist = abs((usmDp.y - (uBounds.y / max(0.5, pxPerDp) - 6.0)));
    float usmGoldBand = exp(-(ringDist * ringDist) / 0.24) * 0.42;
    vec3 gripAlbedo = mix(max(subAlbedo * 1.18, vec3(0.016, 0.018, 0.021)), vec3(0.28, 0.20, 0.07), usmGoldBand);
    usmGripRad = gripAlbedo * ribAo * (E_sub * (0.34 + 1.15 * ribDiff))
        + vec3(0.082, 0.084, 0.088) * uLightColor * ribShoulderSpec * 0.34 * wallHemisphere * (1.0 - pocketShadow * 0.50);
  }

  vec3 pigmentReflectance =
      isMetallicPaint * (paintBase * E_sub + candyFlopSheen)
      + isVulcanite * vulcaniteRad
      + isAnodizedDock * anodizedDockRad
      + isPianoDock * pianoDockRad
      + isBakelite * bakeliteRad
      + isKnurledMetal * knurledMetalRad
      + isOxidizedAlloy * oxidizedAlloyRad
      + isUsmGrip * usmGripRad;
  vec3 baseReflectance = mix(subAlbedo * E_sub, pigmentReflectance, pigment);

  // Anisotropic brushed Silver (Ag) selector plate: exact complex-IOR conductor Fresnel (n + ik) + multi-scatter GGX
  vec3 F_ag = fresnelConductorNK(clamp(dot(vec3(0.0, 0.0, 1.0), V_in), 0.001, 1.0), vec3(0.140, 0.122, 0.130), vec3(4.15, 3.63, 2.82));
  float brushSpec = anisoBrushedGGX(vec3(0.0, 0.0, 1.0), V_in, L_inSide, 0.16, 0.56);
  // Multi-scattering energy compensation for brushed silver roughness (~0.34 effective roughness)
  vec3 agMultiScatter = F_ag * F_ag * 0.085 * clamp(dot(vec3(0.0, 0.0, 1.0), L_inSide), 0.0, 1.0);
  float pillRimMask = smoothstep(-2.6 * pxPerDp, -0.9 * pxPerDp, pillDist) * (1.0 - smoothstep(-0.9 * pxPerDp, 0.2 * pxPerDp, pillDist));
  vec2 pillEdgeVec = sampleAt - vec2(clamp(sampleAt.x, pillCx - (pillHalfW - pillR), pillCx + (pillHalfW - pillR)), radius);
  float pillRimLit = clamp(dot(normalize(pillEdgeVec + vec2(0.0001, 0.0001)), sideDir2), 0.0, 1.0);
  vec3 silverSpec = silver * (F_ag * brushSpec * 0.12 + agMultiScatter
      + F_ag * pillRimMask * (0.05 + 0.18 * pillRimLit));

  // --- 7. ULTRA-DENSE TWO-DEPTH METALLIC MICRO-SHEEN (LACQUERED THEMES ONLY; ZERO GLITTER ON VULCANITE) ---
  vec3 texAvg = (
    evalSubstrateLinear(sampleAt + vec2(1.2, 0.0) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt - vec2(1.2, 0.0) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt + vec2(0.0, 1.2) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt - vec2(0.0, 1.2) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR)
  ) * 0.25;
  float grainBoost = smoothstep(0.003, 0.032, dot(subG - texAvg, vec3(0.2126, 0.7152, 0.0722)));
  float flakeDensity = 0.62 + 0.38 * grainBoost;

  vec3 H_flake = normalize(H_in - vec3(nPaint.xy * 0.65, 0.0));
  float flakeLitCos = clamp(dot(nPaint, L_inSide), 0.0, 1.0);
  float flakeShadow = 1.0 - pocketShadow * 0.62;
  vec3 E_flakeIn = (vec3(1.30, 1.06, 0.78) * (1.0 - F_sideIn) * (0.18 + 0.82 * ndotlSide) * (0.42 + 0.58 * flakeLitCos)
      + vec3(0.16, 0.14, 0.11)) * wallHemisphere * flakeShadow;

  vec2 flakeCellA = floor((sampleAt - vec2(uPlateShiftPx, 0.0)) / (0.50 * pxPerDp));
  float edgeAberr = inBevel * (0.30 + 0.70 * tBevel) * (0.55 + 0.45 * cornerWeight);
  float flakeConeA = 0.088 + 0.055 * edgeAberr;
  float gA0 = evalFlakeGlint(flakeCellA, H_flake, 0.92, flakeConeA, 0.14);
  float gAN = evalFlakeGlint(flakeCellA + vec2(1.0, 0.0), H_flake, 0.92, 0.125 + 0.04 * edgeAberr, 0.14);
  float gAS = evalFlakeGlint(flakeCellA - vec2(1.0, 0.0), H_flake, 0.92, 0.125 + 0.04 * edgeAberr, 0.14);
  float gAE = evalFlakeGlint(flakeCellA + vec2(0.0, 1.0), H_flake, 0.92, 0.125 + 0.04 * edgeAberr, 0.14);
  float gAW = evalFlakeGlint(flakeCellA - vec2(0.0, 1.0), H_flake, 0.92, 0.125 + 0.04 * edgeAberr, 0.14);
  float silkySheen = (gA0 * 0.32 + (gAN + gAS + gAE + gAW) * 0.17);
  float microSpark = pow(max(0.0001, gA0), 4.2) * (1.0 - 0.72 * frostWeight);
  vec3 sheenTint = mix(candyDye * 1.10, vec3(1.20, 0.82, 0.40), 0.42);

  vec3 comaFlakeRad = vec3(0.0);
  if (inBevel > 0.02 && isMetallicPaint > 0.5) {
    vec2 comaCell = floor((sampleAt - n2 * (1.35 * tBevel * pxPerDp) - vec2(uPlateShiftPx, 0.0)) / (0.50 * pxPerDp));
    float comaHead = evalFlakeGlint(comaCell, H_flake, 0.92, 0.145, 0.16);
    vec2 comaCell2 = floor((sampleAt - n2 * (2.55 * tBevel * pxPerDp) - vec2(uPlateShiftPx, 0.0)) / (0.50 * pxPerDp));
    float comaTail = evalFlakeGlint(comaCell2, H_flake, 0.92, 0.21, 0.18);
    vec3 comaTintHead = mix(sheenTint, vec3(0.92, 0.96, 1.18), 0.30 * dispScale);
    vec3 comaTintTail = mix(sheenTint, vec3(1.34, 0.76, 0.32), 0.55 * dispScale);
    comaFlakeRad = (comaTintHead * comaHead * 0.16 + comaTintTail * comaTail * 0.11) * edgeAberr * (1.0 - 0.65 * frostWeight);
  }

  vec2 deepParallax = T_viewIn.xy * (1.35 * pxPerDp);
  vec2 flakeCellB = floor((sampleAt + deepParallax - vec2(uPlateShiftPx, 0.0)) / (0.78 * pxPerDp) + vec2(37.2, 19.7));
  float gB0 = evalFlakeGlint(flakeCellB, H_flake, 1.18, 0.105 + 0.04 * edgeAberr, 0.18);
  float gBN = evalFlakeGlint(flakeCellB + vec2(1.0, 0.0), H_flake, 1.18, 0.138, 0.18);
  float gBS = evalFlakeGlint(flakeCellB - vec2(1.0, 0.0), H_flake, 1.18, 0.138, 0.18);
  float deepSheen = gB0 * 0.50 + (gBN + gBS) * 0.25;
  vec3 deepTint = candyDye * candyDye * vec3(1.32, 0.94, 0.54);

  vec3 flakeRadiance = pigment * isMetallicPaint * uSparkleAmt * flakeDensity * E_flakeIn
      * (sheenTint * (silkySheen * 0.26 + microSpark * 0.28)
         + comaFlakeRad
         + deepTint * (deepSheen * 0.28 * (1.0 - 0.45 * frostWeight)));

  vec3 transmittedRadiance = (baseReflectance + silverSpec + flakeRadiance) * beerGlass * T_enter;

  // --- 8. SUBSTRATE-ADAPTED SECONDARY REFRACTION & BEVEL TIR CAUSTIC ---
  float isTexturedMatte = clamp(isVulcanite + isBakelite + isOxidizedAlloy + isUsmGrip, 0.0, 1.0);
  float isMachinedDock = clamp(isAnodizedDock + isKnurledMetal, 0.0, 1.0);
  float ghostGain = mix(1.0, 0.46, isTexturedMatte) * mix(1.0, 0.58, isMachinedDock);
  float causticGain = mix(1.0, 0.30, isTexturedMatte) * mix(1.0, 0.44, isMachinedDock) * mix(1.0, 0.52, isPianoDock);
  float F_internal = fresnelDielectric(clamp(N.z, 0.0, 1.0), nG, 1.0);
  vec3 beerGhost = exp(-sigmaGlass * (totalPath * 2.1));
  vec3 secondSurfaceGhost = vec3(0.0);
  if (inBevel > 0.01) {
    vec3 T_viewR = snellRefractDir(N, V, nR);
    vec3 T_viewB = snellRefractDir(N, V, nB);
    float tanTtR = length(T_viewR.xy) / max(0.30, -T_viewR.z);
    float tanTtG = length(T_viewIn.xy) / max(0.30, -T_viewIn.z);
    float tanTtB = length(T_viewB.xy) / max(0.30, -T_viewB.z);
    vec2 ghostOffR = -n2 * (2.2 * slabH * tanTtR) + latCaPx * 0.65;
    vec2 ghostOffG = -n2 * (2.2 * slabH * tanTtG);
    vec2 ghostOffB = -n2 * (2.2 * slabH * tanTtB) - latCaPx * 0.65;
    vec3 ghostSub = vec3(
      evalSubstrateLinear(sampleR + ghostOffR, pillCx, radius, pillHalfW, pillHalfH, pillR).r,
      evalSubstrateLinear(sampleAt + ghostOffG, pillCx, radius, pillHalfW, pillHalfH, pillR).g,
      evalSubstrateLinear(sampleB + ghostOffB, pillCx, radius, pillHalfW, pillHalfH, pillR).b
    );
    secondSurfaceGhost = (ghostSub * 0.24 * ghostGain * bevelDepthShade)
        * beerGhost * F_internal * inBevel * (1.0 - 0.45 * uMatteAmt);
  }

  vec3 dockGlowLin = toLinear(clamp(uDockGlow * 2.4, 0.0, 1.0));
  vec3 warmAmberCaustic = vec3(1.22, 0.86, 0.42) * uLightColor;
  float caustShift = 0.22 * dispScale;
  float cBandR = exp(-((eDp - (1.45 - caustShift)) * (eDp - (1.45 - caustShift))) / 1.35);
  float cBandG = exp(-((eDp - 1.45) * (eDp - 1.45)) / 1.35);
  float cBandB = exp(-((eDp - (1.45 + caustShift)) * (eDp - (1.45 + caustShift))) / 1.35);
  vec3 outerCausticRgb = vec3(cBandR, cBandG, cBandB);
  float pipedTirBase = inBevel * pow(max(0.0001, sideOpp), 1.65) * (0.30 + 0.70 * F_internal) * (1.0 - 0.40 * uMatteAmt);
  vec3 pipedCaustic = mix(dockGlowLin * 1.40, warmAmberCaustic, 0.56 * isMetallicPaint) * outerCausticRgb * pipedTirBase * causticGain * mix(0.86, 0.36, silver);
  vec3 tirSpark = inBevel * F_internal * (0.15 + 0.85 * sideLit) * silkySheen * flakeDensity * uSparkleAmt * pigment * isMetallicPaint * (1.0 - 0.50 * uMatteAmt)
      * mix(dockGlowLin, warmAmberCaustic, 0.48) * 0.68;

  vec3 internalRadiance = secondSurfaceGhost + pipedCaustic + tirSpark;

  // --- 9. FRONT-SURFACE REFLECTIONS COUPLED TO STUDIO LIGHT & SUBSTRATE ---
  float tiltReflX = uTilt.x * 0.42 * uSparkleAmt * uReflMoveAmt;
  float tiltReflY = uTilt.y * 0.30 * uSparkleAmt * uReflMoveAmt;
  vec3 R = reflect(-V, N);
  vec3 envRad = sampleSurroundingsRadiance(R, isoX, isoY, tiltReflX, tiltReflY, surfRough, uTopReflAmt)
      * mix(vec3(1.0), uLightColor, 0.48) * uEnvContrast;

  float ggxSide = cookTorranceGGX(N, V, Lside, surfRough, nG);
  float ggxComa = cookTorranceGGX(N, V, Lside, min(0.55, surfRough + 0.16), nG);
  float ggxBounce = cookTorranceGGX(N, V, Lbounce, max(0.28, surfRough), nG);
  float travelCoord = isoX - tiltReflX * 1.40;
  float et1 = (travelCoord + 1.15) / 2.10;
  float et2 = (travelCoord - 2.15) / 1.55;
  float edgeTravel = clamp(0.55 + 0.65 * exp(-(et1 * et1)) + 0.45 * exp(-(et2 * et2)), 0.30, 1.35);

  // Over vulcanite, Bakelite, knurled steel, or oxidised alloy keep flat-pane haze restrained so surface micro-geometry reads crisply
  float subReflScale = mix(1.0, 0.74, (isTexturedMatte + isKnurledMetal * 0.7) * (1.0 - inBevel)) * mix(1.0, 1.12, isPianoDock);
  vec3 envRefl = envRad * F_enter * subReflScale * mix(1.0, mix(0.84, 0.68, inBevel), silver);
  float comaWing = ggxComa * inBevel * tBevel * abs(n2.x) * (1.0 - 0.55 * uMatteAmt);
  vec3 sideInPlaneSpec = (vec3(1.66, 1.56, 1.40) * uLightColor) * (ggxSide * (0.08 + 0.92 * inBevel * edgeTravel) + comaWing * 0.24)
      * mix(1.0, 0.62, silver);
  float arrisDist = abs(d - shoulderD);
  float arrisSpecBand = exp(-(arrisDist * arrisDist) / max(0.00008, 0.00024 * (1.0 + 3.2 * uMatteAmt)));
  vec3 arrisCreaseGlint = (vec3(2.12, 2.02, 1.84) * uLightColor) * arrisSpecBand * pow(max(0.0001, sideLit), 1.35)
      * F_enter * (1.0 - 0.68 * uMatteAmt) * mix(1.0, 0.65, silver);
  vec3 paperBounceRefl = creamPaperLin * (ggxBounce * 0.08 + 0.10 * bottomFacing * inBevel * tBevel * tBevel * F_enter.g)
      * smoothstep(0.20, 0.90, n2.y) * mix(1.0, 0.52, silver);
  vec3 satinSheen = frostWeight * (vec3(0.25, 0.23, 0.20) * uLightColor) * (0.10 + 0.90 * sideLit * edgeTravel) * mix(0.82, 0.42, silver);

  vec3 surfaceReflection = envRefl + sideInPlaneSpec + arrisCreaseGlint + paperBounceRefl + satinSheen;

  // --- 10. WAVE-OPTICAL FRESNEL EDGE DIFFRACTION & OUTER POLISHED EDGE ARRIS ---
  float coherence = exp(-surfRough * surfRough * 7.5);
  float diffEnv = smoothstep(3.2, 0.25, eDp) * (0.12 + 0.88 * sideLit) * coherence;
  float fR = max(0.0, exp(-eDp * 0.65) * cos(eDp * 1.38 - 0.55)) * diffEnv;
  float fG = max(0.0, exp(-eDp * 0.66) * cos(eDp * 1.46 - 0.55)) * diffEnv;
  float fB = max(0.0, exp(-eDp * 0.68) * cos(eDp * 1.56 - 0.55)) * diffEnv;
  vec3 diffractionRad = vec3(fR, fG, fB) * F_enter * mix(0.09, 0.04, silver);

  // Razor-thin outer polished edge arris catchlight (crisp warm daylight primary + subtle cream rim on lower edge)
  float outerArris = smoothstep(mix(0.75, 1.15, uMatteAmt), 0.04, eDp);
  float arrisDir = clamp((0.96 * pow(max(0.0001, sideLit), 1.25) + 0.06) * edgeTravel, 0.0, 1.35);
  float lowerArrisBounce = smoothstep(0.35, 0.96, n2.y) * 0.16;
  vec3 outerArrisRad = (vec3(1.62, 1.48, 1.24) * arrisDir + creamPaperLin * lowerArrisBounce)
      * outerArris * F_enter * mix(0.95, 0.58, uMatteAmt);

  // --- 11. LINEAR RADIANCE -> FILMIC SHOULDER -> sRGB ---
  vec3 totalLinear = max(vec3(0.0), transmittedRadiance + internalRadiance + surfaceReflection + diffractionRad + outerArrisRad);
  vec3 finalSrgb = clamp(toSrgb(opticalToneMap(totalLinear)), 0.0, 1.0);

  if (uFullBleed > 0.5 && outerAlpha < 0.999) {
    vec3 traySrgb = evalBareLacquerSrgb(canvasXy, xy, len, radius, pxPerDp, spanX, n2);
    gl_FragColor = vec4(mix(traySrgb, finalSrgb, outerAlpha), 1.0);
  } else {
    gl_FragColor = vec4(finalSrgb, outerAlpha);
  }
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
  tiltReflections,
  arCoatingEnabled,
  fullBleedBase,
  onSelect,
}) => {
  const trayRef = useRef<HTMLElement | null>(null);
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
  const tiltReflRef = useRef(tiltReflections);
  const arCoatRef = useRef(arCoatingEnabled);
  const fullBleedRef = useRef(fullBleedBase);
  themeRef.current = theme;
  finishRef.current = chamferFinish;
  materialRef.current = glassMaterial;
  topReflRef.current = topFaceReflection;
  tiltReflRef.current = tiltReflections;
  arCoatRef.current = arCoatingEnabled;
  fullBleedRef.current = fullBleedBase;

  useEffect(() => {
    if (!draggingRef.current) {
      targetPosRef.current = activeIndex;
    }
  }, [activeIndex]);

  const isLightweight = theme.id === 'field_draft';

  useEffect(() => {
    if (isLightweight) {
      setWebglReady(false);
      return;
    }
    const canvas = canvasRef.current;
    const container = containerRef.current;
    const tray = trayRef.current;
    if (!canvas || !container || !tray) return;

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
      canvasBounds: gl.getUniformLocation(prog, 'uCanvasBounds'),
      dockOrigin: gl.getUniformLocation(prog, 'uDockOrigin'),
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
      arCoatAmt: gl.getUniformLocation(prog, 'uArCoatAmt'),
      vulcaniteAmt: gl.getUniformLocation(prog, 'uVulcaniteAmt'),
      dockSubMode: gl.getUniformLocation(prog, 'uDockSubMode'),
      lightColor: gl.getUniformLocation(prog, 'uLightColor'),
      lightDir: gl.getUniformLocation(prog, 'uLightDir'),
      envContrast: gl.getUniformLocation(prog, 'uEnvContrast'),
      fullBleed: gl.getUniformLocation(prog, 'uFullBleed'),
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

    let canvasCssW = 360;
    let canvasCssH = 64;
    let dockCssW = 360;
    let dockCssH = 64;
    let dockOriginX = 0;
    let dockOriginY = 0;

    const syncLayout = () => {
      const trayRect = tray.getBoundingClientRect();
      const dockRect = container.getBoundingClientRect();
      canvasCssW = Math.max(1, trayRect.width);
      canvasCssH = Math.max(1, trayRect.height);
      dockCssW = Math.max(1, dockRect.width);
      dockCssH = Math.max(1, dockRect.height);
      dockOriginX = dockRect.left - trayRect.left;
      dockOriginY = dockRect.top - trayRect.top;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pw = Math.round(canvasCssW * dpr);
      const ph = Math.round(canvasCssH * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    syncLayout();
    const ro = new ResizeObserver(syncLayout);
    ro.observe(tray);
    ro.observe(container);

    let raf = 0;
    let lastTs = performance.now();
    const smooth = {
      init: false,
      dockRgb: [0.30, 0.07, 0.12] as [number, number, number],
      dockGlow: [0.21, 0.075, 0.03] as [number, number, number],
      matte: 0.0,
      ior: [1.514, 1.519, 1.527] as [number, number, number],
      sigma: [0.095, 0.032, 0.088] as [number, number, number],
      arCoat: 0.0,
      lightColor: [1.10, 1.03, 0.92] as [number, number, number],
      lightDir: [-0.88, -0.34, 0.33] as [number, number, number],
      envContrast: 1.0,
    };

    const frame = (ts: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      // Keep canvas & inlaid dock geometry locked during layout/mode toggles
      syncLayout();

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

      // Render single-piece optical glass shader (+ optional continuous lacquered base)
      const t = themeRef.current;
      const [dr, dg, db] = hexToFloatRgb(t.dockHex);
      const isOxblood = t.dockHex.toUpperCase() === '#4E121E';
      const glowR = isOxblood ? 0.21 : Math.max(0.04, Math.min(0.36, dr * 0.42 + 0.16));
      const glowG = isOxblood ? 0.075 : Math.max(0.04, Math.min(0.32, dg * 0.42 + 0.11));
      const glowB = isOxblood ? 0.03 : Math.max(0.03, Math.min(0.30, db * 0.42 + 0.05));
      const mat = GLASS_MATERIALS[materialRef.current] ?? GLASS_MATERIALS.float;
      const optics = resolveThemeOptics(t);
      const targetMatte = CHAMFER_MATTE_AMT[finishRef.current];
      const targetAr = arCoatRef.current ? 1.0 : 0.0;

      const k = smooth.init ? 1 - Math.exp(-dt * 6.5) : 1;
      smooth.init = true;
      const tRgb: [number, number, number] = [dr, dg, db];
      const tGlow: [number, number, number] = [glowR, glowG, glowB];
      for (let i = 0; i < 3; i++) {
        smooth.dockRgb[i] += (tRgb[i] - smooth.dockRgb[i]) * k;
        smooth.dockGlow[i] += (tGlow[i] - smooth.dockGlow[i]) * k;
        smooth.ior[i] += (mat.ior[i] - smooth.ior[i]) * k;
        smooth.sigma[i] += (mat.sigma[i] - smooth.sigma[i]) * k;
        smooth.lightColor[i] += (optics.lightColor[i] - smooth.lightColor[i]) * k;
        smooth.lightDir[i] += (optics.lightDir[i] - smooth.lightDir[i]) * k;
      }
      smooth.matte += (targetMatte - smooth.matte) * k;
      smooth.arCoat += (targetAr - smooth.arCoat) * k;
      smooth.envContrast += (optics.envContrast - smooth.envContrast) * k;

      const radius = dockCssH * 0.5;
      const inset = radius * 0.1875;
      const cellW = (dockCssW - 2 * inset) / items.length;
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

      gl.uniform2f(uLoc.canvasBounds, canvasCssW, canvasCssH);
      gl.uniform2f(uLoc.dockOrigin, dockOriginX, dockOriginY);
      gl.uniform2f(uLoc.bounds, dockCssW, dockCssH);
      gl.uniform1f(uLoc.shift, currentPosRef.current);
      gl.uniform3f(uLoc.dockRgb, smooth.dockRgb[0], smooth.dockRgb[1], smooth.dockRgb[2]);
      gl.uniform3f(uLoc.dockGlow, smooth.dockGlow[0], smooth.dockGlow[1], smooth.dockGlow[2]);
      gl.uniform1f(uLoc.useNativeOxblood, 0.0);
      gl.uniform1f(uLoc.reflMoveAmt, tiltReflRef.current ? 1.0 : 0.0);
      gl.uniform1f(uLoc.matteAmt, smooth.matte);
      gl.uniform1f(uLoc.sparkleAmt, 1.0);
      gl.uniform1f(uLoc.plateShiftPx, plateShiftPx);
      gl.uniform2f(uLoc.tilt, tilt.x, tilt.y);
      gl.uniform3f(uLoc.glassIor, smooth.ior[0], smooth.ior[1], smooth.ior[2]);
      gl.uniform3f(uLoc.glassSigma, smooth.sigma[0], smooth.sigma[1], smooth.sigma[2]);
      gl.uniform1f(uLoc.topReflAmt, topReflRef.current ? 1.0 : 0.0);
      gl.uniform1f(uLoc.arCoatAmt, smooth.arCoat);
      gl.uniform1f(uLoc.vulcaniteAmt, optics.dockSubstrateMode === 1 ? 1.0 : 0.0);
      gl.uniform1f(uLoc.dockSubMode, optics.dockSubstrateMode);
      gl.uniform3f(uLoc.lightColor, smooth.lightColor[0], smooth.lightColor[1], smooth.lightColor[2]);
      gl.uniform3f(uLoc.lightDir, smooth.lightDir[0], smooth.lightDir[1], smooth.lightDir[2]);
      gl.uniform1f(uLoc.envContrast, smooth.envContrast);
      gl.uniform1f(uLoc.fullBleed, fullBleedRef.current ? 1.0 : 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);

    let refAlpha: number | null = null;
    let refBeta: number | null = null;
    let refGamma: number | null = null;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (!tiltReflRef.current) return;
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
    window.addEventListener('deviceorientation', onOrientation, { passive: true });

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('deviceorientation', onOrientation);
      gl.deleteTexture(pigmentTex);
      gl.deleteTexture(silverTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [items.length, isLightweight]);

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

  const updateTiltFromClient = (clientX: number, clientY: number) => {
    const el = fullBleedBase ? trayRef.current : containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
    const ny = ((clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;
    tiltRef.current.tx = Math.max(-1, Math.min(1, nx * 0.55));
    tiltRef.current.ty = Math.max(-1, Math.min(1, ny * 0.45));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    targetPosRef.current = posFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    updateTiltFromClient(e.clientX, e.clientY);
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
      ref={trayRef}
      aria-label="Primary navigation"
      onPointerMove={fullBleedBase ? (e) => updateTiltFromClient(e.clientX, e.clientY) : undefined}
      onPointerLeave={fullBleedBase ? handlePointerLeave : undefined}
      className={
        fullBleedBase
          ? 'fixed bottom-0 left-0 right-0 z-30 flex justify-center px-3 pt-[10px] pb-[max(14px,env(safe-area-inset-bottom))] select-none touch-none overflow-hidden'
          : 'fixed bottom-4 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.5rem)] max-w-[430px] rounded-full select-none touch-none overflow-hidden'
      }
      style={{
        boxShadow: isLightweight
          ? '0 4px 14px rgba(18, 22, 26, 0.22)'
          : fullBleedBase
            ? '0 -1px 0 rgba(22, 6, 9, 0.28), 0 -10px 26px rgba(20, 6, 10, 0.16)'
            : glassMaterial === 'float'
              ? '0 1px 2px rgba(20,14,12,0.28), 5px 10px 22px -6px rgba(20,16,14,0.34), 3px 6px 12px -3px rgba(34,128,98,0.22)'
              : glassMaterial === 'flint'
                ? '0 1px 2px rgba(20,14,12,0.28), 5px 10px 22px -6px rgba(20,16,14,0.34), 3px 6px 12px -3px rgba(212,170,104,0.20)'
                : '0 1px 2px rgba(20,14,12,0.28), 5px 10px 22px -6px rgba(20,16,14,0.32), 3px 6px 10px -4px rgba(244,248,252,0.20)',
        backgroundColor: webglReady && !isLightweight ? 'transparent' : theme.dockHex,
      }}
    >
      {/* Unified Optical Glass & Continuous Metallic Lacquer Canvas (skipped in Field Draft lightweight mode) */}
      {!isLightweight && (
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full block pointer-events-none"
          aria-hidden="true"
        />
      )}

      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={!fullBleedBase ? handlePointerLeave : undefined}
        className={
          fullBleedBase
            ? 'relative z-10 w-full max-w-[430px] h-16 rounded-full cursor-pointer'
            : 'relative z-10 w-full h-16 rounded-full cursor-pointer'
        }
      >
        {/* Lightweight selector pill when WebGL glass is bypassed */}
        {(isLightweight || !webglReady) && (
          <div
            aria-hidden="true"
            className="absolute top-[6px] bottom-[6px] rounded-[24px] transition-all duration-200 pointer-events-none"
            style={{
              left: `calc(6px + (${activeIndex} * (100% - 12px) / ${items.length}) + 1px)`,
              width: `calc((100% - 12px) / ${items.length} - 2px)`,
              backgroundColor: '#D9DCE0',
            }}
          />
        )}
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
