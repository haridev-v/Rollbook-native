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
import { FIXED_UI_LIGHT_DIR, tiltSensorHub } from '../lib/tiltSensorHub';
import type { CameraPlateShape } from './HardwareShutterButton';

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
  gripModel?: 'flat_deck' | 'leica_vintage' | 'sony_modern' | 'canon_modern' | 'nikon_modern';
  plateShape?: CameraPlateShape;
  shutterPressed?: boolean;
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
uniform vec4 uMicroB;      // polymerRibRelief, knurlAmp, flakeDensity, seleniumGrid
uniform vec4 uCoating;     // thicknessNm, ior, clearcoatWeight, inlayGold
uniform vec4 uGeom;        // bevelWidthDp, chamferSharpness, filletRadiusDp, engravingDepth
uniform vec3 uPigmentTint; // metallicTintRgb
uniform vec4 uAgeing;      // patina, oxidation, wearPolishing, evalQuality
uniform float uGripModel;  // -1=flat rectangular deck, 0=vintage flat-top camera, 1=sony, 2=canon/minolta, 3=nikon
uniform float uPlateShape; // -1=flat, 0=kodak_retina, 1=leica_stadium, 2=slr_chamfer, 3=compact_capsule, 4=medium_format_box, 10=canon_eos_50e, 11=canon_eos_pro, 12=nikon_modern_slr, 13=sony_modern_slab
uniform float uShutterPressed; // 0..1 physical shutter plunger depression inside unified billet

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
  return smoothstep(0.68, 0.18, cyclesPerPx);
}

// Aperiodic stochastic Voronoi micro-facets tolerate higher spatial frequencies without moire
float voronoiAtten(float freqPerDp, float pxPerDp) {
  float cyclesPerPx = freqPerDp / max(1.0, pxPerDp);
  return smoothstep(1.18, 0.24, cyclesPerPx);
}

// Sharp-tipped stochastic Voronoi cones: returns vec3(height_01, sharpSlopeX, sharpSlopeY)
// Constant crisp micro-facet slope right into the sharp apex & sharp V-valley (zero blunt domes)
vec3 evalSharpCones(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float d1 = 8.0;
  vec2 v1 = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 rnd = hash22(i + g) * 0.42 + vec2(0.5);
      vec2 r = g + rnd - f;
      float d = dot(r, r);
      if (d < d1) {
        d1 = d;
        v1 = r;
      }
    }
  }
  float dist = sqrt(d1);
  vec2 sharpSlope = v1 / max(dist, 0.045);
  float h = clamp(1.0 - dist * 1.18, 0.0, 1.0);
  return vec3(h, sharpSlope.x, sharpSlope.y);
}

vec3 toLinear(vec3 c) {
  return pow(max(vec3(0.0001), c), vec3(2.2));
}

vec3 toSrgb(vec3 c) {
  return pow(max(vec3(0.0001), c), vec3(1.0 / 2.2));
}

