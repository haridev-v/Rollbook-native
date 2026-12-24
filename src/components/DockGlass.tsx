import React, { useEffect, useRef, useState } from 'react';
import { DockTab, ThemeSpec } from '../types/rollbook';
import {
  deriveThemeTokens,
  DockSignatureFeature,
  resolveDockSignatureFeature,
  resolveLensCoatingSpec,
} from '../lib/theme';
import {
  CameraMaterialComposition,
  resolveMaterialComposition,
} from '../lib/materialLibrary';
import {
  packMaterialForGpu,
  resolveEvaluationFidelity,
  stepCompositionMorph,
} from '../lib/materialEvaluator';
import { TactileTuning, triggerTactileFeedback } from '../lib/tactileEngine';
import { FIXED_UI_LIGHT_DIR, tiltSensorHub } from '../lib/tiltSensorHub';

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
  cameraName?: string | null;
  tactileSurface?: boolean;
  materialComposition?: CameraMaterialComposition;
  chamferFinish: ChamferFinish;
  glassMaterial: GlassMaterial;
  topFaceReflection: boolean;
  tiltReflections: boolean;
  arCoatingEnabled: boolean;
  fullBleedBase: boolean;
  tactileTuning?: TactileTuning;
  hapticsEnabled?: boolean;
  mechanicalSoundEnabled?: boolean;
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

// Unified 7-Layer Parametric Optical Window & Recessed Material Chamber Evaluator.
// The bottom pane acts as a precision-milled camera housing with a flush optical glass
// aperture window looking down across a real air gap onto the recessed underlying material
// (supple grain leather, Stuttgart vulcanite, moulded elastomer rubber, diamond-knurled
// steel, Bakelite, cast alloy, or deep lacquer). The substrate stays physically stationary
// inside the chamber with true depth parallax, directional bezel & reticle shadows, and
// real multi-scale micro-self-shadowing.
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
uniform vec3 uFrameRgb;
uniform vec2 uFrameMeta;   // x = frameMetalWeight, y = frameRoughness
uniform float uReflMoveAmt;
uniform float uMatteAmt;
uniform float uSparkleAmt;
uniform vec2 uTilt;
uniform vec3 uGlassIor;
uniform vec3 uGlassSigma;
uniform float uTopReflAmt;
uniform float uArCoatAmt;
uniform vec3 uLightColor;
uniform vec3 uLightDir;
uniform float uEnvContrast;
uniform float uFullBleed;

// Unified 7-Layer Parametric Material Uniforms (from materialEvaluator.ts)
uniform vec3 uOptN;
uniform vec3 uOptK;
uniform vec4 uFinish;      // roughness, anisotropy, polishAngle, radialPolish
uniform vec4 uMicroA;      // grainAmp, grainFreq, brushAmp, leatherRelief
uniform vec4 uMicroB;      // polymerRibRelief, knurlAmp, flakeDensity, seleniumGrid
uniform vec4 uCoating;     // thicknessNm, ior, clearcoatWeight, inlayGold
uniform vec4 uGeom;        // bevelWidthDp, chamferSharpness, filletRadiusDp, engravingDepth
uniform vec4 uPigmentMeta; // flopStrength, bakeliteFlow, transmission, metallicWeight
uniform vec4 uAgeing;      // patina, oxidation, wearPolishing, evalQuality
// Camera aesthetic feature & distinctive optical lens AR coating + tactile view morph
uniform vec4 uFeatureMeta;     // x=tactileAmt (0..1), y=clothFabricAmt, z=machinedSheenAmt, w=seleniumCellAmt
uniform vec3 uLensCoatPrimary; // iconic lens AR reflection color at normal incidence
uniform vec3 uLensCoatGrazing; // iconic lens AR shift color at grazing / bevel incidence
uniform float uLensCoatAmt;    // lens coating optical reflection strength

const float PI = 3.14159265;
const mat2 OCT_ROT = mat2(0.80, -0.60, 0.60, 0.80);
const mat2 OCT_ROT_T = mat2(0.80, 0.60, -0.60, 0.80);

vec3 toLinear(vec3 s) {
  return pow(max(vec3(0.0001), s), vec3(2.2));
}

vec3 toSrgb(vec3 l) {
  return pow(max(vec3(0.0001), l), vec3(1.0 / 2.2));
}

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

// Unchanged thick optical glass slab profile — chamfer angle adapts via chamferSharp
// while preserving full crystal thickness and depth.
float glassHeight(float d, float chamferSharp) {
  float dc = clamp(d, 0.0, 1.0);
  float shoulderD = mix(0.225, 0.190, chamferSharp);
  float arrisW = mix(0.034, 0.016, chamferSharp);
  float tArris = clamp((shoulderD + arrisW - dc) / (2.0 * arrisW), 0.0, 1.0);
  float sInt = tArris * tArris * tArris * (1.0 - 0.5 * tArris);
  float drop = (dc < shoulderD - arrisW)
      ? ((shoulderD - arrisW - dc) + arrisW)
      : (2.0 * arrisW * sInt);
  float outerWall = smoothstep(0.042, 0.0, dc);
  return 0.40 - (0.44 * drop + 0.187 * drop * drop / shoulderD) - 0.05 * outerWall * outerWall;
}

float glassSlope(float d, float chamferSharp) {
  float dc = clamp(d, 0.0, 1.0);
  float shoulderD = mix(0.225, 0.190, chamferSharp);
  float arrisW = mix(0.034, 0.016, chamferSharp);
  float inBevel = smoothstep(shoulderD + arrisW, shoulderD - arrisW, dc);
  float tB = clamp((shoulderD - dc) / shoulderD, 0.0, 1.0);
  float outerLip = smoothstep(0.042, 0.0, dc);
  float crispSlope = 0.44 + 0.56 * tB * tB;
  float softSlope = sin(tB * 1.48) * 0.80;
  return inBevel * mix(softSlope, crispSlope, chamferSharp) + mix(1.85, 2.40, chamferSharp) * pow(max(0.0001, outerLip), 1.55);
}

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
  float ref = 0.472;
  vec3 s = (uDockRgb / ref) * 0.72 + 0.30;
  vec3 o = uDockRgb - s * ref;
  float lum = dot(raw, vec3(0.35, 0.35, 0.30));
  vec3 mono = vec3(raw.r * 0.65 + lum * 0.35);
  return clamp(mono * s + o, 0.0, 1.0);
}

// Samples the stationary underlying material base albedo (no pill overlay — the pill floats above!)
vec3 sampleUnderlyingPigmentLinear(vec2 coord) {
  vec2 lo = vec2(1.0, 1.0);
  vec2 hi = max(lo, uBounds - vec2(1.0, 1.0));
  vec2 c = clamp(coord, lo, hi);
  vec2 pigUv = vec2(fract(c.x / max(1.0, uBounds.x)), c.y / max(1.0, uBounds.y));
  return toLinear(tintPigment(texture2D(uPigmentTex, pigUv).rgb));
}

// Samples the STATIONARY underlying brushed-alloy material plate revealed through the sliding window aperture
vec3 sampleStationaryWindowPlateLinear(vec2 coord) {
  vec2 silUv = clamp(
    vec2(
      coord.x / max(1.0, uBounds.x),
      coord.y / max(1.0, uBounds.y)
    ),
    vec2(0.004),
    vec2(0.996)
  );
  return toLinear(texture2D(uSilverTex, silUv).rgb);
}

float fresnelDielectric(float cosTi, float n1, float n2) {
  float ci = clamp(cosTi, 0.0, 1.0);
  float eta = n1 / n2;
  float sin2Tt = eta * eta * max(0.0, 1.0 - ci * ci);
  if (sin2Tt >= 1.0) return 1.0;
  float ct = sqrt(max(0.0, 1.0 - sin2Tt));
  float rs = (n1 * ci - n2 * ct) / max(0.0001, n1 * ci + n2 * ct);
  float rp = (n2 * ci - n1 * ct) / max(0.0001, n2 * ci + n1 * ct);
  return clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
}

float fresnelMgF2(float cosTi, float nGlass, float lambdaNm, float thicknessNm, float nf) {
  float ci = clamp(cosTi, 0.001, 1.0);
  float sin2Tf = (1.0 - ci * ci) / max(1.01, nf * nf);
  float cf = sqrt(max(0.001, 1.0 - sin2Tf));
  float r1 = sqrt(max(0.0, fresnelDielectric(ci, 1.0, nf)));
  float r2 = sqrt(max(0.0, fresnelDielectric(cf, nf, nGlass)));
  float delta = (4.0 * PI * max(80.0, thicknessNm) * cf) / lambdaNm;
  float cDel = cos(delta);
  float num = r1 * r1 + r2 * r2 + 2.0 * r1 * r2 * cDel;
  float den = 1.0 + r1 * r1 * r2 * r2 + 2.0 * r1 * r2 * cDel;
  return clamp(num / max(0.0001, den), 0.0, 1.0);
}

vec3 evalConductorFresnel(float cosTi, vec3 n, vec3 k, float evalQuality) {
  float c = clamp(cosTi, 0.001, 1.0);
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

vec3 snellRefractDir(vec3 N, vec3 V, float ior) {
  float ndotv = clamp(dot(N, V), 0.001, 1.0);
  float eta = 1.0 / ior;
  float k = max(0.0, 1.0 - eta * eta * (1.0 - ndotv * ndotv));
  return normalize(-eta * V + (eta * ndotv - sqrt(k)) * N);
}

vec3 traceSlabRay(vec3 N, vec3 V, float ior, float h) {
  vec3 T = snellRefractDir(N, V, ior);
  float pathL = h / max(0.25, -T.z);
  float eta = 1.0 / ior;
  float tz0 = -sqrt(max(0.1, 1.0 - eta * eta * (1.0 - V.z * V.z)));
  float path0 = h / max(0.25, -tz0);
  vec2 dxy = T.xy * pathL - (-eta * V.xy) * path0;
  return vec3(dxy.x, dxy.y, pathL);
}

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

// Charlie / Ashikhmin grazing microfiber sheen for supple leatherette & matte EPDM rubber
float charlieVelvetSheen(vec3 N, vec3 V, vec3 L, float rough) {
  float ndotv = clamp(dot(N, V), 0.001, 1.0);
  float ndotl = clamp(dot(N, L), 0.0, 1.0);
  vec3 H = normalize(L + V);
  float ndoth = clamp(dot(N, H), 0.0, 1.0);
  float invR = 1.0 / max(0.18, rough);
  float sin2h = max(0.0001, 1.0 - ndoth * ndoth);
  float D = (2.0 + invR) * pow(sin2h, invR * 0.5) / (2.0 * PI);
  float graze = pow(1.0 - ndotv, 2.6);
  return min(2.2, D * (0.28 + 0.72 * graze) * (0.35 + 0.65 * ndotl));
}

vec3 sampleSurroundingsRadiance(vec3 R, float isoX, float isoY, float tiltX, float tiltY, float rough, float topReflAmt) {
  float ex = R.x + isoX * 0.028 - tiltX * 0.36;
  float ey = R.y + isoY * 0.045 - tiltY * 0.30;
  float blur = 0.020 + rough * 0.48;

  float sL = ex + 0.34 * ey;
  float winLX = smoothstep(-1.32 - blur, -1.18 + blur * 0.35, sL)
      - smoothstep(-0.74 - blur * 0.35, -0.64 + blur, sL);
  float winLY = smoothstep(-1.14 - blur, -0.96 + blur * 0.35, ey)
      - smoothstep(-0.08 - blur * 0.35, 0.06 + blur, ey);
  float winL = clamp(winLX * winLY, 0.0, 1.0);
  float mH = (ey + 0.44) / (0.040 + rough * 0.14);
  float mV = (sL + 0.98) / (0.034 + rough * 0.12);
  float mullionL = max(0.14, 1.0 - (0.78 * exp(-(mH * mH)) + 0.54 * exp(-(mV * mV))) * (1.0 - rough * 0.58));
  float fL = (sL + 0.66) / (0.08 + rough * 0.18);
  float frameOccL = exp(-(fL * fL)) * 0.72;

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

  float skyStrip = (smoothstep(-1.12 - blur, -0.96 + blur * 0.35, ey) - smoothstep(-0.82 - blur * 0.35, -0.72 + blur, ey))
      * smoothstep(0.62, -0.45, ex);

  float negX = ex / (0.64 + rough * 0.22);
  float negY = (ey + 0.04) / (0.60 + rough * 0.22);
  float negFill = exp(-(negX * negX + negY * negY));
  float roomOcc = clamp(negFill * mix(0.97, 0.96, topReflAmt) + frameOccL + frameOccR, 0.0, 0.99);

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
  float skyContour = smoothstep(-0.08, 0.16, flatPerp + 0.035 * sin(flatDiag * 26.0));
  vec3 skyColor = mix(vec3(1.16, 1.11, 1.00), vec3(0.98, 0.94, 0.87), skyContour);
  float flatMask = smoothstep(0.38, 0.22, length(R.xy));
  // Restrained, haze-free optical anti-reflection glass sheen over the flat center
  vec3 flatTableSheen = skyColor * (pane1 * 0.68 + pane2 * 0.44) * crossBar * flatMask * topReflAmt;

  float groundBand = smoothstep(0.74 - blur * 0.4, 0.94 + blur * 0.4, ey);
  vec3 groundBounce = vec3(0.925, 0.900, 0.836) * groundBand * 0.44;

  vec3 warmWindow = vec3(4.55, 4.15, 3.54) * winL * mullionL;
  vec3 fillWindow = vec3(0.60, 0.58, 0.54) * winR * sillR;
  vec3 topLintel = vec3(1.08, 1.03, 0.94) * skyStrip * 0.58;
  vec3 roomBase = mix(vec3(0.008, 0.008, 0.009), vec3(0.032, 0.030, 0.027), smoothstep(0.55, -0.75, ey)) * (1.0 - roomOcc);

  return roomBase + flatTableSheen + warmWindow + fillWindow + topLintel + groundBounce;
}

float evalFlakeGlint(vec2 cell, vec3 H_in, float flakeSpread, float coneWidth, float densityThresh) {
  vec3 h = hash32(cell);
  float densityGate = smoothstep(densityThresh, 0.98, h.z);
  vec3 nf = normalize(vec3((h.x - 0.5) * flakeSpread, (h.y - 0.5) * flakeSpread, 1.0));
  float ndh = clamp(dot(nf, H_in), 0.0, 1.0);
  float sin2 = max(0.0, 1.0 - ndh * ndh);
  return exp(-sin2 / max(0.0004, coneWidth)) * densityGate;
}

// ============================================================================
// PHYSICAL MICRO-GEOMETRY EVALUATORS (FOR HEIGHTFIELDS & MICRO-SELF-SHADOWING)
// ============================================================================

// Organic non-axis-aligned Voronoi leather / vulcanite pebble evaluator.
// Pre-rotated by OCT_ROT with dual-frequency hide domain warp + high jitter so
// pebble islands NEVER align on a square grid (verified against real camera macro photos).
// Returns vec4(pebbleDome, creviceMask, slopeX, slopeY); outputs per-cell tone hash via outTone.
vec4 evalOrganicLeatherCell(vec2 dpCoord, float pebbleScale, float hideStretch, out float cellTone) {
  float invScale = 1.0 / max(0.35, pebbleScale);
  // Dual-octave organic hide domain warp: curls polygon borders into natural leather islands
  vec2 warpLow = vec2(
    gradNoiseD(dpCoord * 0.065 + vec2(3.1, 7.4)).x - 0.5,
    gradNoiseD(dpCoord * 0.065 + vec2(9.2, 1.8)).x - 0.5
  ) * (0.48 * invScale);
  vec2 warpMid = vec2(
    gradNoiseD(OCT_ROT * (dpCoord * pebbleScale * 0.62) + vec2(5.7, 2.3)).x - 0.5,
    gradNoiseD(OCT_ROT * (dpCoord * pebbleScale * 0.62) + vec2(14.1, 8.9)).x - 0.5
  ) * (0.20 * invScale);
  vec2 warped = dpCoord + warpLow + warpMid;
  // Rotate lattice off-axis (~37 deg) + apply subtle hide-tension stretch (calfskin / baby-elephant)
  vec2 stretched = vec2(warped.x * (1.0 - 0.24 * hideStretch), warped.y * (1.08 + 0.42 * hideStretch));
  vec2 gPos = (OCT_ROT * stretched) * pebbleScale;
  vec2 gId = floor(gPos);
  vec2 gFr = fract(gPos);
  float d1 = 8.0;
  float d2 = 8.0;
  vec2 bestVec = vec2(0.0);
  float bestTone = 0.5;
  for (int gy = -1; gy <= 1; gy++) {
    for (int gx = -1; gx <= 1; gx++) {
      vec2 nb = vec2(float(gx), float(gy));
      vec3 rnd = hash32(gId + nb);
      // High jitter (0.06..0.94) destroys lattice regularity completely
      vec2 pt = nb + 0.06 + 0.88 * rnd.xy;
      vec2 diff = pt - gFr;
      float dist = length(diff);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
        bestVec = diff;
        bestTone = rnd.z;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  cellTone = bestTone;
  // Organic winding hairline valleys between rounded pebble domes (not angular tiles)
  float borderDist = clamp((d2 - d1) * 2.15, 0.0, 1.0);
  float creviceMask = smoothstep(0.03, 0.48, borderDist);
  float radialDome = sqrt(max(0.0, 1.0 - clamp(d1 * d1 * 1.65, 0.0, 0.96)));
  float pebbleDome = mix(creviceMask * 0.72, radialDome * creviceMask, 0.68);
  // Rotate normal slope back from Voronoi space into screen dp space
  vec2 slopeDp = OCT_ROT_T * (-bestVec);
  return vec4(pebbleDome, creviceMask, slopeDp.x, slopeDp.y);
}

// Fast height-only tap matching the rotated organic Voronoi lattice for raking self-shadowing
float evalLeatherHeightShadowTap(vec2 dpCoord, float pebbleScale, float hideStretch) {
  float invScale = 1.0 / max(0.35, pebbleScale);
  vec2 warpLow = vec2(
    gradNoiseD(dpCoord * 0.065 + vec2(3.1, 7.4)).x - 0.5,
    gradNoiseD(dpCoord * 0.065 + vec2(9.2, 1.8)).x - 0.5
  ) * (0.48 * invScale);
  vec2 stretched = vec2((dpCoord.x + warpLow.x) * (1.0 - 0.24 * hideStretch), (dpCoord.y + warpLow.y) * (1.08 + 0.42 * hideStretch));
  vec2 gPos = (OCT_ROT * stretched) * pebbleScale;
  vec2 gId = floor(gPos);
  vec2 gFr = fract(gPos);
  float d1 = 8.0;
  float d2 = 8.0;
  for (int gy = -1; gy <= 1; gy++) {
    for (int gx = -1; gx <= 1; gx++) {
      vec2 nb = vec2(float(gx), float(gy));
      vec3 rnd = hash32(gId + nb);
      vec2 pt = nb + 0.06 + 0.88 * rnd.xy;
      float dist = length(pt - gFr);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }
  float borderDist = clamp((d2 - d1) * 2.15, 0.0, 1.0);
  float creviceMask = smoothstep(0.03, 0.48, borderDist);
  float radialDome = sqrt(max(0.0, 1.0 - clamp(d1 * d1 * 1.65, 0.0, 0.96)));
  return mix(creviceMask * 0.72, radialDome * creviceMask, 0.68);
}

// Sculpted moulded EPDM elastomer rib profile: returns vec2(height [0..1], wallSlope)
vec2 evalElastomerRibProfile(float xCoord, float ribFreq) {
  float phase = fract(xCoord * ribFreq) - 0.5;
  float dist = abs(phase) * 2.0;
  float height = smoothstep(0.76, 0.28, dist);
  float wallSlope = sign(phase) * smoothstep(0.18, 0.46, dist) * smoothstep(0.92, 0.56, dist) * 1.56;
  return vec2(height, wallSlope);
}

// 45-degree truncated diamond-knurled height [0..1]
float evalKnurlHeight(vec2 dpCoord, float knurlFreq) {
  float fu = fract((dpCoord.x + dpCoord.y) * knurlFreq) - 0.5;
  float fv = fract((dpCoord.x - dpCoord.y) * knurlFreq) - 0.5;
  return min(1.0 - abs(fu) * 2.0, 1.0 - abs(fv) * 2.0);
}

// ============================================================================
// UNIFIED CONTINUOUS 7-LAYER PARAMETRIC RECESSED CHAMBER SUBSTRATE EVALUATOR
// Models physical leatherette, hard Wetzlar vulcanite, Stuttgart morocco,
// baby-elephant creased hide, moulded EPDM rubber, diamond-knurled steel,
// compression-moulded Bakelite, weathered cast alloy, and candy metallic lacquer.
// ============================================================================
vec3 evalParametricDockSubstrate(
  vec2 dpCoord,
  vec3 rawAlbedo,
  vec3 V_dir,
  vec3 L_dir,
  vec3 E_direct,
  vec3 E_ambient,
  float goldBandMask,
  float specMask,
  float wearEdgeMask
) {
  float leatherAmt = clamp(uMicroA.w, 0.0, 1.0);
  float ribAmt = clamp(uMicroB.x, 0.0, 1.0);
  float knurlAmt = clamp(uMicroB.y, 0.0, 1.0);
  float bakeliteAmt = clamp(uPigmentMeta.y, 0.0, 1.0);
  float patinaAmt = clamp(uAgeing.x, 0.0, 1.0);
  float oxidationAmt = clamp(uAgeing.y, 0.0, 1.0);
  float wearAmt = clamp(uAgeing.z, 0.0, 1.0);
  float evalQuality = uAgeing.w;
  float metalW = clamp(uPigmentMeta.w, 0.0, 1.0);
  float grainAmp = uMicroA.x;
  float grainFreq = max(0.35, uMicroA.y);
  float subRough = clamp(uFinish.x, 0.08, 0.86);
  float hideStretch = clamp(uFinish.y, 0.0, 1.0);
  float inlayGold = clamp(uCoating.w, 0.0, 1.0);

  vec2 microSlope = vec2(0.0);
  float cavityAo = 1.0;
  float microSelfShadow = 1.0;
  float crownHighlight = 0.0;
  float velvetSheenAmt = 0.0;
  float suppleLeatherFactor = 0.0;
  vec3 albedo = rawAlbedo;
  float effRough = subRough;

  // 1. Fine isotropic grain / elastomer mould stipple / anodized micro-beading
  if (grainAmp > 0.015) {
    vec3 g1 = gradNoiseD(dpCoord * grainFreq + vec2(2.3, 8.1));
    vec3 g2 = gradNoiseD(OCT_ROT * (dpCoord * grainFreq * 1.92) + vec2(11.4, 3.7));
    vec2 gGrad = g1.yz * 0.56 + (OCT_ROT_T * g2.yz) * 0.44;
    float gVal = g1.x * 0.58 + g2.x * 0.42;
    microSlope += gGrad * grainAmp;
    cavityAo *= (0.94 + 0.12 * gVal);
  }

  // 2. Real Camera Leatherette, Stuttgart Morocco, Calfskin & Wetzlar Vulcanite
  if (leatherAmt > 0.005) {
    // Authentic macro scale: ~1.1-1.8dp pebbles for Morocco/Nikon, ~0.75-1.0dp for Leica vulcanite
    float pebbleScale = 0.64 * clamp(grainFreq / 0.88, 0.58, 1.95);
    float cellTone = 0.5;
    vec4 lCell = evalOrganicLeatherCell(dpCoord, pebbleScale, hideStretch, cellTone);
    float pebbleDome = lCell.x;
    float creviceMask = lCell.y;

    // Gentle macro hide tension undulation + fine organic dermis micro-pores across crowns
    vec3 hideMacro = gradNoiseD(dpCoord * 0.036 + vec2(4.1, 2.6));
    vec3 dermisPore = gradNoiseD(OCT_ROT * (dpCoord * pebbleScale * 3.8) + vec2(13.7, 5.2));
    // Secondary crisp sub-pebble stipple for hard vulcanized rubber (Leica M2/M3, Nikon F, Zorki)
    vec3 vulcStipple = gradNoiseD(OCT_ROT * (dpCoord * pebbleScale * 2.15) + vec2(21.4, 9.8));

    // Continuous differentiation: supple morocco/calfskin leatherette vs hard brittle vulcanite
    suppleLeatherFactor = clamp((subRough - 0.54) * 3.8 + hideStretch * 0.55 + patinaAmt * 0.28, 0.0, 1.0) * leatherAmt;
    float vulcaniteHardness = (1.0 - suppleLeatherFactor) * leatherAmt;

    // Subtle organic winding macro hide-crease veins on calfskin & baby-elephant leatherette
    float creaseVein = 0.0;
    if (hideStretch > 0.20) {
      float veinWave = abs(gradNoiseD(vec2(dpCoord.x * 0.14, dpCoord.y * 0.46) + hideMacro.yz * 1.4).x - 0.5) * 2.0;
      creaseVein = (1.0 - smoothstep(0.02, 0.14, veinWave)) * clamp((hideStretch - 0.20) * 1.5, 0.0, 1.0);
    }

    vec2 pebbleSlope = lCell.zw * (mix(1.75, 1.48, suppleLeatherFactor) * creviceMask)
        + (OCT_ROT_T * dermisPore.yz) * (0.22 * pebbleDome)
        + (OCT_ROT_T * vulcStipple.yz) * (0.34 * vulcaniteHardness * creviceMask)
        + hideMacro.yz * 0.10;
    microSlope += pebbleSlope * leatherAmt;

    // Directional micro-self-shadowing: raised pebbles cast real raking shadows into leeward creases
    if (evalQuality > 0.75) {
      float hTowardLight = evalLeatherHeightShadowTap(dpCoord + L_dir.xy * (0.52 / pebbleScale), pebbleScale, hideStretch);
      float occ = clamp((hTowardLight - pebbleDome) * 2.35, 0.0, 1.0);
      microSelfShadow *= mix(1.0, 1.0 - 0.64 * occ, leatherAmt);
    } else {
      float approxOcc = clamp(dot(lCell.zw, -L_dir.xy) * 0.85, 0.0, 1.0) * (1.0 - pebbleDome * 0.75);
      microSelfShadow *= mix(1.0, 1.0 - 0.48 * approxOcc, leatherAmt);
    }

    // Deep matte valleys between pebbles; gently burnished crowns (glossier on hard aged vulcanite)
    float crownPol = smoothstep(0.38, 0.92, pebbleDome) * (1.0 - creaseVein * 0.55);
    float valleyAo = mix(0.24, 1.30, pebbleDome) * (1.0 - creaseVein * 0.42) * (0.94 + 0.12 * cellTone);
    cavityAo *= mix(1.0, valleyAo, leatherAmt);
    effRough = mix(effRough, mix(0.84, mix(0.24, 0.38, suppleLeatherFactor), crownPol), leatherAmt);
    crownHighlight += crownPol * leatherAmt;
    velvetSheenAmt += (0.20 + 0.80 * pebbleDome) * (0.30 + 0.70 * suppleLeatherFactor) * leatherAmt;

    // Warm oil-tanned undertone on supple morocco/calfskin crowns vs cool slate-ebony vulcanite
    vec3 leatherTint = mix(
      vec3(1.06, 1.08, 1.11),
      vec3(1.18, 1.10, 1.02),
      suppleLeatherFactor * (0.35 + 0.65 * crownPol)
    );
    vec3 lBase = max(albedo * leatherTint * (0.93 + 0.14 * dermisPore.x), vec3(0.014, 0.014, 0.015));
    albedo = mix(albedo, lBase, leatherAmt);
  }

  // 3. Moulded EPDM Elastomer Grip Rubber (trapezoidal ribs + bead-blasted mould micro-stipple)
  if (ribAmt > 0.005) {
    float ribFreq = 0.36 * clamp(grainFreq / 0.95, 0.48, 2.15);
    vec2 rProf = evalElastomerRibProfile(dpCoord.x, ribFreq);
    float ribHeight = rProf.x;
    float ribWallSlope = rProf.y;

    // Bead-blasted mould cavity micro-stipple so rubber feels soft & grippy, not glossy plastic
    vec3 rubStipple = gradNoiseD(dpCoord * 2.55 + vec2(7.3, 4.9));
    microSlope.x += ribWallSlope * ribAmt;
    microSlope += rubStipple.yz * (0.26 * ribAmt);

    // Real directional channel self-shadowing across the moulded rib valleys
    float ribLightH = evalElastomerRibProfile(dpCoord.x + L_dir.x * (0.44 / ribFreq), ribFreq).x;
    float ribOcc = clamp((ribLightH - ribHeight) * 2.15, 0.0, 1.0);
    microSelfShadow *= mix(1.0, 1.0 - 0.66 * ribOcc, ribAmt);

    cavityAo *= mix(1.0, mix(0.24, 1.26, ribHeight) * (0.94 + 0.12 * rubStipple.x), ribAmt);
    effRough = mix(effRough, mix(0.82, 0.60, ribHeight), ribAmt);
    velvetSheenAmt += (0.30 + 0.70 * ribHeight) * 0.62 * ribAmt;
    albedo = mix(albedo, max(albedo * 1.12, vec3(0.017, 0.019, 0.021)), ribAmt);
  }

  // 4. Fine precision 45-deg truncated diamond-knurled metal (physical horological ~2.3dp pitch, alias-free AA)
  float knurlCrown = 0.0;
  float knurlHeight = 0.5;
  if (knurlAmt > 0.005) {
    float knurlFreq = clamp(0.36 + grainFreq * 0.06, 0.38, 0.46);
    float fu = fract((dpCoord.x + dpCoord.y) * knurlFreq) - 0.5;
    float fv = fract((dpCoord.x - dpCoord.y) * knurlFreq) - 0.5;
    float au = abs(fu) * 2.0;
    float av = abs(fv) * 2.0;
    knurlHeight = min(1.0 - au, 1.0 - av);
    float kAa = max(0.085, knurlFreq * 1.15);
    knurlCrown = smoothstep(0.68 - kAa, 0.84 + kAa, knurlHeight);
    float useU = smoothstep(-kAa, kAa, au - av);
    vec2 slopeDir = mix(vec2(sign(fv), -sign(fv)), vec2(sign(fu), sign(fu)), useU)
        * (0.94 * smoothstep(0.02, 0.22, knurlHeight) * (1.0 - knurlCrown * 0.88));
    microSlope += slopeDir * knurlAmt;

    float kLightH = evalKnurlHeight(dpCoord + L_dir.xy * (0.36 / knurlFreq), knurlFreq);
    float kOcc = clamp((kLightH - knurlHeight) * 2.25, 0.0, 1.0);
    microSelfShadow *= mix(1.0, 1.0 - 0.64 * kOcc, knurlAmt);

    cavityAo *= mix(1.0, mix(0.22, 1.54, smoothstep(0.04, 0.82, knurlHeight)), knurlAmt);
    effRough = mix(effRough, 0.14, knurlAmt * (0.38 + 0.62 * knurlCrown));
    metalW = max(metalW, knurlAmt * 0.86);
    crownHighlight += knurlCrown * knurlAmt * 0.85;
    albedo = mix(albedo, max(albedo * 1.24, vec3(0.024, 0.027, 0.033)), knurlAmt);
  }

  // 5. Compression-moulded vintage Bakelite resin flow & phenolic wood flour
  if (bakeliteAmt > 0.005) {
    vec2 bw = vec2(gradNoiseD(dpCoord * 0.045 + vec2(1.2, 4.7)).x - 0.5, gradNoiseD(dpCoord * 0.045 + vec2(6.8, 2.3)).x - 0.5) * 4.5;
    vec3 flowN = gradNoiseD(vec2((dpCoord.x + bw.x) * 0.14, (dpCoord.y + bw.y) * 0.36));
    vec3 flourN = gradNoiseD(OCT_ROT * (dpCoord * 1.08) + vec2(6.4, 1.8));
    microSlope += (flowN.yz * 0.11 + (OCT_ROT_T * flourN.yz) * 0.08) * bakeliteAmt;
    vec3 bakTint = mix(albedo * vec3(0.86, 0.80, 0.74), albedo * vec3(1.24, 1.08, 0.90), flowN.x * 0.72 + flourN.x * 0.28);
    albedo = mix(albedo, max(bakTint, vec3(0.011, 0.009, 0.008)), bakeliteAmt);
  }

  // 6. Weathered cast oxide patina bloom & edge burnish
  float wornEdge = 0.0;
  if (patinaAmt > 0.005) {
    vec2 ow = vec2(gradNoiseD(dpCoord * 0.020 + vec2(4.2, 8.7)).x - 0.5, gradNoiseD(dpCoord * 0.020 + vec2(1.9, 5.4)).x - 0.5) * 10.0;
    float oxBloom = evalQuality > 0.75
        ? fbmRot((dpCoord + ow) * 0.022 + vec2(3.1, 6.8))
        : gradNoiseD((dpCoord + ow) * 0.026 + vec2(3.1, 6.8)).x;
    wornEdge = clamp(smoothstep(0.35, 0.82, oxBloom) * 0.55 + wearEdgeMask * 0.45, 0.0, 1.0) * patinaAmt;
    cavityAo *= mix(1.0, 0.94 + (oxBloom - 0.5) * 0.14, patinaAmt);
    effRough = mix(effRough, max(0.28, effRough - 0.14), wornEdge);
    vec3 patCol = mix(max(albedo * 1.08, vec3(0.024, 0.026, 0.029)), vec3(0.068, 0.072, 0.075), wornEdge * 0.45);
    albedo = mix(albedo, patCol, patinaAmt);
  }

  // Piano lacquer brass undertone along worn edges
  float brassUndertoneAmt = (1.0 - patinaAmt) * wearAmt * wearEdgeMask * 0.20;
  albedo += vec3(0.46, 0.33, 0.14) * brassUndertoneAmt;

  // Recessed USM anodized gold band
  float goldLine = goldBandMask * inlayGold;
  albedo = mix(albedo, vec3(0.34, 0.24, 0.09), goldLine * 0.76);

  // Dark-field raking chamber key light (low elevation) reveals pebble/rib/knurl relief with deep crevices and zero haze
  vec3 L_rakeSub = normalize(vec3(L_dir.x * 1.20, L_dir.y * 1.20, max(0.24, L_dir.z * 0.58)));
  vec3 nS = normalize(vec3(microSlope.x, microSlope.y, 1.0));
  float ndl = clamp(dot(nS, L_rakeSub), 0.0, 1.0);
  float orenWeight = clamp(max(oxidationAmt, max(ribAmt * 0.86, leatherAmt * 0.62)), 0.0, 1.0);
  float onDiff = orenWeight > 0.05 ? orenNayarDiffuse(nS, V_dir, L_rakeSub, mix(0.68, 0.82, ribAmt)) : ndl;
  float diffTerm = mix(ndl, onDiff, orenWeight);

  float ggxBroad = cookTorranceGGX(nS, V_dir, L_rakeSub, effRough, mix(1.51, 1.84, metalW));
  float ggxCrown = crownHighlight > 0.01
      ? cookTorranceGGX(nS, V_dir, L_rakeSub, mix(0.20, 0.32, suppleLeatherFactor), 1.54) * crownHighlight
      : 0.0;
  float sheenTerm = velvetSheenAmt > 0.01
      ? charlieVelvetSheen(nS, V_dir, L_rakeSub, mix(0.58, 0.46, suppleLeatherFactor)) * velvetSheenAmt
      : 0.0;

  vec3 F_cond = metalW > 0.01
      ? evalConductorFresnel(clamp(dot(nS, V_dir), 0.001, 1.0), uOptN, uOptK, evalQuality)
      : vec3(0.10);

  // Constant diffuse low-power illumination linked strictly to the display plane normal
  vec3 L_overheadSub = vec3(0.0, 0.0, 1.0);
  vec3 warmLobbyCol = vec3(1.06, 0.94, 0.78);
  float ndlOvSub = clamp(dot(nS, L_overheadSub), 0.0, 1.0);
  float ggxOvSub = cookTorranceGGX(nS, V_dir, L_overheadSub, max(0.18, effRough), mix(1.52, 1.78, metalW));

  // Separate strong raking oblique key-light irradiance from low-power display-normal diffuse fill
  float reliefBoost = clamp(leatherAmt + ribAmt + knurlAmt + patinaAmt * 0.6, 0.0, 1.0);
  vec3 directIrrad = E_direct * mix(1.0, 0.06 + 1.62 * diffTerm, reliefBoost) * microSelfShadow
      + warmLobbyCol * (0.045 * ndlOvSub * microSelfShadow) * specMask;
  vec3 totalIrrad = directIrrad + E_ambient;

  vec3 specColor = mix(
    mix(vec3(0.084, 0.086, 0.090), vec3(0.072, 0.058, 0.044), bakeliteAmt),
    F_cond * mix(vec3(0.46, 0.50, 0.56), vec3(0.70, 0.73, 0.78), knurlCrown),
    metalW
  );
  float specWeight = mix(0.24, 0.42, max(metalW, bakeliteAmt * 0.7)) * (1.0 - 0.35 * patinaAmt * (1.0 - wornEdge));
  vec3 specRad = specColor * uLightColor * microSelfShadow
      * (ggxBroad * specWeight + ggxCrown * mix(0.32, 0.24, suppleLeatherFactor)
         + pow(ndl, 2.6) * 0.11 * (leatherAmt + knurlAmt * smoothstep(0.3, 0.85, knurlHeight)))
      * specMask
      + specColor * warmLobbyCol * ggxOvSub * (0.06 + 0.12 * crownHighlight) * microSelfShadow * specMask;

  // Grazing microfiber velvet sheen for supple leather & matte EPDM rubber
  vec3 sheenColor = mix(vec3(0.095, 0.100, 0.110), vec3(0.128, 0.108, 0.090), suppleLeatherFactor);
  vec3 velvetRad = sheenColor * mix(uLightColor, warmLobbyCol, 0.35) * sheenTerm * (0.30 + 0.70 * microSelfShadow) * specMask;
  specRad += vec3(0.62, 0.46, 0.16) * uLightColor * goldLine * 0.30 * specMask;

  return albedo * cavityAo * totalIrrad + specRad + velvetRad;
}

// ============================================================================
// PRECISION-MILLED CAMERA HOUSING BEZEL SURROUNDING THE OPTICAL WINDOW
// Concave inward bevel around the aperture opening: catches crisp light on the
// far (sideOpp) inner lip and drops into concave shadow on the near (sideLit) lip!
// ============================================================================
vec3 evalApertureHousingSrgb(vec2 canvasXy, vec2 xy, float len, float radius, float pxPerDp, float spanX, vec2 n2) {
  float uTray = canvasXy.x / max(1.0, uCanvasBounds.x);
  float vTray = canvasXy.y / max(1.0, uCanvasBounds.y);
  float topDp = canvasXy.y / pxPerDp;
  float outDp = max(0.0, len - radius) / pxPerDp;

  float frameMetal = clamp(uFrameMeta.x, 0.0, 1.0);
  float frameRough = clamp(uFrameMeta.y, 0.14, 0.68);
  vec3 frameLin = toLinear(uFrameRgb);

  // Subtle satin brushed metal grain along horizontal housing axis
  vec2 trayDp = canvasXy / max(0.5, pxPerDp);
  float brush = (vnoise(vec2(trayDp.x * 0.24, trayDp.y * 2.85)) - 0.5) * 0.065 * (0.35 + 0.65 * frameMetal);
  float microBead = (vnoise(trayDp * 1.45 + vec2(3.1, 8.7)) - 0.5) * 0.035;

  // Concave inward-sloping milled bevel around the aperture cutout!
  float bevelW = mix(4.2, 2.8, clamp(uGeom.y, 0.0, 1.0));
  float recessLip = smoothstep(bevelW, 0.0, outDp);
  // Gasket seating groove right where the glass meets the milled housing
  float gasketGroove = smoothstep(0.95, 0.0, outDp);
  // Crisp top chamfer along the upper edge of the bottom pane
  float topLipMask = smoothstep(2.4, 0.0, topDp);

  // CONCAVE NORMAL: slopes INWARD (-n2) into the recessed optical aperture!
  vec2 inwardSlope = -n2 * (0.64 * recessLip);
  vec3 nFrame = normalize(vec3(
    inwardSlope.x + (uTray - 0.5) * 0.03 + microBead * 0.4,
    inwardSlope.y - 0.32 * topLipMask + (vTray - 0.5) * 0.04 + brush * 0.8,
    1.0
  ));
  vec3 V_frame = normalize(vec3((uTray - 0.5) * 0.18, (vTray - 0.5) * 0.10, 1.0));
  vec3 Lside = normalize(vec3(
    uLightDir.x + uTilt.x * 0.26 * uSparkleAmt * uReflMoveAmt,
    uLightDir.y + uTilt.y * 0.22 * uSparkleAmt * uReflMoveAmt,
    uLightDir.z
  ));
  vec2 sideDir2 = normalize(Lside.xy);
  // Far wall of a concave bevel faces the key light (sideOpp > 0)
  float farBevelLit = clamp(-dot(n2, sideDir2), 0.0, 1.0);
  float nearBevelSh = clamp(dot(n2, sideDir2), 0.0, 1.0);

  float ndotl = clamp(dot(nFrame, Lside), 0.0, 1.0);
  float ndotv = clamp(dot(nFrame, V_frame), 0.001, 1.0);
  float deckGrad = mix(1.03, 0.90, smoothstep(0.0, 1.0, vTray));

  // Concave bevel shading: near lip shadowed, far lip illuminated by studio key
  float bevelShade = 1.0 - 0.34 * recessLip * nearBevelSh + 0.18 * recessLip * farBevelLit;
  float gasketAo = 1.0 - 0.58 * gasketGroove;
  vec3 E_frame = ((vec3(1.14, 1.07, 0.96) * uLightColor) * (0.30 + 0.70 * ndotl) + vec3(0.68, 0.67, 0.65)) * deckGrad * bevelShade * gasketAo;

  float ax = mix(frameRough, frameRough * 0.55, frameMetal);
  float ay = mix(frameRough, min(0.75, frameRough * 1.55), frameMetal);
  float anisoSpec = anisoBrushedGGX(nFrame, V_frame, Lside, ax, ay);
  float bevelSpec = cookTorranceGGX(nFrame, V_frame, Lside, max(0.14, frameRough * 0.65), 1.62);

  vec3 L_ovFrame = vec3(0.0, 0.0, 1.0);
  vec3 warmLobbyFrame = vec3(1.06, 0.94, 0.78);
  float ovFrameNdl = clamp(dot(nFrame, L_ovFrame), 0.0, 1.0);
  float ovFrameSpec = cookTorranceGGX(nFrame, V_frame, L_ovFrame, max(0.16, frameRough * 0.82), 1.60);

  vec3 specTint = mix(vec3(0.14, 0.14, 0.15), mix(vec3(0.58), frameLin * 1.18 + vec3(0.24), 0.65), frameMetal);
  vec3 frameSurf = frameLin * (1.0 + brush + microBead) * (E_frame + warmLobbyFrame * (0.24 * ovFrameNdl) * gasketAo);
  vec3 frameSpec = specTint * uLightColor * (anisoSpec * 0.24 + bevelSpec * recessLip * (0.25 + 1.15 * farBevelLit)) * gasketAo
      + specTint * warmLobbyFrame * ovFrameSpec * (0.18 + 0.24 * recessLip) * gasketAo;

  // Crisp milled inner arris highlight right along the outer rim of the recessed bevel
  float outerBevelArris = exp(-((outDp - bevelW * 0.85) * (outDp - bevelW * 0.85)) / 0.42);
  vec3 arrisRim = mix(vec3(0.16), vec3(0.54), frameMetal) * mix(uLightColor, warmLobbyFrame, 0.45) * outerBevelArris * (0.18 + 0.82 * nearBevelSh);

  // Top edge machined hairline separating bottom pane from page canvas
  float topHairline = smoothstep(1.25, 0.0, topDp);
  vec3 topRim = (vec3(1.06, 0.99, 0.90) * mix(uLightColor, warmLobbyFrame, 0.5)) * topHairline * mix(0.14, 0.28, frameMetal);

  vec3 totalLin = max(vec3(0.0), frameSurf + frameSpec + arrisRim + topRim);
  return clamp(toSrgb(opticalToneMap(totalLin)), 0.0, 1.0);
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
      gl_FragColor = vec4(evalApertureHousingSrgb(canvasXy, xy, len, radius, pxPerDp, spanX, n2), 1.0);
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

  // --- 1. UNCHANGED THICK OPTICAL GLASS WINDOW GEOMETRY (ADAPTIVE CHAMFER ANGLE ONLY) ---
  float chamferSharp = clamp(uGeom.y, 0.0, 1.0);
  float evalQuality = uAgeing.w;
  float shoulderD = mix(0.225, 0.190, chamferSharp);
  float arrisW = mix(0.034, 0.016, chamferSharp);
  float inBevel = smoothstep(shoulderD + arrisW, shoulderD - arrisW, d);
  float tBevel = clamp((shoulderD - d) / shoulderD, 0.0, 1.0);
  float outerWall = smoothstep(0.042, 0.0, d);
  float hCenter = glassHeight(d, chamferSharp);
  float geomSlope = glassSlope(d, chamferSharp);

  float impEps = 0.65;
  float impC = surfaceImperfection(dpXy, inBevel, uMatteAmt);
  float impX = surfaceImperfection(dpXy + vec2(impEps, 0.0), inBevel, uMatteAmt);
  float impY = surfaceImperfection(dpXy + vec2(0.0, impEps), inBevel, uMatteAmt);
  vec2 impGrad = vec2(impX - impC, impY - impC) / impEps * 16.0;

  vec3 N = normalize(vec3(
    n2.x * geomSlope + impGrad.x,
    n2.y * geomSlope + impGrad.y,
    1.0
  ));
  float slabH = max(2.0 * pxPerDp, (hCenter + impC * 2.0) * radius);

  vec3 V = normalize(vec3((u - 0.5) * 0.20, (v - 0.5) * 0.12, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // --- 2. OPTICAL GLASS SPECTRAL FRESNEL & THIN-FILM COATING ---
  float nR = uGlassIor.r;
  float nG = uGlassIor.g;
  float nB = uGlassIor.b;
  float invAbbe = max(0.002, nB - nR) / max(0.20, nG - 1.0);
  float dispScale = clamp(invAbbe / 0.040, 0.25, 1.0);

  vec3 F_bare = vec3(
    fresnelDielectric(ndotv, 1.0, nR),
    fresnelDielectric(ndotv, 1.0, nG),
    fresnelDielectric(ndotv, 1.0, nB)
  );
  float coatThick = max(100.0, uCoating.x);
  float coatIor = max(1.30, min(1.60, uCoating.y));
  vec3 F_ar = vec3(
    fresnelMgF2(ndotv, nR, 656.3, coatThick, coatIor),
    fresnelMgF2(ndotv, nG, 552.0, coatThick, coatIor),
    fresnelMgF2(ndotv, nB, 486.1, coatThick, coatIor)
  );
  vec3 F_enter = mix(F_bare, F_ar, uArCoatAmt * 0.72);
  vec3 T_enter = vec3(1.0) - F_enter;

  // --- 3. PRIMARY REFRACTION, SEIDEL ABERRATIONS & AIR-GAP DEPTH PARALLAX ---
  vec2 tang = vec2(-n2.y, n2.x);
  vec2 offAxis = vec2(p.x / max(1.0, uBounds.x * 0.5), p.y / max(1.0, radius));
  float r2 = clamp(dot(offAxis, offAxis), 0.0, 2.0);
  float cornerWeight = smoothstep(0.28, 1.15, r2);
  float bevelCurv = inBevel * (0.35 + 0.65 * tBevel * tBevel);

  float opticalDepth = slabH * (1.28 + 1.15 * inBevel + 0.55 * F_enter.g);
  vec3 rayR = traceSlabRay(N, V, nR, opticalDepth);
  vec3 rayG = traceSlabRay(N, V, nG, opticalDepth);
  vec3 rayB = traceSlabRay(N, V, nB, opticalDepth);

  vec2 barrelDistort = -n2 * (1.65 * bevelCurv * (0.45 + 0.55 * clamp(nG - 1.45, 0.0, 0.45)) * pxPerDp)
      + offAxis * (0.42 * r2 * inBevel * pxPerDp);
  vec2 latCaPx = offAxis * (0.08 + 0.34 * inBevel * (0.45 + 0.55 * tBevel)) * dispScale * pxPerDp;

  // Underlying material sits sufficiently far below the viewing glass across an air gap
  // to exhibit genuine slight parallax independent of the glass pane and active pill.
  vec2 airGapParallaxPx = (-V.xy * 4.6 + vec2(-uTilt.x * 4.8, -uTilt.y * 3.0) * uReflMoveAmt) * pxPerDp;

  // Active pill floats at the upper optical plane directly under the thick glass slab
  vec2 reticleAt = xy + rayG.xy * 0.72 + barrelDistort * 0.82;
  // Underlying leather/rubber/metal floor stays stationary in world space below the air gap
  vec2 floorAt = xy + rayG.xy + barrelDistort + airGapParallaxPx;
  vec2 floorR = floorAt + (rayR.xy - rayG.xy) + latCaPx;
  vec2 floorB = floorAt + (rayB.xy - rayG.xy) - latCaPx;

  float inset = radius * 0.1875;
  float cellW = (uBounds.x - 2.0 * inset) / 5.0;
  float pillCx = inset + (uShift + 0.5) * cellW;
  float pillHalfW = max(1.0, cellW * 0.5 - radius * 0.03125);
  float pillHalfH = max(1.0, radius - inset);
  // Adaptive pill corner fillet: crisper architectural radius on Stuttgart/Leica, fuller on organic EOS
  float pillR = min(pillHalfH, radius * mix(0.76, 0.56, chamferSharp));

  vec3 subG = sampleUnderlyingPigmentLinear(floorAt);
  vec3 subR = sampleUnderlyingPigmentLinear(floorR);
  vec3 subB = sampleUnderlyingPigmentLinear(floorB);
  vec3 subDisp = vec3(subR.r, subG.g, subB.b);
  if (inBevel > 0.01 && evalQuality > 0.75) {
    vec3 subAmber = sampleUnderlyingPigmentLinear(mix(floorR, floorAt, 0.48));
    vec3 subCyan = sampleUnderlyingPigmentLinear(mix(floorAt, floorB, 0.48));
    subDisp = vec3(
      0.62 * subR.r + 0.38 * subAmber.r,
      0.18 * subAmber.g + 0.64 * subG.g + 0.18 * subCyan.g,
      0.34 * subCyan.b + 0.66 * subB.b
    );
  }
  vec3 dispDelta = subDisp - subG;

  float surfRough = mix(0.036, mix(0.044, 0.32, uMatteAmt), inBevel);
  float frostWeight = uMatteAmt * inBevel;
  vec3 subAlbedo = subDisp;
  if (inBevel > 0.01 && evalQuality > 0.75) {
    float petzvalDefocus = inBevel * (0.22 + 0.78 * tBevel) * (0.58 + 0.42 * cornerWeight);
    float rSag = (0.40 + 1.35 * tBevel) * petzvalDefocus * pxPerDp;
    float rTan = (0.14 + 0.44 * tBevel) * petzvalDefocus * pxPerDp;
    float sphWeight = clamp(0.12 * tBevel * tBevel * inBevel * (1.0 - 0.35 * uMatteAmt), 0.0, 0.18);
    vec3 sSagP = sampleUnderlyingPigmentLinear(floorAt + n2 * rSag);
    vec3 sSagM = sampleUnderlyingPigmentLinear(floorAt - n2 * rSag);
    vec3 sTanP = sampleUnderlyingPigmentLinear(floorAt + tang * rTan);
    vec3 sTanM = sampleUnderlyingPigmentLinear(floorAt - tang * rTan);
    vec3 astigBlur = (sSagP + sSagM) * 0.34 + (sTanP + sTanM) * 0.16;
    vec3 sphHalo = (sSagP + sSagM + sTanP + sTanM) * 0.25;
    float locaAmt = clamp(0.09 * dispScale * petzvalDefocus, 0.0, 0.12);
    vec3 aberrated = vec3(
      mix(subDisp.r, astigBlur.r, 0.16 * petzvalDefocus + locaAmt * 0.45),
      mix(subDisp.g, astigBlur.g, 0.16 * petzvalDefocus),
      mix(subDisp.b, astigBlur.b, 0.16 * petzvalDefocus + locaAmt * 0.55)
    );
    subAlbedo = mix(aberrated, sphHalo, sphWeight);
  }

  if (frostWeight > 0.01) {
    vec3 mj = hash32(xy);
    float scatterConePx = slabH * surfRough * (1.0 - 1.0 / nG) * 1.50;
    vec2 jit = (mj.xy - 0.5) * scatterConePx * 1.25;
    vec3 f0 = sampleUnderlyingPigmentLinear(floorAt + jit);
    vec3 f1 = sampleUnderlyingPigmentLinear(floorAt + vec2(scatterConePx, 0.0));
    vec3 f2 = sampleUnderlyingPigmentLinear(floorAt - vec2(scatterConePx, 0.0));
    vec3 f3 = sampleUnderlyingPigmentLinear(floorAt + vec2(0.0, scatterConePx));
    vec3 f4 = sampleUnderlyingPigmentLinear(floorAt - vec2(0.0, scatterConePx));
    vec3 frosted = (f0 + f1 + f2 + f3 + f4) * 0.20;
    subAlbedo = mix(subAlbedo, frosted, frostWeight * 0.70) + dispDelta * (1.0 - frostWeight * 0.35) * 0.15;
  }

  // Sliding window aperture cut cleanly into the dark chamber deck, revealing a deeper
  // stationary brushed-alloy plate beneath the continuous thick glass slab.
  float pillDist = pillSdf(reticleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pillFeather = (0.80 + 2.0 * frostWeight) * pxPerDp;
  float silver = 1.0 - smoothstep(-pillFeather, pillFeather, pillDist);
  float pigment = 1.0 - silver;

  // Deeper parallax offset inside the recessed window cavity (plate sits below the aperture mask)
  vec2 deepWindowAt = floorAt + (-V.xy * 2.2 + vec2(-uTilt.x * 2.4, -uTilt.y * 1.6) * uReflMoveAmt) * pxPerDp;
  vec3 silverAlbedo = silver > 0.005
      ? sampleStationaryWindowPlateLinear(deepWindowAt)
      : vec3(0.0);

  // --- 4. WORLD-FIXED ROOM LIGHTING (LOW-POWER DIFFUSE OVERHEAD + TWO OBLIQUE DIRECTIONAL LIGHTS) ---
  vec2 effDockTilt = uTilt * uSparkleAmt * uReflMoveAmt;
  float axD = effDockTilt.x * 0.54;
  float ayD = effDockTilt.y * 0.48;
  float cxD = cos(axD), sxD = sin(axD);
  float cyD = cos(ayD), syD = sin(ayD);
  vec3 lwD1 = normalize(vec3(uLightDir.x, uLightDir.y, 0.34));
  vec3 rD1 = vec3(lwD1.x * cxD + lwD1.z * sxD, lwD1.y, -lwD1.x * sxD + lwD1.z * cxD);
  vec3 Lside = normalize(vec3(rD1.x, rD1.y * cyD + rD1.z * syD, max(0.16, -rD1.y * syD + rD1.z * cyD)));

  vec3 lwD2 = normalize(vec3(-uLightDir.x * 0.86, -uLightDir.y * 0.78, 0.44));
  vec3 rD2 = vec3(lwD2.x * cxD + lwD2.z * sxD, lwD2.y, -lwD2.x * sxD + lwD2.z * cxD);
  vec3 Lrim = normalize(vec3(rD2.x, rD2.y * cyD + rD2.z * syD, max(0.18, -rD2.y * syD + rD2.z * cyD)));

  // Constant diffuse low-power illumination linked strictly to the display plane normal
  vec3 L_overhead = vec3(0.0, 0.0, 1.0);
  vec3 warmLobbyCol = vec3(1.04, 0.96, 0.84);
  vec3 Lbounce = normalize(vec3(0.12, 0.92, 0.37));
  vec3 creamPaperLin = vec3(0.925, 0.900, 0.836);
  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);
  float bottomFacing = clamp(dot(N, Lbounce), 0.0, 1.0);

  // Concave window-aperture rim shadow cast down onto the recessed substrate floor
  vec2 floorP = floorAt - uBounds * 0.5;
  vec2 shTrace = floorP + sideDir2 * (5.2 * pxPerDp);
  vec2 shRad = shTrace - vec2(clamp(shTrace.x, -spanX, spanX), 0.0);
  float shEdgeDp = (radius - length(shRad)) / pxPerDp;
  float bezelCastShadow = smoothstep(3.6, -1.0, shEdgeDp);

  // RECESSED WINDOW CAVITY SHADOW: cast *inside* the sliding window aperture along the upper-left
  // interior wall (NO outward drop shadow onto pigment — the pill is an opening, not a stuck-on badge!)
  vec2 innerWallTrace = reticleAt + sideDir2 * (3.2 * pxPerDp);
  float innerWallDist = pillSdf(innerWallTrace, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float windowInnerShadow = smoothstep(-2.4 * pxPerDp, 1.8 * pxPerDp, innerWallDist) * silver;
  float windowPerimeterAo = smoothstep(-5.8 * pxPerDp, -0.2 * pxPerDp, pillDist) * silver;

  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlRim = clamp(dot(N, Lrim), 0.0, 1.0);
  float ndotlOv = clamp(dot(N, L_overhead), 0.0, 1.0);
  float F_sideIn = fresnelDielectric(ndotlSide, 1.0, nG);

  float bevelDepthShade = 1.0 - inBevel * (0.48 * sideOpp + 0.24 * tBevel);
  float shadowCreaseDrop = 1.0 - 0.24 * smoothstep(shoulderD + 0.012, shoulderD - 0.025, d) * sideOpp;
  float chamberAo = 0.62 + 0.38 * smoothstep(0.0, 6.2, eDp);
  float wallHemisphere = (1.0 - 0.32 * smoothstep(0.12, 0.0, d) * (0.35 + 0.65 * sideOpp)) * bevelDepthShade * shadowCreaseDrop;

  float directVis = (1.0 - 0.54 * bezelCastShadow) * wallHemisphere;
  vec3 E_directFloor = ((vec3(1.92, 1.76, 1.54) * uLightColor) * (1.0 - F_sideIn) * (0.12 + 0.88 * ndotlSide)
      + vec3(0.76, 0.84, 0.96) * (0.10 + 0.90 * ndotlRim)) * directVis;
  // Low-power display-normal diffuse fill so oblique raking relief pops with rich dark-field contrast & zero milky haze
  vec3 E_ambientFloor = (vec3(0.22, 0.22, 0.21) * mix(vec3(1.0), uLightColor, 0.20)
      + warmLobbyCol * (0.045 * ndotlOv)
      + creamPaperLin * (0.06 * inBevel * tBevel * smoothstep(0.25, 0.92, n2.y))) * chamberAo * wallHemisphere;

  float windowDepthShade = (1.0 - 0.42 * windowInnerShadow) * (1.0 - 0.16 * windowPerimeterAo);
  vec3 E_reticle = ((vec3(1.62, 1.50, 1.34) * uLightColor) * (1.0 - F_sideIn) * (0.18 + 0.82 * ndotlSide)
      + vec3(0.62, 0.70, 0.82) * (0.14 + 0.86 * ndotlRim)
      + warmLobbyCol * (0.06 * ndotlOv)
      + creamPaperLin * (0.05 * inBevel * tBevel * smoothstep(0.25, 0.92, n2.y))
      + vec3(0.34, 0.34, 0.33) * mix(vec3(1.0), uLightColor, 0.22)) * wallHemisphere * windowDepthShade;

  // --- 5. FULL BEER-LAMBERT OPTICAL VOLUME ---
  vec3 T_viewIn = snellRefractDir(N, V, nG);
  vec3 T_sideIn = snellRefractDir(N, Lside, nG);
  float pathOut = rayG.z / radius;
  float pathIn = (slabH / max(0.28, -T_sideIn.z)) / radius;
  float bevelPathBoost = inBevel * (0.65 * tBevel + 0.95 * sideOpp * tBevel);
  float edgeLongPath = outerWall * (3.10 + 1.90 * sideOpp) * (1.0 - 0.40 * uMatteAmt);
  float totalPath = pathOut + pathIn + bevelPathBoost + edgeLongPath;
  vec3 sigmaGlass = uGlassSigma;
  vec3 beerGlass = exp(-sigmaGlass * totalPath);

  // --- 6. RECESSED UNDERLYING MATERIAL BRDF & ADAPTIVE CAMERA PILL ---
  vec3 V_in = -T_viewIn;
  vec3 L_inSide = -T_sideIn;
  vec3 H_in = normalize(L_inSide + V_in);

  float flopAmt = clamp(uPigmentMeta.x, 0.0, 1.0);
  float flakeAmt = clamp(uMicroB.z, 0.0, 1.0);
  float leatherAmt = clamp(uMicroA.w, 0.0, 1.0);
  float ribAmt = clamp(uMicroB.x, 0.0, 1.0);
  float knurlAmt = clamp(uMicroB.y, 0.0, 1.0);
  float bakeliteAmt = clamp(uPigmentMeta.y, 0.0, 1.0);
  float patinaAmt = clamp(uAgeing.x, 0.0, 1.0);

  vec3 nPaint = normalize(vec3(isoX * 0.020, isoY * 0.040, 1.0));
  float ndhPaint = clamp(dot(nPaint, H_in), 0.0, 1.0);
  float flopTravel = clamp(1.0 - ndhPaint, 0.0, 1.0);

  float maxPig = max(0.06, max(subG.r, max(subG.g, subG.b)));
  vec3 candyDye = pow(max(vec3(0.02), subG / maxPig), vec3(0.78));
  vec3 deepVelvet = pow(max(vec3(0.0001), subAlbedo), vec3(1.24)) * 0.86;
  vec3 paintBase = mix(subAlbedo, deepVelvet, smoothstep(0.05, 0.28, flopTravel) * 0.65 * flopAmt);
  float aFlop = 0.34;
  float aFlop2 = aFlop * aFlop;
  float flopDen = ndhPaint * ndhPaint * (aFlop2 - 1.0) + 1.0;
  float metallicContinuum = clamp(aFlop2 / max(0.001, PI * flopDen * flopDen), 0.0, 1.8);
  vec3 candyFlopSheen = pigment * flopAmt * candyDye * vec3(1.14, 0.86, 0.56) * metallicContinuum * 0.068 * directVis;

  vec3 floorReflectance = vec3(0.0);
  float tactileAmt = clamp(uFeatureMeta.x, 0.0, 1.0);
  float clothAmt = clamp(uFeatureMeta.y, 0.0, 1.0) * tactileAmt;
  float machinedSheenAmt = clamp(uFeatureMeta.z, 0.0, 1.0) * tactileAmt;
  float seleniumAmt = clamp(uFeatureMeta.w, 0.0, 1.0) * tactileAmt;

  if (pigment > 0.005) {
    vec2 subDp = floorAt / max(0.5, pxPerDp);
    float ringDist = abs(subDp.y - (uBounds.y / max(0.5, pxPerDp) - 6.0));
    float usmGoldBand = exp(-(ringDist * ringDist) / 0.24) * 0.52;
    vec3 rawTactileFloor = evalParametricDockSubstrate(
      subDp,
      paintBase,
      V_in,
      L_inSide,
      E_directFloor,
      E_ambientFloor,
      usmGoldBand,
      directVis * chamberAo,
      inBevel * pow(tBevel, 2.0) * (0.28 + 0.72 * sideLit)
    ) + candyFlopSheen;

    // Signature aesthetic feature 1: Rubberized woven-cloth focal-plane shutter curtain fabric
    if (clothAmt > 0.005) {
      vec2 wPos = OCT_ROT * (subDp * 1.48);
      float warp = sin(wPos.x * PI * 2.0);
      float weft = sin(wPos.y * PI * 2.0);
      float twillPhase = fract((floor(wPos.x) + floor(wPos.y)) * 0.25);
      float weaveBias = smoothstep(0.20, 0.80, twillPhase);
      float threadH = mix(warp * 0.5 + 0.5, weft * 0.5 + 0.5, weaveBias);
      float crossShadow = (0.62 + 0.38 * (warp * weft * 0.5 + 0.5));
      vec2 fSlope = OCT_ROT_T * vec2(cos(wPos.x * PI * 2.0) * (1.0 - weaveBias), cos(wPos.y * PI * 2.0) * weaveBias) * 0.42;
      vec3 nCloth = normalize(vec3(fSlope.x, fSlope.y, 1.0));
      float clothNdl = clamp(dot(nCloth, L_inSide), 0.0, 1.0);
      float clothSheen = charlieVelvetSheen(nCloth, V_in, L_inSide, 0.44);
      vec3 clothBase = max(paintBase * (0.86 + 0.24 * threadH), vec3(0.015, 0.015, 0.017));
      vec3 clothRad = clothBase * crossShadow * (E_directFloor * (0.30 + 0.90 * clothNdl) + E_ambientFloor)
          + vec3(0.11, 0.115, 0.125) * uLightColor * clothSheen * 0.42 * directVis * chamberAo;
      rawTactileFloor = mix(rawTactileFloor, clothRad, clothAmt);
    }

    // Signature aesthetic feature 2: High-precision machined satin metallic sheen (Leica M3, Nikon F, Contax Ti, EOS 50e)
    if (machinedSheenAmt > 0.005) {
      vec3 brTrace = gradNoiseD(vec2(subDp.x * 0.14, subDp.y * 2.35) + vec2(3.1, 6.2));
      vec3 nMach = normalize(vec3(isoX * 0.04, brTrace.z * 0.14 + isoY * 0.04, 1.0));
      float band = exp(-pow(sin(isoX * 1.38 - uTilt.x * 0.72 * uReflMoveAmt) + 0.12, 2.0) / 0.28);
      float machSpec = anisoBrushedGGX(nMach, V_in, L_inSide, 0.14, 0.46);
      vec3 frameTint = mix(vec3(0.16, 0.17, 0.185), clamp(toLinear(uFrameRgb) * 0.24, vec3(0.03), vec3(0.24)), 0.72);
      vec3 F_mach = evalConductorFresnel(clamp(dot(nMach, V_in), 0.001, 1.0), uOptN, uOptK, evalQuality);
      vec3 machRad = frameTint * (0.84 + 0.26 * band) * (0.94 + 0.12 * brTrace.x) * (E_directFloor + E_ambientFloor)
          + F_mach * uLightColor * machSpec * 0.16 * directVis * chamberAo;
      rawTactileFloor = mix(rawTactileFloor, machRad, machinedSheenAmt * 0.88);
    }

    // Signature aesthetic feature 3: Hexagonal honeycomb selenium photocell (Kodak Retina Reflex III, Trip 35)
    if (seleniumAmt > 0.005) {
      vec2 sDp = subDp * 0.42;
      vec2 hexR = vec2(1.0, 1.73205);
      vec2 hexH = hexR * 0.5;
      vec2 ha = mod(sDp, hexR) - hexH;
      vec2 hb = mod(sDp - hexH, hexR) - hexH;
      vec2 gv = dot(ha, ha) < dot(hb, hb) ? ha : hb;
      float hexDist = max(abs(gv.x), dot(abs(gv), vec2(0.5, 0.866025)));
      float cellBaffle = smoothstep(0.47, 0.35, hexDist);
      vec3 nCell = normalize(vec3(-gv.x * 1.55 * cellBaffle, -gv.y * 1.55 * cellBaffle, 1.0));
      float cellSpec = cookTorranceGGX(nCell, V_in, L_inSide, 0.16, 1.64);
      vec2 caustOff = gv + L_inSide.xy * 0.14;
      float microCaustic = exp(-dot(caustOff, caustOff) / 0.028) * cellBaffle;
      vec3 waferCol = mix(vec3(0.010, 0.012, 0.016), vec3(0.034, 0.056, 0.088), cellBaffle * (0.35 + 0.65 * clamp(dot(nCell, L_inSide), 0.0, 1.0)));
      vec3 selRad = waferCol * mix(0.24, 1.22, cellBaffle) * (E_directFloor + E_ambientFloor)
          + vec3(0.068, 0.102, 0.158) * uLightColor * microCaustic * 0.36 * directVis
          + vec3(0.115, 0.148, 0.205) * uLightColor * cellSpec * 0.34 * cellBaffle * directVis;
      rawTactileFloor = mix(rawTactileFloor, selRad, seleniumAmt);
    }

    // On Film (Rolls), Lab, and Gallery views (tactileAmt -> 0): clean cohesive glass tint without tactile textures
    vec3 cleanFloorRad = paintBase * (E_directFloor * 0.72 + E_ambientFloor * 1.08);
    floorReflectance = mix(cleanFloorRad, rawTactileFloor, tactileAmt);
  }

  // Recessed window aperture revealing the stationary underlying brushed alloy plate:
  // inverted bevel lighting catches light on the LOWER-RIGHT interior aperture wall (-sideDir2)
  // while the upper-left interior wall drops into recessed shadow (windowInnerShadow).
  vec3 frameLin = toLinear(uFrameRgb);
  float fMax = max(0.08, max(frameLin.r, max(frameLin.g, frameLin.b)));
  vec3 frameHue = mix(vec3(1.0), clamp(frameLin / fMax, vec3(0.78), vec3(1.08)), 0.34);
  vec3 adaptivePillAlbedo = silverAlbedo * frameHue;
  vec3 F_ag = evalConductorFresnel(clamp(dot(vec3(0.0, 0.0, 1.0), V_in), 0.001, 1.0), vec3(0.140, 0.122, 0.130), vec3(4.15, 3.63, 2.82), evalQuality) * frameHue;
  float pillAnisoX = mix(0.24, 0.14, chamferSharp);
  float pillAnisoY = mix(0.42, 0.58, chamferSharp);
  float brushSpec = anisoBrushedGGX(vec3(0.0, 0.0, 1.0), V_in, L_inSide, pillAnisoX, pillAnisoY);
  float ovPlateSpec = anisoBrushedGGX(vec3(0.0, 0.0, 1.0), V_in, L_overhead, pillAnisoX * 1.15, pillAnisoY * 1.15);
  vec3 agMultiScatter = F_ag * F_ag * 0.085 * clamp(dot(vec3(0.0, 0.0, 1.0), L_inSide), 0.0, 1.0);
  float innerWallMask = smoothstep(-2.4 * pxPerDp, -0.7 * pxPerDp, pillDist) * (1.0 - smoothstep(-0.7 * pxPerDp, 0.35 * pxPerDp, pillDist));
  vec2 pillEdgeVec = reticleAt - vec2(clamp(reticleAt.x, pillCx - (pillHalfW - pillR), pillCx + (pillHalfW - pillR)), radius);
  // Inverted inner wall normal points inward (-pillEdgeVec), so the lower-right interior wall catches key light
  float innerWallLit = clamp(dot(-normalize(pillEdgeVec + vec2(0.0001, 0.0001)), sideDir2), 0.0, 1.0);
  vec3 silverSurface = adaptivePillAlbedo * E_reticle
      + (F_ag * brushSpec * 0.10 + F_ag * warmLobbyCol * ovPlateSpec * 0.07 + agMultiScatter) * windowDepthShade
      + F_ag * mix(uLightColor, warmLobbyCol, 0.45) * innerWallMask * (0.04 + mix(0.15, 0.24, chamferSharp) * innerWallLit);

  vec3 baseReflectance = mix(floorReflectance, silverSurface, silver);

  // --- 7. CONTINUOUS TWO-DEPTH METALLIC FLAKE SUSPENSION ---
  vec3 flakeRadiance = vec3(0.0);
  float silkySheen = 0.0;
  float flakeDensity = 0.75;
  if (flakeAmt > 0.005 && pigment > 0.01) {
    vec3 texAvg = (
      sampleUnderlyingPigmentLinear(floorAt + vec2(1.2, 0.0) * pxPerDp) +
      sampleUnderlyingPigmentLinear(floorAt - vec2(1.2, 0.0) * pxPerDp) +
      sampleUnderlyingPigmentLinear(floorAt + vec2(0.0, 1.2) * pxPerDp) +
      sampleUnderlyingPigmentLinear(floorAt - vec2(0.0, 1.2) * pxPerDp)
    ) * 0.25;
    float grainBoost = smoothstep(0.003, 0.032, dot(subG - texAvg, vec3(0.2126, 0.7152, 0.0722)));
    flakeDensity = 0.62 + 0.38 * grainBoost;
    vec3 H_flake = normalize(H_in - vec3(nPaint.xy * 0.65, 0.0));
    float flakeLitCos = clamp(dot(nPaint, L_inSide), 0.0, 1.0);
    vec3 E_flakeIn = (vec3(1.30, 1.06, 0.78) * (1.0 - F_sideIn) * (0.18 + 0.82 * ndotlSide) * (0.42 + 0.58 * flakeLitCos)
        + vec3(0.16, 0.14, 0.11)) * directVis * chamberAo;
    vec2 flakeCellA = floor(floorAt / (0.50 * pxPerDp));
    float edgeAberr = inBevel * (0.30 + 0.70 * tBevel) * (0.55 + 0.45 * cornerWeight);
    float gA0 = evalFlakeGlint(flakeCellA, H_flake, 0.92, 0.088 + 0.055 * edgeAberr, 0.14);
    float gAN = evalFlakeGlint(flakeCellA + vec2(1.0, 0.0), H_flake, 0.92, 0.125 + 0.04 * edgeAberr, 0.14);
    float gAS = evalFlakeGlint(flakeCellA - vec2(1.0, 0.0), H_flake, 0.92, 0.125 + 0.04 * edgeAberr, 0.14);
    float gAE = evalFlakeGlint(flakeCellA + vec2(0.0, 1.0), H_flake, 0.92, 0.125 + 0.04 * edgeAberr, 0.14);
    float gAW = evalFlakeGlint(flakeCellA - vec2(0.0, 1.0), H_flake, 0.92, 0.125 + 0.04 * edgeAberr, 0.14);
    silkySheen = (gA0 * 0.32 + (gAN + gAS + gAE + gAW) * 0.17);
    float microSpark = pow(max(0.0001, gA0), 4.2) * (1.0 - 0.72 * frostWeight);
    vec3 sheenTint = mix(candyDye * 1.10, vec3(1.20, 0.82, 0.40), 0.42);
    vec2 deepParallax = T_viewIn.xy * (1.35 * pxPerDp);
    vec2 flakeCellB = floor((floorAt + deepParallax) / (0.78 * pxPerDp) + vec2(37.2, 19.7));
    float gB0 = evalFlakeGlint(flakeCellB, H_flake, 1.18, 0.105 + 0.04 * edgeAberr, 0.18);
    float gBN = evalFlakeGlint(flakeCellB + vec2(1.0, 0.0), H_flake, 1.18, 0.138, 0.18);
    float gBS = evalFlakeGlint(flakeCellB - vec2(1.0, 0.0), H_flake, 1.18, 0.138, 0.18);
    float deepSheen = gB0 * 0.50 + (gBN + gBS) * 0.25;
    vec3 deepTint = candyDye * candyDye * vec3(1.32, 0.94, 0.54);
    flakeRadiance = pigment * flakeAmt * uSparkleAmt * flakeDensity * E_flakeIn
        * (sheenTint * (silkySheen * 0.26 + microSpark * 0.28)
           + deepTint * (deepSheen * 0.28 * (1.0 - 0.45 * frostWeight)));
  }

  vec3 transmittedRadiance = (baseReflectance + flakeRadiance) * beerGlass * T_enter;

  // --- 8. SECONDARY REFRACTION & BEVEL CAUSTIC (FULL OPTICAL WINDOW PHYSICS) ---
  float texturedMatte = clamp(leatherAmt + ribAmt + bakeliteAmt + patinaAmt, 0.0, 1.0);
  float machinedDock = clamp(knurlAmt + uPigmentMeta.w * 0.6, 0.0, 1.0);
  float ghostGain = mix(1.0, 0.46, texturedMatte) * mix(1.0, 0.58, machinedDock);
  float causticGain = mix(1.0, 0.30, texturedMatte) * mix(1.0, 0.44, machinedDock);
  float F_internal = fresnelDielectric(clamp(N.z, 0.0, 1.0), nG, 1.0);
  vec3 beerGhost = exp(-sigmaGlass * (totalPath * 2.1));
  vec3 secondSurfaceGhost = vec3(0.0);
  if (inBevel > 0.01 && evalQuality > 0.75) {
    vec3 T_viewR = snellRefractDir(N, V, nR);
    vec3 T_viewB = snellRefractDir(N, V, nB);
    float tanTtR = length(T_viewR.xy) / max(0.30, -T_viewR.z);
    float tanTtG = length(T_viewIn.xy) / max(0.30, -T_viewIn.z);
    float tanTtB = length(T_viewB.xy) / max(0.30, -T_viewB.z);
    vec2 ghostOffR = -n2 * (2.2 * slabH * tanTtR) + latCaPx * 0.65;
    vec2 ghostOffG = -n2 * (2.2 * slabH * tanTtG);
    vec2 ghostOffB = -n2 * (2.2 * slabH * tanTtB) - latCaPx * 0.65;
    vec3 ghostSub = vec3(
      sampleUnderlyingPigmentLinear(floorR + ghostOffR).r,
      sampleUnderlyingPigmentLinear(floorAt + ghostOffG).g,
      sampleUnderlyingPigmentLinear(floorB + ghostOffB).b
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
  vec3 pipedCaustic = mix(dockGlowLin * 1.40, warmAmberCaustic, 0.56 * flakeAmt) * outerCausticRgb * pipedTirBase * causticGain * mix(0.86, 0.36, silver);
  vec3 tirSpark = inBevel * F_internal * (0.15 + 0.85 * sideLit) * silkySheen * flakeDensity * uSparkleAmt * pigment * flakeAmt * (1.0 - 0.50 * uMatteAmt)
      * mix(dockGlowLin, warmAmberCaustic, 0.48) * 0.68;

  vec3 internalRadiance = secondSurfaceGhost + pipedCaustic + tirSpark;

  // --- 9. FULL FRONT-SURFACE WINDOW REFLECTIONS (AT GLASS PLANE, INDEPENDENT OF DEEP SUBSTRATE) ---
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

  // Anti-glare optical center aperture: suppress veiling front-surface glare across the flat icon zone
  // while concentrating crisp specular optics, AR dichroic tint, and 3m overhead reception light onto the chamfer bevel!
  float centerClarityMask = mix(0.42, 1.0, inBevel);
  float subReflScale = mix(1.0, 0.72, clamp(texturedMatte + knurlAmt * 0.7, 0.0, 1.0) * (1.0 - inBevel)) * centerClarityMask;
  vec3 envRefl = envRad * F_enter * subReflScale * mix(1.0, mix(0.72, 0.68, inBevel), silver);
  float comaWing = ggxComa * inBevel * tBevel * abs(n2.x) * (1.0 - 0.55 * uMatteAmt);
  vec3 sideInPlaneSpec = (vec3(1.66, 1.56, 1.40) * uLightColor) * (ggxSide * (0.025 + 0.975 * inBevel * edgeTravel) + comaWing * 0.24)
      * mix(1.0, 0.62, silver);
  float arrisDist = abs(d - shoulderD);
  float arrisWidth = mix(0.00058, 0.00024, chamferSharp);
  float arrisSpecBand = exp(-(arrisDist * arrisDist) / max(0.00008, arrisWidth * (1.0 + 3.2 * uMatteAmt)));
  vec3 arrisCreaseGlint = (vec3(2.12, 2.02, 1.84) * uLightColor) * arrisSpecBand * pow(max(0.0001, sideLit), 1.35)
      * F_enter * (1.0 - 0.68 * uMatteAmt) * mix(1.0, 0.65, silver) * mix(0.58, 1.0, chamferSharp);
  vec3 paperBounceRefl = creamPaperLin * (ggxBounce * 0.04 + 0.10 * bottomFacing * inBevel * tBevel * tBevel * F_enter.g)
      * smoothstep(0.20, 0.90, n2.y) * mix(1.0, 0.52, silver);
  vec3 satinSheen = frostWeight * (vec3(0.25, 0.23, 0.20) * uLightColor) * (0.10 + 0.90 * sideLit * edgeTravel) * mix(0.82, 0.42, silver);

  // Distinctive camera optical lens AR coating dichroic reflection concentrated on the beveled rim & grazing edge (zero center haze)
  float coatIncidence = clamp(pow(1.0 - ndotv, 1.55) + inBevel * (0.42 + 0.58 * tBevel) * 0.55, 0.0, 1.0);
  vec3 lensCoatLin = toLinear(mix(uLensCoatPrimary, uLensCoatGrazing, coatIncidence));
  float coatEnvMask = clamp((0.06 + 0.94 * inBevel) * (0.28 + 0.72 * pow(max(0.0001, 1.0 - ndotv), 0.75)) + arrisSpecBand * 0.92, 0.0, 1.4);
  float coatSweep = exp(-pow(isoX * 0.85 + isoY * 0.55 - tiltReflX * 1.25, 2.0) / 0.65);
  vec3 lensCoatingRefl = lensCoatLin * uLensCoatAmt * mix(0.32, 1.0, tactileAmt)
      * ((envRad * 0.30 + vec3(0.18) * coatSweep) * F_enter * coatEnvMask
         + arrisSpecBand * pow(max(0.0001, sideLit), 1.15) * 0.72
         + ggxSide * (0.04 + 0.96 * inBevel) * 0.44)
      * mix(1.0, 0.42, silver);

  // Secondary opposite oblique directional light highlights the far chamfer bevel without hazing the flat center
  float ggxRimGlass = cookTorranceGGX(N, V, Lrim, max(0.06, surfRough), nG);
  vec3 rimBevelSpec = vec3(0.92, 0.98, 1.10) * ggxRimGlass * (0.02 + 0.78 * inBevel * (0.35 + 0.65 * sideOpp)) * mix(1.0, 0.62, silver);

  // Display-normal source is diffuse-only: zero flat-center specular veil over nav icons
  float ggxOverheadGlass = cookTorranceGGX(N, V, L_overhead, max(0.26, surfRough + 0.16), nG);
  vec3 overheadGlassRefl = warmLobbyCol * ggxOverheadGlass * (0.004 + 0.04 * inBevel) * mix(1.0, 0.64, silver);

  vec3 surfaceReflection = envRefl + sideInPlaneSpec * 1.18 + rimBevelSpec + arrisCreaseGlint + paperBounceRefl + satinSheen + lensCoatingRefl + overheadGlassRefl;

  // --- 10. EDGE DIFFRACTION & OUTER POLISHED ARRIS ---
  float coherence = exp(-surfRough * surfRough * 7.5);
  float diffEnv = smoothstep(3.2, 0.25, eDp) * (0.12 + 0.88 * sideLit) * coherence;
  float fR = max(0.0, exp(-eDp * 0.65) * cos(eDp * 1.38 - 0.55)) * diffEnv;
  float fG = max(0.0, exp(-eDp * 0.66) * cos(eDp * 1.46 - 0.55)) * diffEnv;
  float fB = max(0.0, exp(-eDp * 0.68) * cos(eDp * 1.56 - 0.55)) * diffEnv;
  vec3 diffractionRad = vec3(fR, fG, fB) * F_enter * mix(0.09, 0.04, silver);

  float outerArris = smoothstep(mix(0.75, 1.15, max(uMatteAmt, 1.0 - chamferSharp)), 0.04, eDp);
  float arrisDir = clamp((0.96 * pow(max(0.0001, sideLit), 1.25) + 0.06) * edgeTravel, 0.0, 1.35);
  float lowerArrisBounce = smoothstep(0.35, 0.96, n2.y) * 0.16;
  vec3 outerArrisRad = (vec3(1.62, 1.48, 1.24) * arrisDir + creamPaperLin * lowerArrisBounce)
      * outerArris * F_enter * mix(0.95, 0.58, uMatteAmt);

  vec3 totalLinear = max(vec3(0.0), transmittedRadiance + internalRadiance + surfaceReflection + diffractionRad + outerArrisRad);
  vec3 finalSrgb = clamp(toSrgb(opticalToneMap(totalLinear)), 0.0, 1.0);

  if (uFullBleed > 0.5 && outerAlpha < 0.999) {
    vec3 housingSrgb = evalApertureHousingSrgb(canvasXy, xy, len, radius, pxPerDp, spanX, n2);
    gl_FragColor = vec4(mix(housingSrgb, finalSrgb, outerAlpha), 1.0);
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
  cameraName,
  tactileSurface = true,
  materialComposition,
  chamferFinish,
  glassMaterial,
  topFaceReflection,
  tiltReflections,
  arCoatingEnabled,
  fullBleedBase,
  tactileTuning,
  hapticsEnabled = true,
  mechanicalSoundEnabled = false,
  onSelect,
}) => {
  const trayRef = useRef<HTMLElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeIndex = Math.max(
    0,
    items.findIndex((item) => item.id === activeTab),
  );

  const isLightweight = theme.id === 'field_draft';
  const targetComp =
    materialComposition ??
    resolveMaterialComposition(theme, {
      glassMaterial,
      chamferFinish,
      arCoatingEnabled,
      topFaceReflection,
    });
  const dockFeature: DockSignatureFeature = resolveDockSignatureFeature(theme, cameraName);
  const lensCoat = resolveLensCoatingSpec(theme, cameraName);

  const [webglReady, setWebglReady] = useState<boolean>(true);
  const [displayPos, setDisplayPos] = useState<number>(activeIndex);
  const targetPosRef = useRef<number>(activeIndex);
  const currentPosRef = useRef<number>(activeIndex);
  const velocityRef = useRef<number>(0);
  const draggingRef = useRef<boolean>(false);
  const lastCrossedTabRef = useRef<number>(activeIndex);

  const targetCompRef = useRef(targetComp);
  const tiltReflRef = useRef(tiltReflections);
  const fullBleedRef = useRef(fullBleedBase);
  const fidelityRef = useRef(resolveEvaluationFidelity(isLightweight));
  const tactileTargetRef = useRef(tactileSurface ? 1.0 : 0.0);
  const dockFeatureRef = useRef(dockFeature);
  const lensCoatRef = useRef(lensCoat);
  const tactileTuningRef = useRef(tactileTuning);
  const hapticsRef = useRef(hapticsEnabled);
  const soundRef = useRef(mechanicalSoundEnabled);
  targetCompRef.current = targetComp;
  tiltReflRef.current = tiltReflections;
  fullBleedRef.current = fullBleedBase;
  fidelityRef.current = resolveEvaluationFidelity(isLightweight);
  tactileTargetRef.current = tactileSurface ? 1.0 : 0.0;
  dockFeatureRef.current = dockFeature;
  lensCoatRef.current = lensCoat;
  tactileTuningRef.current = tactileTuning;
  hapticsRef.current = hapticsEnabled;
  soundRef.current = mechanicalSoundEnabled;

  useEffect(() => {
    if (!draggingRef.current) {
      targetPosRef.current = activeIndex;
    }
  }, [activeIndex]);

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
      frameRgb: gl.getUniformLocation(prog, 'uFrameRgb'),
      frameMeta: gl.getUniformLocation(prog, 'uFrameMeta'),
      reflMoveAmt: gl.getUniformLocation(prog, 'uReflMoveAmt'),
      matteAmt: gl.getUniformLocation(prog, 'uMatteAmt'),
      sparkleAmt: gl.getUniformLocation(prog, 'uSparkleAmt'),
      tilt: gl.getUniformLocation(prog, 'uTilt'),
      glassIor: gl.getUniformLocation(prog, 'uGlassIor'),
      glassSigma: gl.getUniformLocation(prog, 'uGlassSigma'),
      topReflAmt: gl.getUniformLocation(prog, 'uTopReflAmt'),
      arCoatAmt: gl.getUniformLocation(prog, 'uArCoatAmt'),
      lightColor: gl.getUniformLocation(prog, 'uLightColor'),
      lightDir: gl.getUniformLocation(prog, 'uLightDir'),
      envContrast: gl.getUniformLocation(prog, 'uEnvContrast'),
      fullBleed: gl.getUniformLocation(prog, 'uFullBleed'),
      optN: gl.getUniformLocation(prog, 'uOptN'),
      optK: gl.getUniformLocation(prog, 'uOptK'),
      finish: gl.getUniformLocation(prog, 'uFinish'),
      microA: gl.getUniformLocation(prog, 'uMicroA'),
      microB: gl.getUniformLocation(prog, 'uMicroB'),
      coating: gl.getUniformLocation(prog, 'uCoating'),
      geom: gl.getUniformLocation(prog, 'uGeom'),
      pigmentMeta: gl.getUniformLocation(prog, 'uPigmentMeta'),
      ageing: gl.getUniformLocation(prog, 'uAgeing'),
      featureMeta: gl.getUniformLocation(prog, 'uFeatureMeta'),
      lensCoatPrimary: gl.getUniformLocation(prog, 'uLensCoatPrimary'),
      lensCoatGrazing: gl.getUniformLocation(prog, 'uLensCoatGrazing'),
      lensCoatAmt: gl.getUniformLocation(prog, 'uLensCoatAmt'),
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
    let currentComp: CameraMaterialComposition | null = null;
    const curFeat = {
      tactile: tactileTargetRef.current,
      cloth: dockFeatureRef.current === 'cloth_fabric' ? 1.0 : 0.0,
      machined: dockFeatureRef.current === 'machined_sheen' ? 1.0 : 0.0,
      selenium: dockFeatureRef.current === 'selenium_cell' ? 1.0 : 0.0,
      pR: lensCoatRef.current.primaryRgb[0],
      pG: lensCoatRef.current.primaryRgb[1],
      pB: lensCoatRef.current.primaryRgb[2],
      gR: lensCoatRef.current.grazingRgb[0],
      gG: lensCoatRef.current.grazingRgb[1],
      gB: lensCoatRef.current.grazingRgb[2],
      coatAmt: lensCoatRef.current.strength,
    };

    const frame = (ts: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;

      syncLayout();

      const diff = targetPosRef.current - currentPosRef.current;
      if (draggingRef.current) {
        currentPosRef.current += diff * Math.min(1, dt * 28);
        velocityRef.current = 0;
      } else {
        // Couple dock pill glide directly to the active camera's spring stiffness & damping
        const activeTune = tactileTuningRef.current;
        const stiffness = activeTune ? activeTune.stiffness : 260;
        const dampingRatio = activeTune ? activeTune.dampingRatio : 0.88;
        const mass = activeTune ? Math.max(0.5, activeTune.mass) : 1.0;
        const damping = 2 * dampingRatio * Math.sqrt(Math.max(40, stiffness * mass));
        const accel = (diff * stiffness - velocityRef.current * damping) / mass;
        velocityRef.current += accel * dt;
        currentPosRef.current += velocityRef.current * dt;
        if (Math.abs(diff) < 0.0015 && Math.abs(velocityRef.current) < 0.005) {
          currentPosRef.current = targetPosRef.current;
          velocityRef.current = 0;
        }
      }

      const tilt = tiltSensorHub.read(ts, tiltReflRef.current);

      setDisplayPos((prev) =>
        Math.abs(prev - currentPosRef.current) > 0.004 ? currentPosRef.current : prev,
      );

      // Continuously morph all 7 physical material layers (~760ms physical transformation)
      currentComp = stepCompositionMorph(currentComp, targetCompRef.current, dt, 4.0);
      const comp = currentComp;
      const packed = packMaterialForGpu(comp.dock, fidelityRef.current);

      const [dr, dg, db] = comp.dockRgb;
      const glowR = Math.max(0.04, Math.min(0.36, dr * 0.42 + 0.16));
      const glowG = Math.max(0.04, Math.min(0.32, dg * 0.42 + 0.11));
      const glowB = Math.max(0.03, Math.min(0.30, db * 0.42 + 0.05));

      // Machined outer housing bezel around the recessed optical window:
      // Always uses the camera's deck metal on camera editions (since header is camera rubber/leatherette),
      // and uses header tone on manual presets.
      const useDeckFrame = comp.header.microstructure.seleniumGrid > 0.3 || theme.id.startsWith('auto_');
      const [rawFr, rawFg, rawFb] = useDeckFrame ? comp.deck.pigmentation.diffuseRgb : comp.headerRgb;
      const frameScale = useDeckFrame ? 0.94 : 0.92;
      const frameR = Math.max(0.08, Math.min(0.86, rawFr * frameScale));
      const frameG = Math.max(0.08, Math.min(0.86, rawFg * frameScale));
      const frameB = Math.max(0.08, Math.min(0.86, rawFb * frameScale));
      const frameMetalW = useDeckFrame
        ? comp.deck.ageing.metallicWeight
        : comp.header.ageing.metallicWeight;
      const frameRough = useDeckFrame
        ? comp.deck.finish.roughness
        : comp.header.finish.roughness;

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
      gl.uniform3f(uLoc.dockRgb, dr, dg, db);
      gl.uniform3f(uLoc.dockGlow, glowR, glowG, glowB);
      gl.uniform3f(uLoc.frameRgb, frameR, frameG, frameB);
      gl.uniform2f(uLoc.frameMeta, frameMetalW, frameRough);
      gl.uniform1f(uLoc.reflMoveAmt, tiltReflRef.current ? 1.0 : 0.0);
      gl.uniform1f(uLoc.matteAmt, comp.glass.chamferMatte);
      gl.uniform1f(uLoc.sparkleAmt, 1.0);
      gl.uniform2f(uLoc.tilt, tilt.x, tilt.y);
      gl.uniform3f(uLoc.glassIor, comp.glass.iorRgb[0], comp.glass.iorRgb[1], comp.glass.iorRgb[2]);
      gl.uniform3f(uLoc.glassSigma, comp.glass.sigmaRgb[0], comp.glass.sigmaRgb[1], comp.glass.sigmaRgb[2]);
      gl.uniform1f(uLoc.topReflAmt, comp.glass.topFaceReflection);
      gl.uniform1f(uLoc.arCoatAmt, comp.glass.arCoatingAmount);
      gl.uniform3f(uLoc.lightColor, comp.lighting.color[0], comp.lighting.color[1], comp.lighting.color[2]);
      gl.uniform3f(uLoc.lightDir, FIXED_UI_LIGHT_DIR[0], FIXED_UI_LIGHT_DIR[1], FIXED_UI_LIGHT_DIR[2]);
      gl.uniform1f(uLoc.envContrast, comp.lighting.envContrast);
      gl.uniform1f(uLoc.fullBleed, fullBleedRef.current ? 1.0 : 0.0);

      gl.uniform3f(uLoc.optN, packed.optN[0], packed.optN[1], packed.optN[2]);
      gl.uniform3f(uLoc.optK, packed.optK[0], packed.optK[1], packed.optK[2]);
      gl.uniform4f(uLoc.finish, packed.finish[0], packed.finish[1], packed.finish[2], packed.finish[3]);
      gl.uniform4f(uLoc.microA, packed.microA[0], packed.microA[1], packed.microA[2], packed.microA[3]);
      gl.uniform4f(uLoc.microB, packed.microB[0], packed.microB[1], packed.microB[2], packed.microB[3]);
      gl.uniform4f(uLoc.coating, packed.coating[0], packed.coating[1], packed.coating[2], packed.coating[3]);
      gl.uniform4f(uLoc.geom, packed.geom[0], packed.geom[1], packed.geom[2], packed.geom[3]);
      gl.uniform4f(uLoc.pigmentMeta, packed.pigmentMeta[0], packed.pigmentMeta[1], packed.pigmentMeta[2], packed.pigmentMeta[3]);
      const featAlpha = 1 - Math.exp(-dt * 6.5);
      const featKind = dockFeatureRef.current;
      const coatTarget = lensCoatRef.current;
      curFeat.tactile += (tactileTargetRef.current - curFeat.tactile) * featAlpha;
      curFeat.cloth += ((featKind === 'cloth_fabric' ? 1.0 : 0.0) - curFeat.cloth) * featAlpha;
      curFeat.machined += ((featKind === 'machined_sheen' ? 1.0 : 0.0) - curFeat.machined) * featAlpha;
      curFeat.selenium += ((featKind === 'selenium_cell' ? 1.0 : 0.0) - curFeat.selenium) * featAlpha;
      curFeat.pR += (coatTarget.primaryRgb[0] - curFeat.pR) * featAlpha;
      curFeat.pG += (coatTarget.primaryRgb[1] - curFeat.pG) * featAlpha;
      curFeat.pB += (coatTarget.primaryRgb[2] - curFeat.pB) * featAlpha;
      curFeat.gR += (coatTarget.grazingRgb[0] - curFeat.gR) * featAlpha;
      curFeat.gG += (coatTarget.grazingRgb[1] - curFeat.gG) * featAlpha;
      curFeat.gB += (coatTarget.grazingRgb[2] - curFeat.gB) * featAlpha;
      curFeat.coatAmt += (coatTarget.strength - curFeat.coatAmt) * featAlpha;

      gl.uniform4f(uLoc.ageing, packed.ageing[0], packed.ageing[1], packed.ageing[2], packed.ageing[3]);
      gl.uniform4f(uLoc.featureMeta, curFeat.tactile, curFeat.cloth, curFeat.machined, curFeat.selenium);
      gl.uniform3f(uLoc.lensCoatPrimary, curFeat.pR, curFeat.pG, curFeat.pB);
      gl.uniform3f(uLoc.lensCoatGrazing, curFeat.gR, curFeat.gG, curFeat.gB);
      gl.uniform1f(uLoc.lensCoatAmt, curFeat.coatAmt);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      raf = requestAnimationFrame(frame);
    };

    const releaseTilt = tiltSensorHub.acquire();
    raf = requestAnimationFrame(frame);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      releaseTilt();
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
    tiltSensorHub.nudge(nx * 0.55, ny * 0.45);
  };

  const fireDockDetent = () => {
    const tuning = tactileTuningRef.current;
    if (!tuning) return;
    triggerTactileFeedback(tuning, 'detent', {
      hapticsEnabled: hapticsRef.current,
      soundEnabled: soundRef.current,
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pos = posFromClientX(e.clientX);
    targetPosRef.current = pos;
    lastCrossedTabRef.current = Math.round(pos);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    updateTiltFromClient(e.clientX, e.clientY);
    if (draggingRef.current) {
      const pos = posFromClientX(e.clientX);
      targetPosRef.current = pos;
      const crossedIdx = Math.max(0, Math.min(items.length - 1, Math.round(pos)));
      if (crossedIdx !== lastCrossedTabRef.current) {
        lastCrossedTabRef.current = crossedIdx;
        fireDockDetent();
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const idx = Math.max(0, Math.min(items.length - 1, Math.round(posFromClientX(e.clientX))));
    const chosen = items[idx];
    targetPosRef.current = idx;
    if (idx !== activeIndex) {
      fireDockDetent();
    }
    if (chosen) onSelect(chosen.id);
  };

  const handlePointerLeave = () => {
    tiltSensorHub.resetTarget();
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
                  if (idx !== activeIndex) fireDockDetent();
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