float sdRoundRect(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - max(vec2(0.0), halfSize - vec2(r));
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

vec3 sampleChromeEnv(vec3 R, float rough, float envContrast, vec3 lightColor, float inGripShell) {
  float blur = 0.014 + rough * rough * 0.62 + rough * 0.14;
  // Crisp upper-left architectural studio softbox
  float keyBox = smoothstep(-1.08 - blur, -0.34 + blur, R.x + 0.24 * R.y)
      * smoothstep(0.28 + blur, -0.44 - blur, R.y);
  // On the sculpted silky grey hand grip, keep right-edge rim strip tightly at grazing angle so the flank rolls smoothly dark;
  // on the carousel body & bevel edges retain the original bright broad studio rim reflection.
  float rimStart = mix(0.48, 0.72, inGripShell);
  float rimEnd = mix(0.86, 0.94, inGripShell);
  float rimStrip = smoothstep(rimStart - blur * 0.5, rimEnd + blur * 0.35, R.x - 0.10 * R.y)
      * smoothstep(0.38 + blur, -0.40 - blur, R.y) * mix(0.84, 0.66, inGripShell);
  // Ceiling downlight band (warm architectural on carousel silver, cleaner neutral-cool on anodized grey grip)
  float overheadBar = exp(-((R.y + 0.50) * (R.y + 0.50)) / (0.022 + rough * rough * 0.42 + rough * 0.08))
      * smoothstep(0.54, -0.46, R.x) * 0.48;
  // Studio dark horizon + sculpted right-turning flank shadow flag (applied strictly on the curved hand grip!)
  float horizonBand = exp(-((R.y - 0.12) * (R.y - 0.12)) / (0.016 + rough * rough * 0.36 + rough * 0.07));
  float flankShadowFlag = smoothstep(0.08 - blur * 0.4, 0.50 + blur * 0.3, R.x)
      * (1.0 - smoothstep(0.68, 0.90, R.x)) * inGripShell;
  float darkFlagMask = clamp(horizonBand + flankShadowFlag * 0.86, 0.0, 1.0);
  // Subtle lower workbench reflection bounce
  float tableBounce = smoothstep(0.42 - blur * 0.45, 0.90 + blur * 0.45, R.y) * 0.28;

  vec3 skyCol = vec3(1.06, 1.05, 1.04) * mix(vec3(1.0), lightColor, mix(0.42, 0.18, inGripShell));
  vec3 lobbyWarm = mix(vec3(1.05, 0.94, 0.80), vec3(0.86, 0.88, 0.91), inGripShell * 0.72);
  vec3 coolRim = vec3(0.94, 0.97, 1.03);
  vec3 midSilver = mix(vec3(0.75, 0.76, 0.79), vec3(0.42, 0.435, 0.455), inGripShell);
  vec3 darkFlag = mix(
    mix(vec3(0.11, 0.12, 0.14), vec3(0.32, 0.33, 0.35), smoothstep(0.10, 0.38, rough)),
    mix(vec3(0.045, 0.048, 0.054), vec3(0.16, 0.165, 0.178), smoothstep(0.10, 0.38, rough)),
    inGripShell
  );
  vec3 warmTable = mix(vec3(0.85, 0.81, 0.75), vec3(0.52, 0.54, 0.57), inGripShell * 0.78);

  float darkStrength = clamp(mix(mix(0.86, 0.94, inGripShell), 0.22, smoothstep(0.08, 0.42, rough)) * envContrast, 0.14, 0.94);
  vec3 env = mix(midSilver, darkFlag, darkFlagMask * darkStrength);
  float reflClarity = mix(1.12, 0.24, smoothstep(0.08, 0.40, rough));
  env += skyCol * keyBox * reflClarity * mix(0.92, 0.82, inGripShell) * envContrast;
  env += lobbyWarm * overheadBar * reflClarity * mix(0.84, 0.74, inGripShell) * envContrast;
  env += coolRim * rimStrip * reflClarity * mix(0.92, 0.78, inGripShell) * envContrast;
  env += warmTable * tableBounce * mix(1.0, 0.55, smoothstep(0.15, 0.40, rough));
  return env;
}

float sminPlate(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / max(0.0001, k);
  return min(a, b) - h * h * k * 0.25;
}

float sdCornerFillet(float a, float b, float r) {
  return length(max(vec2(a + r, b + r), vec2(0.0))) + min(max(a + r, b + r), 0.0) - r;
}

// Exact C1 CNC convex ridge break downward from flat datum zFlat:
// Zero offset for rawDrop <= 0, smooth machined ridge radius r over [0, r], then exact linear bevel plane.
float cncBevelDown(float zFlat, float rawDrop, float r) {
  float d = max(0.0, rawDrop);
  float cut = (d < r) ? (0.5 * d * d / max(0.001, r)) : (d - 0.5 * r);
  return zFlat - cut;
}

// Subtractive CNC pocket/counterbore milling operation into zBase (sdfDp < 0 inside pocket)
float cncMillPocket(float zBase, float sdfDp, float depthDp, float bevelDp) {
  float t = clamp((bevelDp - sdfDp) / max(0.15, bevelDp), 0.0, 1.0);
  return zBase - depthDp * (t * t * (3.0 - 2.0 * t));
}

// Lathe-turned or milled cylindrical/beveled insert rising from a bore floor (sdfDp < 0 inside part)
float cncTurnedPart(float zFloor, float zTop, float sdfDp, float chamferDp) {
  float t = clamp((-sdfDp) / max(0.12, chamferDp), 0.0, 1.0);
  return mix(zFloor, zTop, t * t * (3.0 - 2.0 * t));
}

// Exact sweeping organic right outer profile xRight(y) of the hand grip (in H-normalized coords):
// Above y = 0.66: smooth sweeping quarter-ellipse from the broader top grip crown (dxR = rx, y = 0) to the palm belly (dxR = 0, y = 0.66).
// Below y = 0.66: gentle C1-continuous inward palm tuck toward the bottom-right corner.
float evalGripRightEdgeX(float y, float W, float gModel) {
  float yc = clamp(y, 0.0, 1.0);
  float rx = (gModel < 1.5) ? 0.355 : ((gModel < 2.5) ? 0.375 : 0.365);
  float ry = 0.66;
  if (yc <= ry) {
    float t = (ry - yc) / ry;
    float dxR = rx * (1.0 - sqrt(max(0.0, 1.0 - t * t)));
    return W - dxR;
  }
  float uP = (yc - ry) / (1.0 - ry);
  return W - 0.028 * uP * uP;
}

// Signed distance to the continuous C-shaped CNC grip wrap (broader top-right grip head + chin boss + sculpted right cheek).
// STRICTLY < 0 inside the C-shaped grip wrap, > 0 on the unbroken flat main camera deck (including all of the left side!).
// Returns 0 along the exact precision parting seam beneath the dial, sweeping around the concave inner C-fillet and down the right cheek.
float evalGripShellSdf(float dxR, float v, float gModel) {
  float vSeam = (gModel < 1.5) ? 0.432 : ((gModel < 2.5) ? 0.442 : 0.436);
  float botT = clamp((v - 0.72) / 0.28, 0.0, 1.0);
  float dxSeam = 0.168 + 0.056 * botT * botT;
  // Broader top-right grip head region (dxR <= 0.625 AND v <= vSeam) with clean rounded bottom-left corner meeting valley
  float dHead = sdCornerFillet(dxR - 0.625, v - vSeam, 0.054);
  // Subtle protruding cylindrical lower chin boss beneath the Canon command dial
  if (gModel >= 1.5 && gModel < 2.5) {
    float chinR = length(vec2((dxR - 0.355) / 0.112, (v - 0.406) / 0.060));
    float dChin = (chinR - 1.0) * 0.060;
    dHead = sminPlate(dHead, dChin, 0.026);
  }
  // Full-height sculpted right cheek region (dxR <= dxSeam)
  float dCheek = dxR - dxSeam;
  // Generous sweeping concave inner C-fillet matching the sculpted camera grip silhouette
  return sminPlate(dHead, dCheek, 0.138);
}

// C1-smoothstep S(t) = t^2*(3-2t) and analytical derivative dS/dx over [x0, x1]
vec2 sstepD(float x, float x0, float x1) {
  float span = max(0.001, x1 - x0);
  float t = clamp((x - x0) / span, 0.0, 1.0);
  float s = t * t * (3.0 - 2.0 * t);
  float ds = (t > 0.0 && t < 1.0) ? (6.0 * t * (1.0 - t) / span) : 0.0;
  return vec2(s, ds);
}

// Per-camera top-plate planform silhouettes (viewed from directly above):
// -1=flat rectangular deck, 0=Kodak Retina Stuttgart taper, 1=Leica M stadium pill-ends,
// 2=Classic Japanese manual SLR chamfer + pentaprism brow, 3=Pocket compact crowned capsule,
// 4=Medium-format square architectural block, 10=Canon EOS 50E hero top plate,
// 11=Canon EOS Pro / Dynax organic shoulder, 12=Nikon modern Giugiaro chamfer + trapezoidal prism,
// 13=Sony / Leica SL architectural mirrorless slab.
float sdCardPlate(vec2 p, vec2 halfSize, float cornerR, float gripModel, float plateShape) {
  if (gripModel < -0.5 || plateShape < -0.5) {
    return sdRoundRect(p, halfSize, cornerR);
  }
  float H = max(1.0, halfSize.y * 2.0);
  float W = (halfSize.x * 2.0) / H;
  float x = (p.x + halfSize.x) / H;
  float y = (p.y + halfSize.y) / H;
  float dxR = W - x;
  float rEnd = min(cornerR / H, 0.115);

  // --- NON-GRIPPED / VINTAGE TOP-PLATE SILHOUETTES ---
  if (gripModel < 0.5) {
    // 1. Leica M / Zorki / FED / Bessa pill-end stadium rangefinder
    if (plateShape > 0.5 && plateShape < 1.5) {
      float rStad = min(0.285 * H, 0.22 * halfSize.x * 2.0);
      return sdRoundRect(p, halfSize, rStad);
    }

    // 2. Classic Angular Japanese Manual SLR (Nikon F/FM2/FE/F3/Zf, Minolta XD-7/X-700/SRT, Pentax K1000/MX, Canon AE-1/F-1, Olympus OM, Fujifilm X-T)
    if (plateShape >= 1.5 && plateShape < 2.5) {
      float dTopRail = -y;
      float dBotRail = y - 1.0;
      float dLeftWall = -x;
      float dRightWall = x - W;
      // Signature crisp 45-degree front-left & front-right SLR shoulder chamfers
      float dChTL = (0.118 - x - y) * 0.70710678;
      float dChTR = (0.118 - dxR - y) * 0.70710678;
      float dTL = max(sdCornerFillet(dLeftWall, dChTL, 0.034), sdCornerFillet(dChTL, dTopRail, 0.034));
      float dTR = max(sdCornerFillet(dRightWall, dChTR, 0.034), sdCornerFillet(dChTR, dTopRail, 0.034));
      float dBL = sdCornerFillet(dLeftWall, dBotRail, 0.064);
      float dBR = sdCornerFillet(dRightWall, dBotRail, 0.064);
      return max(max(dTL, dBL), max(dTR, dBR)) * H;
    }

    // 3. Pocketable Crowned Capsule (Contax T2/T3/G, Olympus XA/mju/Trip/Pen, Rollei 35, Fujifilm X100/X-Pro, Leica Q, Pentax 17)
    if (plateShape >= 2.5 && plateShape < 3.5) {
      float u = clamp(2.0 * (x / max(0.1, W)) - 1.0, -1.0, 1.0);
      float bow = 0.032;
      float yOff = bow * u * u;
      float dyDx = 4.0 * bow * u / max(0.1, W);
      float invL = 1.0 / sqrt(1.0 + dyDx * dyDx);
      float dTopRail = (yOff - y) * invL;
      float dBotRail = (y - (1.0 - yOff)) * invL;
      float dLeftWall = -x;
      float dRightWall = x - W;
      float rCap = min(0.185, 0.16 * W);
      float dTL = sdCornerFillet(dLeftWall, dTopRail, rCap);
      float dBL = sdCornerFillet(dLeftWall, dBotRail, rCap);
      float dTR = sdCornerFillet(dRightWall, dTopRail, rCap);
      float dBR = sdCornerFillet(dRightWall, dBotRail, rCap);
      return max(max(dTL, dBL), max(dTR, dBR)) * H;
    }

    // 4. Medium-Format Architectural Square Block (Hasselblad 500C/M, Rolleiflex, Mamiya RB/RZ/645/7, Bronica, Pentax 67/645)
    if (plateShape >= 3.5 && plateShape < 4.5) {
      float dTopRail = -y;
      float dBotRail = y - 1.0;

      // Subtle machined chrome side-flange insets along left & right mid-flanks
      vec2 sFlIn = sstepD(y, 0.24, 0.31);
      vec2 sFlOut = sstepD(y, 0.69, 0.76);
      float xInset = 0.022 * (sFlIn.x - sFlOut.x);
      float dxDy = 0.022 * (sFlIn.y - sFlOut.y);
      float invSide = 1.0 / sqrt(1.0 + dxDy * dxDy);
      float dLeftWall = (xInset - x) * invSide;
      float dRightWall = (x - (W - xInset)) * invSide;

      float rBox = 0.048;
      float dTL = sdCornerFillet(dLeftWall, dTopRail, rBox);
      float dBL = sdCornerFillet(dLeftWall, dBotRail, rBox);
      float dTR = sdCornerFillet(dRightWall, dTopRail, rBox);
      float dBR = sdCornerFillet(dRightWall, dBotRail, rBox);
      return max(max(dTL, dBL), max(dTR, dBR)) * H;
    }

    // 0. Kodak Retina Reflex / Mercury II CX Stuttgart symmetrical double-end taper
    float taperLen = min(0.28 * W, 0.56);
    float taperDrop = 0.080;
    float uL = clamp((taperLen - x) / taperLen, 0.0, 1.0);
    float fL = uL * uL * (1.35 - 0.35 * uL);
    float dfL = (uL > 0.0 && uL < 1.0) ? ((-2.7 * uL + 1.05 * uL * uL) / taperLen) : 0.0;
    float uR = clamp((taperLen - dxR) / taperLen, 0.0, 1.0);
    float fR = uR * uR * (1.35 - 0.35 * uR);
    float dfR = (uR > 0.0 && uR < 1.0) ? ((2.7 * uR - 1.05 * uR * uR) / taperLen) : 0.0;
    float yOff = taperDrop * (fL + fR);
    float dyDx = taperDrop * (dfL + dfR);
    float invLen = 1.0 / sqrt(1.0 + dyDx * dyDx);
    float dTopRail = (yOff - y) * invLen;
    float dBotRail = (y - (1.0 - yOff)) * invLen;
    float dLeftWall = -x;
    float dRightWall = x - W;
    float dTL = sdCornerFillet(dLeftWall, dTopRail, rEnd);
    float dBL = sdCornerFillet(dLeftWall, dBotRail, rEnd);
    float dTR = sdCornerFillet(dRightWall, dTopRail, rEnd);
    float dBR = sdCornerFillet(dRightWall, dBotRail, rEnd);
    return max(max(dTL, dBL), max(dTR, dBR)) * H;
  }

  // --- MODERN GRIPPED TOP-PLATE SILHOUETTES (Full-height proud left top deck + authentic ~60% top-plate step into hand grip) ---
  float mShape = plateShape;
  if (mShape < 9.5) {
    mShape = (gripModel < 1.5) ? 13.0 : ((gripModel < 2.5) ? 11.0 : 12.0);
  }

  float topLeftTaper = 0.068;
  float rTL = rEnd;
  float rBL = rEnd;
  float useNikonChamfer = 0.0;

  // Authentic to-scale SLR top-plate silhouette with a clean flat lower edge (preserving corner fillets):
  // Top: steep right prism drop to horizontal LCD shelf + mirrored truncated left prism step for nameplate.
  float vValley = 0.275;
  float dxStepTop = max(0.80, min(0.42 * W, 0.96));
  float dxStepBot = max(0.71, dxStepTop - 0.100);
  float vLeftStep = 0.0;
  float xLeftTop = min(0.24 * W, 0.52);
  float rKnee = 0.052;
  float rValley = 0.038;
  float rLeftValley = 0.030;
  float rCutout = 0.042;

  if (mShape < 10.5) {
    // 10. CANON EOS 50E / ELAN II:
    // Left Mode-Dial step at same 74-deg prism angle truncated early at y=0.092 for nameplate +
    // right prism wall at ~55% dropping at 74-deg to y=0.300 horizontal LCD shelf meeting the protruding Canon grip + flat bottom edge
    topLeftTaper = 0.0;
    rTL = 0.092;
    rBL = 0.096;
    vValley = 0.300;
    dxStepTop = max(0.84, min(0.45 * W, 1.02));
    dxStepBot = max(0.75, dxStepTop - 0.085);
    vLeftStep = 0.092;
    xLeftTop = min(0.24 * W, 0.52);
    rKnee = 0.042;
    rValley = 0.034;
    rLeftValley = 0.028;
    rCutout = 0.036;
  } else if (mShape < 11.5) {
    // 11. CANON EOS PRO (1V/3/5/5D/R) & MINOLTA DYNAX: mirrored same-angle left prism step + flat bottom edge
    topLeftTaper = 0.0;
    rTL = 0.122;
    rBL = 0.112;
    vValley = 0.275;
    dxStepTop = max(0.80, min(0.42 * W, 0.96));
    dxStepBot = max(0.71, dxStepTop - 0.100);
    vLeftStep = 0.082;
    xLeftTop = min(0.25 * W, 0.54);
    rKnee = 0.052;
    rValley = 0.038;
    rLeftValley = 0.032;
    rCutout = 0.042;
  } else if (mShape < 12.5) {
    // 12. NIKON MODERN SLR (F4/F5/F6/F100/D/Z) & PENTAX K-1: Giugiaro 45-deg front-left chamfer + flat bottom edge
    topLeftTaper = 0.0;
    rTL = 0.064;
    rBL = 0.072;
    useNikonChamfer = 1.0;
    vValley = 0.255;
    dxStepTop = max(0.76, min(0.39 * W, 0.90));
    dxStepBot = max(0.69, dxStepTop - 0.070);
    vLeftStep = 0.078;
    xLeftTop = min(0.24 * W, 0.52);
    rKnee = 0.032;
    rValley = 0.030;
    rLeftValley = 0.026;
    rCutout = 0.032;
  } else {
    // 13. SONY ALPHA / LEICA SL / HASSELBLAD X / OM-D / LUMIX: architectural flat slab + flat bottom edge
    topLeftTaper = 0.0;
    rTL = 0.068;
    rBL = 0.068;
    vValley = 0.220;
    dxStepTop = max(0.70, min(0.34 * W, 0.78));
    dxStepBot = max(0.65, dxStepTop - 0.048);
    vLeftStep = 0.0;
    xLeftTop = min(0.26 * W, 0.54);
    rKnee = 0.026;
    rValley = 0.026;
    rCutout = 0.028;
  }

  float taperLen = min(0.27 * W, 0.54);
  float uL = clamp((taperLen - x) / taperLen, 0.0, 1.0);
  float fL = uL * uL * (1.35 - 0.35 * uL);
  float dfL = (uL > 0.0 && uL < 1.0) ? ((-2.7 * uL + 1.05 * uL * uL) / taperLen) : 0.0;

  float yOffTop = topLeftTaper * fL;
  float dyTop = topLeftTaper * dfL;
  float dTopRail = (yOffTop - y) / sqrt(1.0 + dyTop * dyTop);

  // Clean flat lower edge maintaining bottom-left and bottom-right corner fillet radii
  float dBotRail = y - 1.0;
  float dLeftWall = -x;

  // Shared prism flank slope mSlope for both right-of-prism and mirrored truncated left-of-prism steps
  float mSlope = vValley / max(0.045, dxStepTop - dxStepBot);
  float invSlope = 1.0 / sqrt(1.0 + mSlope * mSlope);

  float dLeftTopEdge = dTopRail;
  if (vLeftStep > 0.001) {
    float dRampL = (mSlope * (xLeftTop - x) - y) * invSlope;
    float dKneeL = sdCornerFillet(dTopRail, dRampL, rKnee);
    dLeftTopEdge = sminPlate(dKneeL, vLeftStep - y, rLeftValley);
  }

  // Broad sweeping right outer curve: quarter-ellipse above y = 0.66 + C1 lower palm tuck below y = 0.66
  float rx = (gripModel < 1.5) ? 0.355 : ((gripModel < 2.5) ? 0.375 : 0.365);
  float ry = 0.66;
  float cx = W - rx;
  vec2 q = vec2(max(x - cx, 0.0), max(ry - y, 0.0));
  float dQuad;
  if (q.x <= 0.0 && q.y <= 0.0) {
    dQuad = max(-y, x - W);
  } else {
    float k0 = length(vec2(q.x / rx, q.y / ry));
    float k1 = length(vec2(q.x / (rx * rx), q.y / (ry * ry)));
    dQuad = k0 * (k0 - 1.0) / max(0.0001, k1);
  }

  float dLowPalm = x - W;
  if (y > ry) {
    float uP = clamp((y - ry) / (1.0 - ry), 0.0, 1.0);
    float tuck = 0.028 * uP * uP;
    float dtuck = 2.0 * 0.028 * uP / (1.0 - ry);
    dLowPalm = (x - (W - tuck)) / sqrt(1.0 + dtuck * dtuck);
  }
  float dRightEnv = max(dQuad, dLowPalm);

  float dTL = sdCornerFillet(dLeftWall, dLeftTopEdge, rTL);
  if (useNikonChamfer > 0.5) {
    float dChTL = (0.115 + vLeftStep - x - y) * 0.70710678;
    dTL = max(sdCornerFillet(dLeftWall, dChTL, 0.034), sdCornerFillet(dChTL, dLeftTopEdge, 0.034));
  }
  float dBL = sdCornerFillet(dLeftWall, dBotRail, rBL);
  float dBR = sdCornerFillet(dRightEnv, dBotRail, 0.088);
  float dOuter = max(max(dTL, dBL), max(dRightEnv, dBR));

  // Steep prism right wall descending at the exact same slope mSlope to the horizontal LCD shelf before meeting the protruding grip
  float dRampR = (mSlope * (x - (W - dxStepTop)) - y) * invSlope;
  float dTopKnee = sdCornerFillet(dTopRail, dRampR, rKnee);
  float dTopStep = sminPlate(dTopKnee, vValley - y, rValley);

  // Protruding front grip head (dxHeadLeft = 0.625) with steep slightly rightward-leaning left wall + rounded upper-left shoulder
  float lean = 0.036 * clamp((0.36 - y) / 0.36, 0.0, 1.0);
  float xLeftHead = W - (0.625 - lean);
  float dHeadLeftWall = (xLeftHead - x) / 1.005;
  float rHeadTL = (gripModel < 1.5) ? 0.138 : ((gripModel < 2.5) ? 0.172 : 0.156);
  float dHeadTL = sdCornerFillet(dHeadLeftWall, -y, rHeadTL);

  // Factor dOuter outside smin so bottom rail, full sweeping right curve, and uncut grip crown stay 100% exact
  float dUpperShape = sminPlate(dTopStep, dHeadTL, rCutout);
  return max(dOuter, dUpperShape) * H;
}

// Clean ergonomic concave shutter dimple seated inside the sweeping, slightly tilted & curved 3D grip surface.
// Smoothly feathered outer lip blends organically into the tilted crown & arched top-left brow.
float evalShutterDimple(vec2 sp, float rx, float ry, float depthDp) {
  float ca = 0.985, sa = 0.174;
  vec2 dp = vec2(sp.x * ca + sp.y * sa, -sp.x * sa + sp.y * ca);
  float r = length(vec2(dp.x / rx, dp.y / ry));
  float t = clamp(1.0 - r, 0.0, 1.0);
  float dish = t * t * (3.0 - 2.0 * t);
  return dish * (0.42 + 0.58 * dish) * depthDp;
}

// First-principles 3D CNC-machined solid billet heightfield z(x, y) in physical dp
float evalGripBilletHeight(vec2 xy, vec2 bounds, float pxScale, float gripModel, float pressed) {
  float Z_DECK = 32.0;
  if (gripModel < 0.5) return Z_DECK;
  float H = max(1.0, bounds.y);
  float H_dp = H / max(0.5, pxScale);
  float W = bounds.x / H;
  float x = xy.x / H;
  float v = xy.y / H;
  float dxR = W - x;

  // Exact C-shaped grip wrap SDF (< 0 inside C-shaped grip wrap, > 0 on unbroken flat main deck)
  float sdfShell = evalGripShellSdf(dxR, v, gripModel);

  // Subtle horizontal lower body-plate hairline crease across the flat main deck (terminating cleanly at the vertical cheek seam)
  if (sdfShell >= 0.012) {
    float hLineDp = abs(v - 0.778) * H_dp;
    float hCut = clamp(1.0 - hLineDp / 0.68, 0.0, 1.0);
    return Z_DECK - hCut * hCut * 0.30;
  }

  // Distance inward from the exact sweeping right outer palm edge (in H-normalized coords)
  float xRight = evalGripRightEdgeX(v, W, gripModel);
  float dFromRight = max(0.0, xRight - x);

  // 1. Flush-at-Seam, Lower-at-Front Ergonomic 3D Hand Grip Housing:
  // Meets the silver top plate strictly flush at Z_DECK along the entire C-shaped parting seam (never sitting on top of the deck),
  // while the front grip deck & shutter apron slope progressively lower below Z_DECK toward the front nose.
  float inShellDp = max(0.0, -sdfShell * H_dp);
  float headBlend = smoothstep(0.50, 0.28, v);
  float seamT = clamp(inShellDp / 5.2, 0.0, 1.0);
  float seamSmooth = seamT * seamT * (3.0 - 2.0 * seamT);

  float zShell = Z_DECK;

  // Front part of the hand grip steps & pitches progressively LOWER than the top plate (v = 0.44 flush -> v = 0.0 lower front apron)
  float fwdProgress = clamp((0.44 - v) / 0.44, 0.0, 1.0);
  float fwdRelease = mix(seamSmooth, 1.0, smoothstep(0.32, 0.20, v));
  float fwdDeckDrop = (fwdProgress * fwdProgress * 6.4 + smoothstep(0.28, 0.0, v) * 3.4) * fwdRelease;
  zShell -= fwdDeckDrop;

  // Subtle ergonomic brow contour above the command dial (remains cleanly below Z_DECK)
  float browRidge = exp(-((v - 0.242) * (v - 0.242)) / 0.0028) * smoothstep(0.58, 0.42, dxR) * smoothstep(0.14, 0.28, dxR) * seamSmooth;
  zShell += browRidge * 0.85;

  // Rounded front-left shoulder of the protruding grip head (active forward of the top-plate cutout)
  float leftWallDxR = 0.625 - 0.036 * clamp((0.36 - v) / 0.36, 0.0, 1.0);
  float leftEdgeDist = max(0.0, leftWallDxR - dxR);
  float leftShoulderT = clamp(leftEdgeDist / 0.110, 0.0, 1.0);
  float leftDrop = (1.0 - sqrt(max(0.04, 1.0 - (1.0 - leftShoulderT) * (1.0 - leftShoulderT)))) * 5.2 * smoothstep(0.38, 0.22, v);
  zShell -= leftDrop;

  // Smooth ergonomic cylindrical roll-off down the curved right outer palm flank (flush at inner cheek seam, curving down toward right rim)
  float outerRollSpan = mix(0.135, 0.255, headBlend);
  float outerU = clamp((outerRollSpan - dFromRight) / outerRollSpan, 0.0, 1.0);
  float outerEdgeRelease = mix(seamSmooth, 1.0, smoothstep(0.055, 0.0, dFromRight));
  float outerRollDrop = (1.0 - sqrt(max(0.04, 1.0 - 0.90 * outerU * outerU))) * mix(6.2, 9.4, headBlend) * outerEdgeRelease;
  zShell -= outerRollDrop;

  // Smooth arched top-nose curve following the sweeping front rim
  float noseDrop = max(0.0, 0.135 - v) * H_dp * 0.20 * headBlend;
  zShell = cncBevelDown(zShell, noseDrop, 4.8);

  // Apply flush heightfield strictly inside sdfShell < 0, with a crisp micro-machined flush parting hairline along sdfShell == 0
  float z = (sdfShell < 0.0) ? zShell : Z_DECK;
  float seamDistDp = abs(sdfShell) * H_dp;
  float seamCut = clamp(1.0 - seamDistDp / 0.68, 0.0, 1.0);
  z -= seamCut * seamCut * 1.10;

  // 2. Precision CNC Recessed Vertical Strap Lug / Eyelet Pocket on the Lower-Right Grip Cheek
  if (v > 0.50 && dxR < 0.21) {
    float lugCx = evalGripRightEdgeX(0.695, W, gripModel) - 0.088;
    vec2 lugP = vec2(x - lugCx, v - 0.695);
    float sdfLug = sdRoundRect(lugP, vec2(0.038, 0.114), 0.031);
    float zLugWell = cncMillPocket(z, sdfLug * H_dp, 5.2, 1.85);
    // Vertical stainless strap retention bar on outer right side of pocket
    vec2 barP = vec2(lugP.x - 0.015, lugP.y);
    float sdfBar = sdRoundRect(barP, vec2(0.011, 0.092), 0.009);
    float barU = clamp(barP.x / 0.011, -0.96, 0.96);
    float barCyl = sqrt(max(0.06, 1.0 - barU * barU));
    float zBar = cncTurnedPart(zLugWell, z - 1.05 + 1.55 * barCyl, sdfBar * H_dp, 0.45);
    // Counterbored circular retainer screw boss on inner left floor of pocket
    vec2 scrP = vec2(lugP.x + 0.017, lugP.y);
    float scrR = length(scrP);
    float zScr = cncTurnedPart(zLugWell, z - 2.35 + 0.55 * sqrt(max(0.0, 1.0 - min(1.0, (scrR / 0.015) * (scrR / 0.015)))), (scrR - 0.015) * H_dp, 0.35);
    zScr = cncMillPocket(zScr, (scrR - 0.0065) * H_dp, 1.5, 0.28);
    z = max(zLugWell, max(zBar, zScr));
  }

  // 3. Brand-Specific Subtractive CNC Controls Seated Inside the Sweeping Tilted Grip Head
  if (v < 0.48 && dxR < 0.66) {
    if (gripModel < 1.5) {
      // --- MODEL 1: SONY ALPHA ---
      vec2 fdP = vec2(0.365 - dxR, v - 0.056);
      float sdfFd = sdRoundRect(fdP, vec2(0.076, 0.014), 0.006);
      float zFdSlot = cncMillPocket(z, sdfFd * H_dp, 3.8, 0.65);
      float uFd = clamp(fdP.x / 0.076, -0.97, 0.97);
      float fdZ = sqrt(max(0.05, 1.0 - uFd * uFd));
      float fdTooth = smoothstep(-0.35, 0.35, sin(asin(uFd) * 26.0));
      float zFdWheel = z - 3.8 + (3.65 * fdZ + 0.78 * fdTooth * fdZ);
      z = max(zFdSlot, cncTurnedPart(zFdSlot, zFdWheel, (sdfFd + 0.003) * H_dp, 0.40));

      vec2 sp = vec2(0.392 - dxR, v - 0.160);
      float sr = length(sp);
      float collarR = 0.108;
      vec2 pTab = vec2(sp.x, sp.y + 0.100);
      float sdfTab = sdRoundRect(pTab, vec2(0.025, 0.018), 0.008);
      float sdfCollar = min(sr - collarR, sdfTab);

      z -= evalShutterDimple(sp, 0.150, 0.128, 3.05);
      float zDish = z;
      float zBore = cncMillPocket(zDish, (sdfCollar - 0.006) * H_dp, 5.6, 0.65);

      float onTab = (1.0 - smoothstep(-0.003, 0.004, sdfTab)) * smoothstep(collarR - 0.012, collarR + 0.004, sr);
      float tabKnurl = 0.32 * smoothstep(-0.4, 0.4, sin(pTab.x * 260.0)) * onTab;
      float sdfCollarRing = max(sdfCollar, 0.084 - sr);
      float zCollar = cncTurnedPart(zBore, zDish + 2.2 + tabKnurl, sdfCollarRing * H_dp, 0.65);

      float prN = min(1.0, sr / 0.071);
      float pDome = sqrt(max(0.0, 1.0 - prN * prN)) * 0.78;
      float zPlungerTop = zDish + 2.50 + pDome - 1.85 * pressed;
      float zPlunger = cncTurnedPart(zBore, zPlungerTop, (sr - 0.071) * H_dp, 0.68);
      z = max(zBore, max(zCollar, zPlunger));

      vec2 c2P = vec2(0.458 - dxR, v - 0.348);
      float c2R = length(c2P);
      float zC2Well = cncMillPocket(z, (c2R - 0.034) * H_dp, 3.2, 0.72);
      float zC2Cap = cncTurnedPart(zC2Well, z - 0.35 + 0.42 * (1.0 - min(1.0, c2R / 0.025)), (c2R - 0.025) * H_dp, 0.55);
      z = max(zC2Well, zC2Cap);

      vec2 c1P = vec2(0.278 - dxR, v - 0.348);
      float c1R = length(c1P);
      float zC1Well = cncMillPocket(z, (c1R - 0.034) * H_dp, 3.2, 0.72);
      float zC1Cap = cncTurnedPart(zC1Well, z - 0.35 + 0.42 * (1.0 - min(1.0, c1R / 0.025)), (c1R - 0.025) * H_dp, 0.55);
      z = max(zC1Well, zC1Cap);

    } else if (gripModel < 2.5) {
      // --- MODEL 2: CANON EOS (Enlarged Shutter Plunger in Concave Dimple + 21-Tooth Command Dial Bay) ---
      vec2 sp = vec2(0.398 - dxR, v - 0.144);
      float sr = length(sp);
      z -= evalShutterDimple(sp, 0.156, 0.132, 3.85);
      float zDish = z;

      float zBore = cncMillPocket(zDish, (sr - 0.100) * H_dp, 7.0, 0.72);
      float prN = min(1.0, sr / 0.083);
      float pCrown = sqrt(max(0.0, 1.0 - prN * prN)) * 0.88;
      float pRimLip = smoothstep(0.76, 0.94, prN) * 0.24;
      float zPlungerTop = zDish + 2.60 + pCrown + pRimLip - 1.90 * pressed;
      float zPlunger = cncTurnedPart(zBore, zPlungerTop, (sr - 0.083) * H_dp, 0.90);
      z = max(zBore, zPlunger);

      // 2. Raised Sculpted Upper Shroud Brow & Prominent Lower Cylindrical Chin Boss framing the Main Command Dial
      vec2 dLoc = vec2(0.355 - dxR, v - 0.324);
      vec2 browP = vec2(dLoc.x / 0.092, (dLoc.y + 0.052) / 0.028);
      float browMask = max(0.0, 1.0 - dot(browP, browP));
      z += browMask * browMask * 2.35;

      vec2 chinP = vec2(dLoc.x / 0.110, (dLoc.y - 0.064) / 0.050);
      float chinMask = max(0.0, 1.0 - dot(chinP, chinP));
      z += sqrt(chinMask) * 1.15 * smoothstep(0.466, 0.408, v) * seamSmooth;

      // 3. Deep Black Recessed Wheel Bay + 21-Tooth 3D Cylindrical Knurled Metal Drum
      vec2 slotHalf = vec2(0.146, 0.042);
      vec2 wheelHalf = vec2(0.134, 0.030);
      float sdfSlot = sdRoundRect(dLoc, slotHalf, 0.011);
      float sdfWheel = sdRoundRect(dLoc, wheelHalf, 0.008);

      float zSlot = cncMillPocket(z, sdfSlot * H_dp, 8.2, 1.15);
      float uCyl = clamp(dLoc.x / wheelHalf.x, -0.985, 0.985);
      float cylZ = sqrt(max(0.02, 1.0 - uCyl * uCyl));
      float theta = asin(uCyl);
      float ribTooth = smoothstep(-0.34, 0.34, sin(theta * 42.0));
      float yNorm = clamp(dLoc.y / wheelHalf.y, -1.0, 1.0);
      float yCrown = sqrt(max(0.32, 1.0 - yNorm * yNorm * 0.58));
      float zWheelTop = z - 8.2 + (7.85 * cylZ * yCrown + 1.75 * ribTooth * cylZ);
      float zWheel = cncTurnedPart(zSlot, zWheelTop, sdfWheel * H_dp, 0.52);
      z = max(zSlot, zWheel);

    } else {
      // --- MODEL 3: NIKON Z / D / F-MODERN ---
      vec2 fdP = vec2(0.370 - dxR, v - 0.056);
      float sdfFd = sdRoundRect(fdP, vec2(0.075, 0.013), 0.005);
      float zFdSlot = cncMillPocket(z, sdfFd * H_dp, 3.8, 0.65);
      float uFd = clamp(fdP.x / 0.075, -0.97, 0.97);
      float fdZ = sqrt(max(0.05, 1.0 - uFd * uFd));
      float fdTooth = smoothstep(-0.35, 0.35, sin(asin(uFd) * 26.0));
      float zFdWheel = z - 3.8 + (3.65 * fdZ + 0.78 * fdTooth * fdZ);
      z = max(zFdSlot, cncTurnedPart(zFdSlot, zFdWheel, (sdfFd + 0.003) * H_dp, 0.40));

      vec2 sp = vec2(0.394 - dxR, v - 0.158);
      float sr = length(sp);
      float collarR = 0.109;
      float ca = cos(2.30), sa = sin(2.30);
      vec2 pr = vec2(sp.x * ca - sp.y * sa, sp.x * sa + sp.y * ca);
      vec2 pLever = vec2(pr.x - 0.099, pr.y);
      float sdfLever = sdRoundRect(pLever, vec2(0.025, 0.026), 0.010);
      float sdfAssy = min(sr - collarR, sdfLever);

      z -= evalShutterDimple(sp, 0.150, 0.128, 3.05);
      float zDish = z;
      float zBore = cncMillPocket(zDish, (sdfAssy - 0.006) * H_dp, 5.6, 0.65);

      float onLever = (1.0 - smoothstep(-0.003, 0.004, sdfLever)) * smoothstep(collarR - 0.014, collarR + 0.004, sr);
      float troughU = clamp(abs(pLever.y) / 0.022, 0.0, 1.0);
      float troughCut = (1.0 - troughU * troughU) * 0.95 * onLever;
      float sdfCollarRing = max(sdfAssy, 0.084 - sr);
      float zCollar = cncTurnedPart(zBore, zDish + 2.25 - troughCut, sdfCollarRing * H_dp, 0.65);

      float prN = min(1.0, sr / 0.071);
      float pDome = sqrt(max(0.0, 1.0 - prN * prN)) * 0.75;
      float zPlungerTop = zDish + 2.50 + pDome - 1.85 * pressed;
      float zPlunger = cncTurnedPart(zBore, zPlungerTop, (sr - 0.071) * H_dp, 0.68);
      z = max(zBore, max(zCollar, zPlunger));

      vec2 recP = vec2(0.475 - dxR, v - 0.344);
      float recR = length(recP);
      float zRecWell = cncMillPocket(z, (recR - 0.033) * H_dp, 3.2, 0.68);
      float zRecCap = cncTurnedPart(zRecWell, z - 0.35 + 0.38 * (1.0 - min(1.0, recR / 0.024)), (recR - 0.024) * H_dp, 0.52);
      z = max(zRecWell, zRecCap);

      vec2 isoP = vec2(0.362 - dxR, v - 0.358);
      float isoR = length(isoP);
      float zIsoWell = cncMillPocket(z, (isoR - 0.032) * H_dp, 3.2, 0.68);
      float zIsoCap = cncTurnedPart(zIsoWell, z - 0.35 + 0.38 * (1.0 - min(1.0, isoR / 0.023)), (isoR - 0.023) * H_dp, 0.52);
      z = max(zIsoWell, zIsoCap);

      vec2 cmpP = vec2(0.248 - dxR, v - 0.336);
      float cmpR = length(cmpP);
      float zCmpWell = cncMillPocket(z, (cmpR - 0.031) * H_dp, 3.2, 0.68);
      float zCmpCap = cncTurnedPart(zCmpWell, z - 0.35 + 0.38 * (1.0 - min(1.0, cmpR / 0.022)), (cmpR - 0.022) * H_dp, 0.52);
      z = max(zCmpWell, zCmpCap);
    }
  }

  return max(0.0, z);
}

// Authentic material-finish tagger: lathe-turned sunburst plunger, burnished milled teeth/caps,
// deep bore & parting-seam inter-reflection cavities, Nikon enamel jewel.
void evalGripSurfaceTags(
  vec2 xy,
  vec2 bounds,
  float pxScale,
  float gripModel,
  out float ctrlPlunger,
  out vec2 ctrlRadDir,
  out float ctrlRedDot,
  out float ctrlBurnish,
  out float ctrlDeepBore,
  out float inGripShell
) {
  ctrlPlunger = 0.0;
  ctrlRadDir = vec2(1.0, 0.0);
  ctrlRedDot = 0.0;
  ctrlBurnish = 0.0;
  ctrlDeepBore = 0.0;
  inGripShell = 0.0;

  if (gripModel < 0.5) return;
  float H = max(1.0, bounds.y);
  float H_dp = H / max(0.5, pxScale);
  float W = bounds.x / H;
  float x = xy.x / H;
  float v = xy.y / H;
  float dxR = W - x;

  float sdfShell = evalGripShellSdf(dxR, v, gripModel);
  inGripShell = smoothstep(0.006, -0.008, sdfShell);

  // Precision micro-machined parting hairline strictly along sdfShell == 0 (integrated, never a heavy dark outline)
  float seamGap = 1.0 - smoothstep(0.28, 0.82, abs(sdfShell) * H_dp);
  ctrlDeepBore = max(ctrlDeepBore, seamGap * 0.56);

  // Strap lug recess dark inner shadow cavity + burnished stainless bar
  if (v > 0.50 && dxR < 0.21) {
    float lugCx = evalGripRightEdgeX(0.695, W, gripModel) - 0.088;
    vec2 lugP = vec2(x - lugCx, v - 0.695);
    float sdfLug = sdRoundRect(lugP, vec2(0.038, 0.114), 0.031);
    float inLug = 1.0 - smoothstep(-0.003, 0.004, sdfLug);
    vec2 barP = vec2(lugP.x - 0.015, lugP.y);
    float sdfBar = sdRoundRect(barP, vec2(0.011, 0.092), 0.009);
    float inBar = 1.0 - smoothstep(-0.003, 0.004, sdfBar);
    float scrR = length(vec2(lugP.x + 0.017, lugP.y));
    float inHex = 1.0 - smoothstep(0.005, 0.008, scrR);
    ctrlDeepBore = max(ctrlDeepBore, inLug * (1.0 - inBar) * 0.58 + inHex * 0.85);
    ctrlBurnish = max(ctrlBurnish, inBar * 0.85);
  }

  if (dxR > 0.66 || v > 0.48) return;

  if (gripModel < 1.5) {
    vec2 sp = vec2(0.392 - dxR, v - 0.160);
    float sr = length(sp);
    ctrlRadDir = sp / max(0.0005, sr);
    ctrlPlunger = 1.0 - smoothstep(0.068, 0.073, sr);
    float inMoat = smoothstep(0.070, 0.074, sr) * (1.0 - smoothstep(0.082, 0.087, sr));
    float inCollar = smoothstep(0.082, 0.087, sr) * (1.0 - smoothstep(0.105, 0.111, sr));
    float c2R = length(vec2(0.458 - dxR, v - 0.348));
    float c1R = length(vec2(0.278 - dxR, v - 0.348));
    float inBtnGap = (smoothstep(0.023, 0.026, c2R) * (1.0 - smoothstep(0.032, 0.036, c2R)))
                   + (smoothstep(0.023, 0.026, c1R) * (1.0 - smoothstep(0.032, 0.036, c1R)));
    float inBtnCap = (1.0 - smoothstep(0.022, 0.026, c2R)) + (1.0 - smoothstep(0.022, 0.026, c1R));
    ctrlDeepBore = clamp(max(ctrlDeepBore, inMoat * 0.92 + inBtnGap * 0.80), 0.0, 1.0);
    ctrlBurnish = clamp(max(ctrlBurnish, ctrlPlunger + inCollar * 0.78 + inBtnCap * 0.78), 0.0, 1.0);
  } else if (gripModel < 2.5) {
    // Enlarged circular turned shutter plunger + deep black circular clearance ring
    vec2 sp = vec2(0.398 - dxR, v - 0.144);
    float sr = length(sp);
    ctrlRadDir = sp / max(0.0005, sr);
    ctrlPlunger = 1.0 - smoothstep(0.080, 0.085, sr);
    float inMoat = smoothstep(0.082, 0.086, sr) * (1.0 - smoothstep(0.097, 0.103, sr));

    // Deep black command dial bay + high-contrast 21-tooth flute grooves & gleaming tooth ridges
    vec2 dLoc = vec2(0.355 - dxR, v - 0.324);
    float sdfSlot = sdRoundRect(dLoc, vec2(0.146, 0.042), 0.011);
    float sdfWheel = sdRoundRect(dLoc, vec2(0.134, 0.030), 0.008);
    float inSlot = 1.0 - smoothstep(-0.003, 0.004, sdfSlot);
    float inWheel = 1.0 - smoothstep(-0.003, 0.004, sdfWheel);
    float uCyl = clamp(dLoc.x / 0.134, -0.985, 0.985);
    float cylEdgeDark = smoothstep(0.65, 0.98, abs(uCyl));
    float ribTooth = smoothstep(-0.34, 0.34, sin(asin(uCyl) * 42.0));
    float inFluteValley = inWheel * (1.0 - ribTooth) * 0.68 + inWheel * cylEdgeDark * 0.45;
    float inSlotVoid = inSlot * (1.0 - inWheel) * 0.98;
    ctrlDeepBore = clamp(max(ctrlDeepBore, inMoat * 0.96 + inSlotVoid + inFluteValley), 0.0, 1.0);
    ctrlBurnish = clamp(max(ctrlBurnish, ctrlPlunger + inWheel * ribTooth * 0.92), 0.0, 1.0);
  } else {
    vec2 sp = vec2(0.394 - dxR, v - 0.158);
    float sr = length(sp);
    ctrlRadDir = sp / max(0.0005, sr);
    ctrlPlunger = 1.0 - smoothstep(0.068, 0.073, sr);
    float inMoat = smoothstep(0.070, 0.074, sr) * (1.0 - smoothstep(0.082, 0.087, sr));
    float inCollar = smoothstep(0.082, 0.087, sr) * (1.0 - smoothstep(0.106, 0.112, sr));
    float recR = length(vec2(0.475 - dxR, v - 0.344));
    float isoR = length(vec2(0.362 - dxR, v - 0.358));
    float cmpR = length(vec2(0.248 - dxR, v - 0.336));
    float inBtnGap = (smoothstep(0.022, 0.025, recR) * (1.0 - smoothstep(0.031, 0.035, recR)))
                   + (smoothstep(0.021, 0.024, isoR) * (1.0 - smoothstep(0.030, 0.034, isoR)))
                   + (smoothstep(0.020, 0.023, cmpR) * (1.0 - smoothstep(0.029, 0.033, cmpR)));
    float inBtnCap = (1.0 - smoothstep(0.021, 0.025, recR))
                   + (1.0 - smoothstep(0.020, 0.024, isoR))
                   + (1.0 - smoothstep(0.019, 0.023, cmpR));
    ctrlRedDot = (1.0 - smoothstep(0.009, 0.013, recR)) * (1.0 - smoothstep(0.021, 0.025, recR));
    ctrlDeepBore = clamp(max(ctrlDeepBore, inMoat * 0.92 + inBtnGap * 0.80), 0.0, 1.0);
    ctrlBurnish = clamp(max(ctrlBurnish, ctrlPlunger + inCollar * 0.78 + inBtnCap * 0.78), 0.0, 1.0);
  }
}

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);
  float pxScale = max(0.5, uPxPerDp);
  vec2 dpXy = xy / pxScale;
  vec2 halfSize = uBounds * 0.5;
  vec2 p = xy - halfSize;

  // --- 1. CONTINUOUS PARAMETRIC GEOMETRY LAYER ---
  float bevelDp = max(1.8, uGeom.x);
  float chamferSharp = clamp(uGeom.y, 0.0, 1.0);
  float cornerR = clamp(uGeom.z * pxScale, 2.0, min(halfSize.x, halfSize.y));

  float sdf = sdCardPlate(p, halfSize, cornerR, uGripModel, uPlateShape);
  float outerAlpha = 1.0 - smoothstep(-0.75, 0.35, sdf);
  if (outerAlpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float gradEps = max(0.5, 0.45 * pxScale);
  vec2 sdfGrad = vec2(
    sdCardPlate(p + vec2(gradEps, 0.0), halfSize, cornerR, uGripModel, uPlateShape) - sdCardPlate(p - vec2(gradEps, 0.0), halfSize, cornerR, uGripModel, uPlateShape),
    sdCardPlate(p + vec2(0.0, gradEps), halfSize, cornerR, uGripModel, uPlateShape) - sdCardPlate(p - vec2(0.0, gradEps), halfSize, cornerR, uGripModel, uPlateShape)
  );
  vec2 n2 = sdfGrad / max(0.0005, length(sdfGrad));

  float eDp = max(0.0, -sdf) / pxScale;
  float u = xy.x / max(1.0, uBounds.x);
  float v = xy.y / max(1.0, uBounds.y);

  // --- 2. WORLD-FIXED ROOM LIGHTING TRANSFORMED STRICTLY BY DEVICE TILT ---
  vec2 effTilt = uTilt * uReflMoveAmt;
  float axT = effTilt.x * 0.56;
  float ayT = effTilt.y * 0.50;
  float cxT = cos(axT), sxT = sin(axT);
  float cyT = cos(ayT), syT = sin(ayT);

  vec3 lw1 = normalize(vec3(uLightDir.x, uLightDir.y, 0.38));
  vec3 r1a = vec3(lw1.x * cxT + lw1.z * sxT, lw1.y, -lw1.x * sxT + lw1.z * cxT);
  vec3 Lside = normalize(vec3(r1a.x, r1a.y * cyT + r1a.z * syT, max(0.18, -r1a.y * syT + r1a.z * cyT)));

  vec3 lw1Rake = normalize(vec3(uLightDir.x * 1.05, uLightDir.y * 1.04, 0.26));
  vec3 r1r = vec3(lw1Rake.x * cxT + lw1Rake.z * sxT, lw1Rake.y, -lw1Rake.x * sxT + lw1Rake.z * cxT);
  vec3 Lrake = normalize(vec3(r1r.x, r1r.y * cyT + r1r.z * syT, max(0.14, -r1r.y * syT + r1r.z * cyT)));

  vec3 lw2 = normalize(vec3(-uLightDir.x * 0.88, -uLightDir.y * 0.80, 0.44));
  vec3 r2a = vec3(lw2.x * cxT + lw2.z * sxT, lw2.y, -lw2.x * sxT + lw2.z * cxT);
  vec3 Lrim = normalize(vec3(r2a.x, r2a.y * cyT + r2a.z * syT, max(0.18, -r2a.y * syT + r2a.z * cyT)));

  vec3 L_overhead = vec3(0.0, 0.0, 1.0);
  vec3 Lbounce = normalize(vec3(0.14, 0.90, 0.40));
  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);

  // --- 3. FIRST-PRINCIPLES CNC BILLET HEIGHTFIELD PHYSICS (FULL C-WRAP, NORMAL, SHADOW, AO, ARRIS) ---
  vec2 gripGrad = vec2(0.0);
  float heightShadow = 1.0;
  float heightAO = 1.0;
  float convexEdge = 0.0;
  float ctrlPlunger = 0.0;
  vec2 ctrlRadDir = vec2(1.0, 0.0);
  float ctrlRedDot = 0.0;
  float ctrlBurnish = 0.0;
  float ctrlDeepBore = 0.0;
  float inGripShell = 0.0;

  if (uGripModel > 0.5) {
    float z0 = evalGripBilletHeight(xy, uBounds, pxScale, uGripModel, uShutterPressed);

    // A. Physical surface normal gradient (dz/dx, dz/dy) in dimensionless physical units
    float epsPx = max(0.65, 0.52 * pxScale);
    float epsDp = epsPx / pxScale;
    float zL = evalGripBilletHeight(xy - vec2(epsPx, 0.0), uBounds, pxScale, uGripModel, uShutterPressed);
    float zR = evalGripBilletHeight(xy + vec2(epsPx, 0.0), uBounds, pxScale, uGripModel, uShutterPressed);
    float zU = evalGripBilletHeight(xy - vec2(0.0, epsPx), uBounds, pxScale, uGripModel, uShutterPressed);
    float zD = evalGripBilletHeight(xy + vec2(0.0, epsPx), uBounds, pxScale, uGripModel, uShutterPressed);
    vec2 rawGrad = vec2(zR - zL, zD - zU) / (2.0 * epsDp);
    float gLen = length(rawGrad);
    gripGrad = gLen > 3.2 ? rawGrad * (3.2 / gLen) : rawGrad;

    // B. True 6-step ray-marched heightfield cast shadow along primary oblique light Lside
    float dxR_h = (uBounds.x - xy.x) / max(1.0, uBounds.y);
    if (dxR_h < 0.72) {
      float raySlope = max(0.30, Lside.z * 0.94);
      float occ = 0.0;
      for (int i = 0; i < 6; i++) {
        float distDp = (i == 0) ? 0.7 : (i == 1) ? 1.6 : (i == 2) ? 2.9 : (i == 3) ? 4.6 : (i == 4) ? 6.8 : 9.8;
        vec2 sp = xy + sideDir2 * (distDp * pxScale);
        float zs = evalGripBilletHeight(sp, uBounds, pxScale, uGripModel, uShutterPressed);
        float rayZ = z0 + distDp * raySlope;
        float penumbra = clamp((zs - rayZ) / (0.55 + distDp * 0.14), 0.0, 1.0);
        occ = max(occ, penumbra);
      }
      heightShadow = 1.0 - occ * 0.78;

      // C. Physical local cavity visibility (AO) & Laplacian convex-edge machined arris gleam
      float rAoPx = 2.4 * pxScale;
      float zAL = evalGripBilletHeight(xy - vec2(rAoPx, 0.0), uBounds, pxScale, uGripModel, uShutterPressed);
      float zAR = evalGripBilletHeight(xy + vec2(rAoPx, 0.0), uBounds, pxScale, uGripModel, uShutterPressed);
      float zAU = evalGripBilletHeight(xy - vec2(0.0, rAoPx), uBounds, pxScale, uGripModel, uShutterPressed);
      float zAD = evalGripBilletHeight(xy + vec2(0.0, rAoPx), uBounds, pxScale, uGripModel, uShutterPressed);
      float cavSum = max(0.0, zAL - z0) + max(0.0, zAR - z0) + max(0.0, zAU - z0) + max(0.0, zAD - z0);
      heightAO = 1.0 - clamp(cavSum * 0.072, 0.0, 0.62);
      float lap = 4.0 * z0 - (zAL + zAR + zAU + zAD);
      convexEdge = clamp(lap * 0.16, 0.0, 1.0);
    }

    evalGripSurfaceTags(xy, uBounds, pxScale, uGripModel, ctrlPlunger, ctrlRadDir, ctrlRedDot, ctrlBurnish, ctrlDeepBore, inGripShell);
  }

  // Outer perimeter chamfer bevel + original razor-tight machined perimeter step groove (strictly excluded from silky grey hand grip!)
  float edgeFeather = mix(0.72, 0.28, chamferSharp);
  float inBevel = smoothstep(bevelDp + edgeFeather, bevelDp - edgeFeather * 0.85, eDp);
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float secondaryFacet = smoothstep(0.54, 0.88, tBevel) * mix(0.45, 1.0, chamferSharp);
  float sharpSlope = mix(0.46, 0.86, pow(max(0.0001, tBevel), 1.08)) + secondaryFacet * 0.30;
  float organicSlope = sin(tBevel * 1.48) * 0.68 + secondaryFacet * 0.16;
  float chamferSlope = inBevel * mix(organicSlope, sharpSlope, chamferSharp);

  // Restore exact original tight machined double-bevel groove on carousel body (never on silky hand grip)
  float stepCenter = bevelDp + 0.72;
  float stepDelta = eDp - stepCenter;
  float stepGroove = exp(-(stepDelta * stepDelta) / 0.092) * (1.0 - inGripShell);
  float stepSlope = -stepDelta * stepGroove * 1.35;

  // --- 4. ORIGINAL CAROUSEL MICROSTRUCTURE + SELECTIVE SILKY ANODIZED FINISH STRICTLY ON HAND GRIP ---
  float satinMask = 1.0 - inBevel * mix(0.62, 0.84, chamferSharp);
  float patinaAmt = clamp(uAgeing.x, 0.0, 1.0);
  float oxidationAmt = clamp(uAgeing.y, 0.0, 1.0);
  float wearAmt = clamp(uAgeing.z, 0.0, 1.0);
  float evalQuality = uAgeing.w;

  float agedLock = 1.0 - smoothstep(0.04, 0.18, max(patinaAmt, oxidationAmt * 0.7));
  float sheetOffset = uContinuousParallax * agedLock * (uCardOffsetPx - uScrollPx * 0.56);
  vec2 matXy = dpXy + vec2(sheetOffset * satinMask, 0.0);

  float grainAmp = uMicroA.x;
  float grainFreq = max(0.45, uMicroA.y);
  float brushAmp = uMicroA.z;
  float radialPolish = clamp(uFinish.w, 0.0, 1.0);

  float effGrainFreq = clamp(grainFreq, 0.65, 2.20);
  float fPeak = effGrainFreq * 1.18;
  float fTrough = effGrainFreq * 1.56;
  float aaPeak = voronoiAtten(fPeak, pxScale);
  float aaTrough = voronoiAtten(fTrough, pxScale);
  vec3 cPeak = evalSharpCones(matXy * fPeak + vec2(3.1, 7.7));
  vec3 cTrough = evalSharpCones(OCT_ROT * (matXy * fTrough) + vec2(19.4, 11.3));

  vec2 sharpGrad = cPeak.yz * (mix(0.84, 0.42, inGripShell) * aaPeak) - (OCT_ROT_T * cTrough.yz) * (mix(0.72, 0.36, inGripShell) * aaTrough);
  vec2 softOxGrad = gradNoiseD(matXy * effGrainFreq + vec2(3.1, 7.7)).yz * (0.56 * aaPeak);
  vec2 beadGrad = mix(softOxGrad, sharpGrad, clamp(1.0 - patinaAmt * 0.80, 0.0, 1.0));
  float peakTroughH = mix(0.5, cPeak.x, aaPeak) * 0.54 + mix(0.5, 1.0 - cTrough.x, aaTrough) * 0.46;
  float beadVal = peakTroughH;
  float sharpEdge = max(pow(cPeak.x, 3.4) * aaPeak, pow(cTrough.x, 3.4) * aaTrough);
  float microCrystal = clamp(sharpEdge * 1.15 + abs(cPeak.x - (1.0 - cTrough.x)) * 0.45 * aaTrough, 0.0, 1.0);

  vec2 brushGrad = vec2(0.0);
  float brushTrace = 0.0;
  if (brushAmp > 0.005) {
    float cAng = cos(uFinish.z);
    float sAng = sin(uFinish.z);
    vec2 bXy = vec2(matXy.x * cAng - matXy.y * sAng, matXy.x * sAng + matXy.y * cAng);
    float aaBr1 = nyquistAtten(2.45, pxScale);
    float aaBr2 = nyquistAtten(4.20, pxScale);
    vec3 br1 = gradNoiseD(vec2(bXy.x * 0.022, bXy.y * 2.45) + vec2(1.7, 4.3));
    vec3 br2 = gradNoiseD(vec2(bXy.x * 0.058, bXy.y * 4.20) + vec2(11.3, 8.9));
    float ridge1 = (1.0 - abs(br1.x * 2.0 - 1.0)) - 0.5;
    float ridge2 = (1.0 - abs(br2.x * 2.0 - 1.0)) - 0.5;
    brushTrace = (ridge1 * aaBr1 * 0.62 + ridge2 * aaBr2 * 0.38) * 0.085 * brushAmp;
    float sharpSlope1 = sign(br1.z) * pow(max(0.0001, abs(br1.z)), 0.72);
    float sharpSlope2 = sign(br2.z) * pow(max(0.0001, abs(br2.z)), 0.72);
    float grooveSlope = (sharpSlope1 * 0.068 * aaBr1 + sharpSlope2 * 0.044 * aaBr2) * brushAmp;
    brushGrad = vec2(-sAng, cAng) * grooveSlope;
  }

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
    latheGrad = radDir * (((latheWave - 0.5) * 0.09 + (latheHarm - 0.5) * 0.038) * radialPolish);
    latheVar = ((latheWave - 0.5) * 0.045 + (latheHarm - 0.5) * 0.020) * radialPolish;
  }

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
    patinaGrad = -(OCT_ROT_T * dimpleN.yz) * (softDimple * 0.055);
  }

  float bareMetalMask = clamp(1.0 - patinaAmt * 0.85 - oxidationAmt * 0.75, 0.0, 1.0);
  // Restore original crisp tactile grain on carousel deck & non-grip cards; velvety silky anodized micro-satin STRICTLY on hand grip!
  float origGrainAmp = clamp(grainAmp, 0.015, 0.36);
  float silkyGripAmp = clamp(grainAmp, 0.005, 0.048);
  float effGrainAmp = mix(origGrainAmp, silkyGripAmp, inGripShell);
  float gripSmoothFactor = mix(1.0, 0.26, inGripShell);
  float grainScale = effGrainAmp * mix(0.88, 1.06, bareMetalMask) * mix(1.0, mix(1.0, 0.62, oxBurnish), patinaAmt) * gripSmoothFactor;
  vec2 microNormal = beadGrad * grainScale + brushGrad * gripSmoothFactor + latheGrad + patinaGrad;

  // Combine perimeter chamfer & original step groove normal with physical CNC heightfield normal (-dz/dx, -dz/dy, 1)
  vec3 N_macro = normalize(vec3(
    n2.x * (chamferSlope + stepSlope) + (u - 0.5) * 0.058 - gripGrad.x * satinMask,
    n2.y * (chamferSlope + stepSlope) + (v - 0.5) * 0.068 - gripGrad.y * satinMask,
    1.0
  ));
  vec3 N = normalize(vec3(
    N_macro.x + microNormal.x * satinMask * (1.0 - ctrlPlunger * 0.78),
    N_macro.y + microNormal.y * satinMask * (1.0 - ctrlPlunger * 0.78),
    1.0
  ));
  vec3 V = normalize(vec3((u - 0.5) * 0.22, (v - 0.5) * 0.16, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  float rakeMicroDelta = clamp((dot(N, Lrake) - dot(N_macro, Lrake)) * mix(1.62, 0.80, inGripShell), -0.24, 0.26) * satinMask * gripSmoothFactor;
  float rimMicroCatch = clamp((dot(N, Lrim) - dot(N_macro, Lrim)) * mix(1.28, 0.70, inGripShell), 0.0, 0.22) * satinMask * gripSmoothFactor;

  // --- 5. CONTINUOUS OPTICAL (n + ik), PIGMENTATION & PRECISION CONDUCTOR FINISH ---
  vec3 tint = mix(uPigmentTint, uPigmentTint * vec3(1.06, 1.06, 1.06), patinaAmt * oxBurnish);
  float microVar = (beadVal - 0.5) * mix(0.036, 0.012, inGripShell) * gripSmoothFactor
      + brushTrace * gripSmoothFactor
      + latheVar
      + patinaAmt * ((oxBloom - 0.5) * 0.048 - softDimple * 0.040);

  vec3 F0_raw = evalConductorFresnel(1.0, uOptN, uOptK, evalQuality) * tint;
  vec3 F_view_raw = evalConductorFresnel(ndotv, uOptN, uOptK, evalQuality) * tint;
  float alAtten = smoothstep(4.8, 6.6, uOptK.g);
  vec3 F0 = clamp(F0_raw * mix(1.0, 0.80, alAtten) * (1.0 + microVar * satinMask), vec3(0.32), vec3(0.88));
  vec3 F_view = clamp(F_view_raw * mix(1.0, 0.82, alAtten) * (1.0 + microVar * satinMask), vec3(0.32), vec3(0.96));
  // Bright gleaming bevel reflectance on carousel edges (original luster!)
  F0 = mix(F0, min(vec3(0.96), F0 * 1.12), inBevel * (0.56 + 0.26 * chamferSharp) * (1.0 - inGripShell * 0.55));

  // Harmonized silky anodized titanium-grey hand grip (distinctly greyer than silver deck, yet cohesively integrated!)
  float gripBodyMask = inGripShell * clamp(1.0 - ctrlPlunger * 0.62 - ctrlBurnish * 0.28, 0.0, 1.0);
  if (inGripShell > 0.001) {
    float lumaF0 = dot(F0, vec3(0.299, 0.587, 0.114));
    float lumaFv = dot(F_view, vec3(0.299, 0.587, 0.114));
    vec3 greyF0 = mix(vec3(lumaF0) * vec3(0.975, 0.985, 1.008), F0, 0.18) * 0.68;
    vec3 greyFv = mix(vec3(lumaFv) * vec3(0.980, 0.990, 1.012), F_view, 0.18) * 0.78;
    F0 = mix(F0, greyF0, gripBodyMask);
    F_view = mix(F_view, greyFv, gripBodyMask);
    // Keep turned plunger & wheel ridges sleek brushed steel-grey harmonizing with the grey grip
    vec3 steelF0 = vec3(lumaF0) * vec3(0.975, 0.985, 1.005) * 0.86;
    vec3 steelFv = vec3(lumaFv) * vec3(0.980, 0.990, 1.010) * 0.92;
    F0 = mix(F0, steelF0, inGripShell * (1.0 - gripBodyMask) * 0.78);
    F_view = mix(F_view, steelFv, inGripShell * (1.0 - gripBodyMask) * 0.78);
  }

  // Original roughness on the carousel deck & gleaming mirror-chamfer edges; silky satin anodized finish STRICTLY on the hand grip & controls
  float curveAmt = smoothstep(0.10, 0.72, length(gripGrad)) * inGripShell;
  float baseRough = clamp(uFinish.x, 0.08, 0.85);
  float deckRough = mix(baseRough, max(0.20, baseRough - 0.16), patinaAmt * oxBurnish);
  deckRough = mix(deckRough, max(0.155, deckRough * 0.68), inGripShell * 0.72);
  deckRough = mix(deckRough, mix(0.14, 0.10, ctrlPlunger), ctrlBurnish * satinMask * 0.85);
  deckRough = mix(deckRough, max(0.085, deckRough * 0.58), convexEdge * satinMask * 0.58);
  float bevelRough = mix(0.072, 0.042, chamferSharp);
  float surfRough = mix(deckRough, bevelRough, inBevel);

  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlRim = clamp(dot(N, Lrim), 0.0, 1.0);
  float ndotlBounce = clamp(dot(N, Lbounce), 0.0, 1.0);
  float onOxide = oxidationAmt > 0.02 ? orenNayarDiffuse(N, V, Lside, 0.56) : ndotlSide;

  // Dramatic studio HDRI environment reflections across the curved 3D silky grey grip shell; original crisp reflections on deck & shiny bevels
  vec3 R_dev = reflect(-V, N);
  vec3 R = normalize(vec3(R_dev.x - effTilt.x * 0.42, R_dev.y - effTilt.y * 0.34, R_dev.z));
  float effEnvContrast = uEnvContrast * mix(1.0, 1.48, clamp(curveAmt * 0.85 + inGripShell * 0.35, 0.0, 1.0));
  vec3 envChrome = sampleChromeEnv(R, surfRough, effEnvContrast, uLightColor, inGripShell);

  vec3 warmLobbyCol = mix(vec3(1.04, 0.96, 0.84), vec3(0.92, 0.94, 0.97), inGripShell * 0.70);
  vec3 coolRimCol = vec3(0.88, 0.95, 1.06);
  float ndotlOv = clamp(dot(N, L_overhead), 0.0, 1.0);

  float specSideIso = ggxSpec(N, V, Lside, surfRough);
  float specRimIso = ggxSpec(N, V, Lrim, max(0.075, surfRough * 0.72));

  float anisoAmt = clamp(uFinish.y, 0.0, 1.0);
  vec2 linDir = vec2(cos(uFinish.z), sin(uFinish.z));
  float axBrush = mix(0.24, 0.088, anisoAmt);
  float ayBrush = mix(0.30, 0.44, anisoAmt);
  float specAnisoLin = anisoGGX(N, V, Lside, linDir, axBrush, ayBrush);
  float specAnisoRim = anisoGGX(N, V, Lrim, linDir, axBrush * 1.08, ayBrush * 1.12);
  float specAnisoRad = radialPolish > 0.01 ? anisoGGX(N, V, Lside, tanDir, 0.095, 0.48) : 0.0;
  float specAniso = mix(specAnisoLin * (0.20 + 0.76 * anisoAmt), specAnisoRad * 1.12, radialPolish) * satinMask;
  float specAnisoSec = specAnisoRim * (0.14 + 0.56 * anisoAmt) * (1.0 - radialPolish * 0.60) * satinMask;

  float polishFactor = smoothstep(0.19, 0.085, deckRough) * bareMetalMask;
  float fineMatteFactor = smoothstep(0.26, 0.37, deckRough) * bareMetalMask;
  float coarseSatinFactor = clamp((1.0 - polishFactor) * (1.0 - fineMatteFactor) * bareMetalMask * smoothstep(0.025, 0.075, grainAmp), 0.0, 1.0);

  float sheenAxis = (u - 0.38) * (-sideDir2.x * 0.86) + (v - 0.32) * (-sideDir2.y * 0.62) - effTilt.x * (0.38 + 0.18 * polishFactor) - effTilt.y * (0.24 + 0.12 * polishFactor);
  float sheenWidth = mix(mix(0.16, 0.064, anisoAmt), 0.038, polishFactor);
  float metalSheenBand = exp(-(sheenAxis * sheenAxis) / sheenWidth) * bareMetalMask * satinMask * (1.0 - fineMatteFactor * 0.88);
  float polishSweep = exp(-((sheenAxis + 0.40) * (sheenAxis + 0.40)) / 0.028) * polishFactor * satinMask;

  float specMicroSharp = ggxSpec(N, V, Lrake, max(0.075, surfRough * 0.48)) * 0.66
      + ggxSpec(N, V, Lrim, max(0.085, surfRough * 0.54)) * 0.34;
  float glintRegime = (0.38 + 0.68 * coarseSatinFactor) * (1.0 - fineMatteFactor * 0.88) * (1.0 - polishFactor * 0.68) * gripSmoothFactor;
  float microGlint = (pow(microCrystal, 2.0) * (0.38 + 0.58 * metalSheenBand) + specMicroSharp * 0.58) * bareMetalMask * satinMask * (0.32 + 0.68 * ndotlSide) * glintRegime;

  vec3 msComp = kullaContyComp(ndotv, surfRough, F0);
  float grooveAo = 1.0 - stepGroove * (0.34 + 0.14 * sideOpp);
  float grooveLitWall = stepGroove * clamp(-stepDelta * 2.8, 0.0, 1.0) * sideLit;
  float bevelContrast = 1.0 + inBevel * (mix(0.42, 0.64, chamferSharp) * sideLit - mix(0.38, 0.56, chamferSharp) * sideOpp - 0.04 * tBevel);

  vec3 keyLight = mix(vec3(1.06, 1.03, 0.99), uLightColor, mix(0.44, 0.22, inGripShell));
  vec3 paperBounce = toLinear(clamp(uPaperTint, vec3(0.2), vec3(0.98)));
  vec3 headerBounce = toLinear(clamp(uHeaderTint, vec3(0.08), vec3(0.98)));

  float obliqueProj = clamp(0.5 + ((u - 0.5) * sideDir2.x + (v - 0.5) * sideDir2.y) * 1.08, 0.0, 1.0);
  float faceKeyFalloff = mix(mix(0.80, 1.20, obliqueProj), mix(0.88, 1.12, obliqueProj), fineMatteFactor);

  float matteDiff = fineMatteFactor > 0.02 ? orenNayarDiffuse(N, V, Lside, 0.42) : ndotlSide;
  float diffuseTerm = mix(mix(ndotlSide, matteDiff, fineMatteFactor * 0.85), onOxide, oxidationAmt * (1.0 - oxBurnish * 0.65));
  float baseEnvFace = mix(mix(0.50, 0.84, polishFactor), 0.26, fineMatteFactor);
  // Lift studio environment reflections strictly on curved 3D silky grip flanks for authentic metal roll-off
  float curvedEnvFace = mix(baseEnvFace, 0.90, clamp(curveAmt * 0.78 + inGripShell * 0.28, 0.0, 1.0));
  float envWeight = mix(mix(curvedEnvFace, mix(0.84, 0.98, polishFactor), inBevel), mix(0.34, 0.68, inBevel), patinaAmt * (1.0 - oxBurnish));
  float diffuseScale = mix(mix(mix(0.76, 0.44, polishFactor), 1.18, fineMatteFactor), 1.06, patinaAmt + oxidationAmt * 0.6);
  diffuseScale *= mix(1.0, 0.74, curveAmt * 0.65);

  float rakeReliefFactor = 1.0 + rakeMicroDelta * mix(mix(0.88, 0.40, polishFactor), 0.34, inGripShell);

  // Physical deep-bore & parting-seam multiple-bounce cavity attenuation (pitch-dark mechanical slots & bores)
  float cavityAtten = heightAO * mix(1.0, 0.08, ctrlDeepBore);

  vec3 velvetBase = F0 * msComp * (
    warmLobbyCol * (0.04 + 0.05 * ndotlOv) * diffuseScale * cavityAtten
    + keyLight * (0.03 * cavityAtten + 0.56 * diffuseTerm * heightShadow) * diffuseScale
    + coolRimCol * ((0.03 + 0.28 * ndotlRim) * diffuseScale + rimMicroCatch * 0.36 * (1.0 - polishFactor * 0.60)) * cavityAtten
    + envChrome * envWeight * cavityAtten
    + paperBounce * (0.048 * inBevel * ndotlBounce * smoothstep(0.2, 0.9, n2.y))
    + headerBounce * (0.048 * inBevel * smoothstep(0.2, 0.9, -n2.y))
  ) * rakeReliefFactor * faceKeyFalloff * bevelContrast * grooveAo;

  float specMatteAtten = 1.0 - fineMatteFactor * 0.64;
  float cavitySpecMask = mix(1.0, 0.10, ctrlDeepBore);
  vec3 chromeSpec = F_view * msComp * cavitySpecMask * (
    keyLight * specSideIso * heightShadow * (mix(0.16, 0.30, polishFactor) * specMatteAtten + curveAmt * 0.32 + mix(0.74, 1.10, chamferSharp) * inBevel * sideLit) * mix(1.0, 0.62 + 0.38 * oxBurnish, patinaAmt)
    + coolRimCol * specRimIso * cavityAtten * (mix(0.08, 0.16, polishFactor) * (0.50 + 0.50 * coarseSatinFactor) * specMatteAtten + curveAmt * 0.22 + 0.56 * inBevel * sideOpp) * bareMetalMask
    + keyLight * specAniso * heightShadow * (0.26 + 0.20 * brushAmp) * (1.0 - fineMatteFactor * 0.85)
    + coolRimCol * specAnisoSec * cavityAtten * (0.14 + 0.12 * brushAmp) * (1.0 - fineMatteFactor * 0.85)
    + mix(keyLight, coolRimCol, 0.24) * (metalSheenBand * (0.18 + 0.12 * anisoAmt + 0.20 * polishFactor) * (1.0 + brushTrace * 2.0) + polishSweep * 0.20) * heightShadow
    + mix(keyLight, coolRimCol, 0.32) * (microGlint * mix(0.30, 0.08, inGripShell)) * heightShadow
    + keyLight * (grooveLitWall * 0.38)
  );

  // Gleaming jewel-cut outer machined arris highlight on carousel edges + physical Laplacian convex-edge CNC gleam
  float outerRim = smoothstep(mix(0.86, 0.68, chamferSharp), 0.04, eDp);
  vec3 rimHighlight = F_view * (
    keyLight * pow(max(0.0001, sideLit), 1.15) * mix(0.62, 0.88, chamferSharp)
    + coolRimCol * pow(max(0.0001, sideOpp), 1.24) * mix(0.28, 0.46, chamferSharp)
  ) * outerRim;
  vec3 cncEdgeGleam = F_view * keyLight * (convexEdge * (0.16 + 0.30 * ndotlSide) * heightShadow * satinMask * cavitySpecMask);
  float outerUndercut = 1.0 - outerRim * sideOpp * mix(0.26, 0.40, chamferSharp);

  // Authentic lathe-turned radial sunburst on circular shutter plunger (contrasting bright/dark opposing satin wedges!)
  float plungerSunburst = 0.0;
  float plungerWedgeMod = 1.0;
  if (ctrlPlunger > 0.01) {
    float c2a = dot(ctrlRadDir, normalize(vec2(0.707, -0.707)));
    float cos2Theta = 2.0 * c2a * c2a - 1.0;
    plungerWedgeMod = mix(1.0, 0.76 + 0.28 * cos2Theta, ctrlPlunger);
    plungerSunburst = (anisoGGX(N, V, Lside, ctrlRadDir, 0.075, 0.52) * 0.42 + anisoGGX(N, V, Lrim, ctrlRadDir, 0.085, 0.52) * 0.30) * ctrlPlunger * heightShadow;
  }
  // Keep original 1.0 full-luster exposure on carousel deck & non-grip cards; balanced silky anodized grey depth on hand grip
  float gripExposure = mix(1.0, 0.88, gripBodyMask);
  vec3 billetLin = (velvetBase * plungerWedgeMod + chromeSpec + rimHighlight + cncEdgeGleam + F_view * keyLight * plungerSunburst) * outerUndercut * gripExposure;
  if (ctrlRedDot > 0.001) {
    vec3 crimsonLin = vec3(0.74, 0.075, 0.045) * (0.26 * cavityAtten + 0.74 * ndotlSide * heightShadow)
        + vec3(0.45) * ggxSpec(N, V, Lside, 0.18) * heightShadow * 0.35;
    billetLin = mix(billetLin, crimsonLin, ctrlRedDot);
  }

  vec3 totalLin = max(vec3(0.0), billetLin);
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
  gripModel = 'leica_vintage',
  plateShape,
  shutterPressed = false,
  className = '',
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(!lightweight);

  const gripModelId =
    gripModel === 'flat_deck'
      ? -1.0
      : gripModel === 'sony_modern'
        ? 1.0
        : gripModel === 'canon_modern'
          ? 2.0
          : gripModel === 'nikon_modern'
            ? 3.0
            : 0.0;

  const resolvedPlateShape: CameraPlateShape =
    plateShape ??
    (gripModel === 'flat_deck'
      ? 'flat_deck'
      : gripModel === 'sony_modern'
        ? 'sony_modern_slab'
        : gripModel === 'canon_modern'
          ? 'canon_eos_pro'
          : gripModel === 'nikon_modern'
            ? 'nikon_modern_slr'
            : 'kodak_retina');

  const plateShapeId =
    resolvedPlateShape === 'flat_deck'
      ? -1.0
      : resolvedPlateShape === 'kodak_retina'
        ? 0.0
        : resolvedPlateShape === 'leica_stadium'
          ? 1.0
          : resolvedPlateShape === 'slr_chamfer'
            ? 2.0
            : resolvedPlateShape === 'compact_capsule'
              ? 3.0
              : resolvedPlateShape === 'medium_format_box'
                ? 4.0
                : resolvedPlateShape === 'canon_eos_50e'
                  ? 10.0
                  : resolvedPlateShape === 'canon_eos_pro'
                    ? 11.0
                    : resolvedPlateShape === 'nikon_modern_slr'
                      ? 12.0
                      : 13.0;

  const targetComp =
    materialComposition ?? resolveMaterialComposition(theme ?? DEFAULT_THEME);
  const targetCompRef = useRef<CameraMaterialComposition>(targetComp);
  void tiltReflections;
  const scrollParallaxRef = useRef(scrollParallax);
  const scrollPxRef = useRef(scrollPx);
  const cardOffsetPxRef = useRef(cardOffsetPx);
  const continuousParallaxRef = useRef(continuousParallax);
  const gripModelIdRef = useRef(gripModelId);
  const plateShapeIdRef = useRef(plateShapeId);
  const shutterPressedRef = useRef(shutterPressed);
  const fidelityRef = useRef(resolveEvaluationFidelity(lightweight));

  targetCompRef.current = targetComp;
  scrollParallaxRef.current = scrollParallax;
  scrollPxRef.current = scrollPx;
  cardOffsetPxRef.current = cardOffsetPx;
  continuousParallaxRef.current = continuousParallax;
  gripModelIdRef.current = gripModelId;
  plateShapeIdRef.current = plateShapeId;
  shutterPressedRef.current = shutterPressed;
  fidelityRef.current = resolveEvaluationFidelity(lightweight);

  const morphRef = useRef<{
    comp: CameraMaterialComposition | null;
    lastCompId: string | null;
    texDissolve: number;
    scrollP: number;
    scrollPx: number;
  }>({
    comp: null,
    lastCompId: null,
    texDissolve: 1.0,
    scrollP: 0,
    scrollPx: 0,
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

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglReady(false);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);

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
      microB: gl.getUniformLocation(prog, 'uMicroB'),
      coating: gl.getUniformLocation(prog, 'uCoating'),
      geom: gl.getUniformLocation(prog, 'uGeom'),
      pigmentTint: gl.getUniformLocation(prog, 'uPigmentTint'),
      ageing: gl.getUniformLocation(prog, 'uAgeing'),
      gripModel: gl.getUniformLocation(prog, 'uGripModel'),
      plateShape: gl.getUniformLocation(prog, 'uPlateShape'),
      shutterPressed: gl.getUniformLocation(prog, 'uShutterPressed'),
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

      // Smoothly morph optical/color/geometry layers while dissolving surface texture in place (zero fly-in)
      const m = morphRef.current;
      const targetNow = targetCompRef.current;
      if (m.lastCompId !== null && m.lastCompId !== targetNow.id) {
        m.texDissolve = 0.0;
      }
      m.lastCompId = targetNow.id;
      m.texDissolve = Math.min(1.0, m.texDissolve + dt / 0.38);
      const texFade = m.texDissolve * m.texDissolve * (3.0 - 2.0 * m.texDissolve);

      m.comp = stepCompositionMorph(m.comp, targetNow, dt, 4.0);
      const comp = m.comp;
      const packed = packMaterialForGpu(comp.deck, fidelityRef.current);

      // Synchronize live DOM border radius for fallback mode; keep WebGL canvas unclipped so Kodak taper renders cleanly
      const radiusCss = `${packed.geom[2].toFixed(2)}px`;
      if (container.style.borderRadius !== radiusCss) {
        container.style.borderRadius = radiusCss;
      }
      if (canvas.style.borderRadius !== '0px') {
        canvas.style.borderRadius = '0px';
      }

      const kScroll = 1 - Math.exp(-dt * 18);
      m.scrollP += (scrollParallaxRef.current - m.scrollP) * kScroll;
      m.scrollPx += (scrollPxRef.current - m.scrollPx) * kScroll;

      // Machined metal decks always respond to tilt & lighting even if bottom dock tilt reflections are toggled off
      const tilt = tiltSensorHub.read(ts, true);

      gl.viewport(0, 0, targetW, targetH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uLoc.bounds, targetW, targetH);
      gl.uniform1f(uLoc.pxPerDp, dpr);
      gl.uniform3f(uLoc.paperTint, comp.paperRgb[0], comp.paperRgb[1], comp.paperRgb[2]);
      gl.uniform3f(uLoc.headerTint, comp.headerRgb[0], comp.headerRgb[1], comp.headerRgb[2]);
      gl.uniform2f(uLoc.tilt, tilt.x, tilt.y);
      gl.uniform1f(uLoc.reflMoveAmt, 1.0);
      gl.uniform1f(uLoc.scrollParallax, m.scrollP);
      gl.uniform1f(uLoc.scrollPx, m.scrollPx);
      gl.uniform1f(uLoc.cardOffsetPx, cardOffsetPxRef.current);
      gl.uniform1f(uLoc.continuousParallax, continuousParallaxRef.current ? 1.0 : 0.0);
      gl.uniform3f(uLoc.lightColor, comp.lighting.color[0], comp.lighting.color[1], comp.lighting.color[2]);
      gl.uniform3f(uLoc.lightDir, FIXED_UI_LIGHT_DIR[0], FIXED_UI_LIGHT_DIR[1], FIXED_UI_LIGHT_DIR[2]);
      gl.uniform1f(uLoc.envContrast, comp.lighting.envContrast);

      gl.uniform3f(uLoc.optN, packed.optN[0], packed.optN[1], packed.optN[2]);
      gl.uniform3f(uLoc.optK, packed.optK[0], packed.optK[1], packed.optK[2]);
      gl.uniform4f(uLoc.finish, packed.finish[0], packed.finish[1], packed.finish[2], packed.finish[3] * texFade);
      gl.uniform4f(uLoc.microA, packed.microA[0] * texFade, packed.microA[1], packed.microA[2] * texFade, packed.microA[3] * texFade);
      gl.uniform4f(uLoc.microB, packed.microB[0] * texFade, packed.microB[1] * texFade, packed.microB[2] * texFade, packed.microB[3] * texFade);
      gl.uniform4f(uLoc.coating, packed.coating[0], packed.coating[1], packed.coating[2], packed.coating[3]);
      gl.uniform4f(uLoc.geom, packed.geom[0], packed.geom[1], packed.geom[2], packed.geom[3]);
      gl.uniform3f(uLoc.pigmentTint, packed.pigmentTint[0], packed.pigmentTint[1], packed.pigmentTint[2]);
      gl.uniform4f(uLoc.ageing, packed.ageing[0] * texFade, packed.ageing[1] * texFade, packed.ageing[2], packed.ageing[3]);
      gl.uniform1f(uLoc.gripModel, gripModelIdRef.current);
      gl.uniform1f(uLoc.plateShape, plateShapeIdRef.current);
      gl.uniform1f(uLoc.shutterPressed, shutterPressedRef.current ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const ro = new ResizeObserver(() => drawFrame(performance.now()));
    ro.observe(container);

    let rafId = 0;
    const releaseTilt = tiltSensorHub.acquire();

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
      releaseTilt();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    };
  }, [lightweight]);

  // Keep paperHex & headerHex props honored even in CSS lightweight fallback
  const fallbackBg = `linear-gradient(135deg, ${headerHex} 0%, ${paperHex} 100%)`;

  return (
    <div
      ref={containerRef}
      className={`relative ${webglReady && !lightweight ? 'overflow-visible' : 'overflow-hidden'} ${className}`}
      style={{
        borderRadius: 'var(--rb-deck-radius, 20px)',
        border: lightweight ? '1px solid rgba(90, 96, 102, 0.28)' : undefined,
        boxShadow:
          webglReady && !lightweight
            ? 'none'
            : lightweight
              ? '0 2px 6px rgba(18, 22, 26, 0.10)'
              : '0 1px 2px rgba(18, 16, 14, 0.24), 3px 6px 14px -6px rgba(20, 18, 16, 0.30)',
        filter:
          webglReady && !lightweight
            ? 'drop-shadow(0px 3px 5px rgba(18, 16, 14, 0.26))'
            : undefined,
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
          className={`absolute inset-0 w-full h-full pointer-events-none ${webglReady ? '' : 'hidden'}`}
          style={{ borderRadius: '0px' }}
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
