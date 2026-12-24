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
uniform vec4 uMicroB;      // polymerRibRelief, knurlAmp, flakeDensity, seleniumGrid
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
  float blur = 0.012 + rough * rough * 0.65 + rough * 0.14;
  // Crisp upper-left architectural studio softbox (razor sharp on polished Hasselblad, softly diffused on fine matte)
  float keyBox = smoothstep(-1.10 - blur, -0.44 + blur, R.x + 0.26 * R.y)
      * smoothstep(0.28 + blur, -0.46 - blur, R.y);
  // Cool sky fill strip on opposite edge
  float rimStrip = smoothstep(0.52 - blur, 0.86 + blur, R.x - 0.14 * R.y)
      * smoothstep(0.22 + blur, -0.34 - blur, R.y) * 0.56;
  // Warm 3 m luxury hotel reception ceiling downlight reflection band
  float overheadBar = exp(-((R.y + 0.52) * (R.y + 0.52)) / (0.018 + rough * rough * 0.45 + rough * 0.08))
      * smoothstep(0.78, -0.44, R.x) * 0.54;
  // Steely dark studio horizon flag — dramatic on mirror-polished chrome, soft on coarse satin, gentle on fine matte
  float horizonBand = exp(-((R.y - 0.12) * (R.y - 0.12)) / (0.010 + rough * rough * 0.38 + rough * 0.07));
  // Subtle lower workbench reflection bounce
  float tableBounce = smoothstep(0.42 - blur * 0.45, 0.90 + blur * 0.45, R.y) * 0.32;

  vec3 skyCol = vec3(1.16, 1.16, 1.20) * mix(vec3(1.0), lightColor, 0.38);
  vec3 lobbyWarm = vec3(1.14, 1.00, 0.83);
  vec3 coolRim = vec3(0.94, 0.99, 1.10);
  vec3 midSilver = vec3(0.73, 0.75, 0.79);
  vec3 darkFlag = mix(vec3(0.06, 0.08, 0.11), vec3(0.34, 0.36, 0.39), smoothstep(0.10, 0.38, rough));
  vec3 warmTable = vec3(0.90, 0.86, 0.80);

  float darkStrength = clamp(mix(0.96, 0.14, smoothstep(0.08, 0.40, rough)) * envContrast, 0.10, 0.96);
  vec3 env = mix(midSilver, darkFlag, horizonBand * darkStrength);
  float reflClarity = mix(1.18, 0.20, smoothstep(0.08, 0.40, rough));
  env += skyCol * keyBox * reflClarity * envContrast;
  env += lobbyWarm * overheadBar * reflClarity * 0.92 * envContrast;
  env += coolRim * rimStrip * reflClarity * 0.86 * envContrast;
  env += warmTable * tableBounce * mix(1.0, 0.55, smoothstep(0.15, 0.40, rough));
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

  // Morph continuously between crisp 2-facet machined chamfer (Nikon F/Retina/Leica, sharp=1.0)
  // and smooth organic rolled edge (Canon EOS 50e, sharp=0.28)
  float edgeFeather = mix(1.05, 0.28, chamferSharp);
  float inBevel = smoothstep(bevelDp + edgeFeather, bevelDp - edgeFeather * 0.85, eDp);
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float secondaryFacet = smoothstep(0.54, 0.86, tBevel) * chamferSharp;
  float sharpSlope = mix(0.48, 0.86, pow(max(0.0001, tBevel), 1.08)) + secondaryFacet * 0.30;
  float organicSlope = sin(tBevel * 1.48) * 0.64;
  float chamferSlope = inBevel * mix(organicSlope, sharpSlope, chamferSharp);

  // Parting groove scales smoothly with engravingDepth & chamfer sharpness
  float stepCenter = bevelDp + mix(1.05, 0.68, chamferSharp);
  float stepDelta = eDp - stepCenter;
  float grooveWidth = mix(0.18, 0.084, chamferSharp);
  float stepGroove = exp(-(stepDelta * stepDelta) / grooveWidth) * engraveDepth;
  float stepSlope = -stepDelta * stepGroove * mix(0.72, 1.42, chamferSharp);

  // --- 2. PRECISION CNC MICROSTRUCTURE & AGEING LAYERS ---
  float satinMask = 1.0 - inBevel * mix(0.55, 0.86, chamferSharp);
  float patinaAmt = clamp(uAgeing.x, 0.0, 1.0);
  float oxidationAmt = clamp(uAgeing.y, 0.0, 1.0);
  float wearAmt = clamp(uAgeing.z, 0.0, 1.0);
  float evalQuality = uAgeing.w;

  // Aged metal patina/background texture moves 1:1 along with the carousel card (zero differential parallax)
  float agedLock = 1.0 - smoothstep(0.04, 0.18, max(patinaAmt, oxidationAmt * 0.7));
  float sheetOffset = uContinuousParallax * agedLock * (uCardOffsetPx - uScrollPx * 0.56);
  vec2 matXy = dpXy + vec2(sheetOffset * satinMask, 0.0);

  float grainAmp = uMicroA.x;
  float grainFreq = max(0.45, uMicroA.y);
  float brushAmp = uMicroA.z;
  float radialPolish = clamp(uFinish.w, 0.0, 1.0);

  // Razor-sharp randomly distributed microscopic peaks & sharp V-troughs
  // Calibrated in the physically visible sweet spot: coarse satin (~0.74-0.84), X100V matte (~0.96), very fine matte (~1.28-1.34), polished mirror-satin (~1.50)
  float effGrainFreq = clamp(grainFreq, 0.55, 2.20);
  float fPeak = effGrainFreq * 1.08;
  float fTrough = effGrainFreq * 1.46;
  float aaPeak = voronoiAtten(fPeak, pxScale);
  float aaTrough = voronoiAtten(fTrough, pxScale);
  vec3 cPeak = evalSharpCones(matXy * fPeak + vec2(3.1, 7.7));
  vec3 cTrough = evalSharpCones(OCT_ROT * (matXy * fTrough) + vec2(19.4, 11.3));

  // Pointy micro-peaks (+cPeak.yz) combined with independent inverted sharp V-troughs (-cTrough.yz)
  vec2 sharpGrad = cPeak.yz * (0.64 * aaPeak) - (OCT_ROT_T * cTrough.yz) * (0.58 * aaTrough);
  vec2 softOxGrad = gradNoiseD(matXy * effGrainFreq + vec2(3.1, 7.7)).yz * (0.62 * aaPeak);
  vec2 beadGrad = mix(softOxGrad, sharpGrad, clamp(1.0 - patinaAmt * 0.80, 0.0, 1.0));
  float peakTroughH = mix(0.5, cPeak.x, aaPeak) * 0.54 + mix(0.5, 1.0 - cTrough.x, aaTrough) * 0.46;
  float beadVal = peakTroughH;
  // Razor-sharp micro-crystalline facet glint right at sharp apexes & V-trough edges
  float sharpEdge = max(pow(cPeak.x, 3.2) * aaPeak, pow(cTrough.x, 3.2) * aaTrough);
  float microCrystal = clamp(sharpEdge * 1.45 + abs(cPeak.x - (1.0 - cTrough.x)) * 0.65 * aaTrough, 0.0, 1.0);

  // Sharp precision hairline machining scratches (crisp V-cut slopes, uniform roughness!)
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
    brushTrace = (ridge1 * aaBr1 * 0.62 + ridge2 * aaBr2 * 0.38) * 0.115 * brushAmp;
    float sharpSlope1 = sign(br1.z) * pow(max(0.0001, abs(br1.z)), 0.72);
    float sharpSlope2 = sign(br2.z) * pow(max(0.0001, abs(br2.z)), 0.72);
    float grooveSlope = (sharpSlope1 * 0.095 * aaBr1 + sharpSlope2 * 0.062 * aaBr2) * brushAmp;
    brushGrad = vec2(-sAng, cAng) * grooveSlope;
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
    latheGrad = radDir * (((latheWave - 0.5) * 0.11 + (latheHarm - 0.5) * 0.048) * radialPolish);
    latheVar = ((latheWave - 0.5) * 0.058 + (latheHarm - 0.5) * 0.026) * radialPolish;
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

  // Sharp micro-peaks & V-troughs normal relief (pure machined metal face, zero repeating grids behind card)
  // Clamped identically to Android so X100V matte, very fine matte (EOS 50e), coarse satin (Leica/Retina), and polished mirror-satin (Hasselblad) match across platforms
  float bareMetalMask = clamp(1.0 - patinaAmt * 0.85 - oxidationAmt * 0.75, 0.0, 1.0);
  float clampedGrainAmp = clamp(grainAmp, 0.008, 0.20);
  float grainScale = clampedGrainAmp * mix(1.0, 1.65, bareMetalMask) * mix(1.0, mix(1.0, 0.62, oxBurnish), patinaAmt);
  vec2 microNormal = beadGrad * grainScale + brushGrad + latheGrad + patinaGrad;

  vec3 N_macro = normalize(vec3(
    n2.x * (chamferSlope + stepSlope) + (u - 0.5) * 0.072,
    n2.y * (chamferSlope + stepSlope) + (v - 0.5) * 0.084,
    1.0
  ));
  vec3 N = normalize(vec3(
    N_macro.x + microNormal.x * satinMask,
    N_macro.y + microNormal.y * satinMask,
    1.0
  ));
  vec3 V = normalize(vec3((u - 0.5) * 0.22, (v - 0.5) * 0.16, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // --- 3. WORLD-FIXED ROOM LIGHTING TRANSFORMED STRICTLY BY DEVICE TILT ---
  // Constant low-power diffuse overhead + two fixed oblique directional lights (primary upper-left & secondary lower-right).
  // All lights remain fixed in room space and rotate rigidly into the device frame via orthonormal tilt rotation.
  vec2 effTilt = uTilt * uReflMoveAmt;
  float axT = effTilt.x * 0.56;
  float ayT = effTilt.y * 0.50;
  float cxT = cos(axT), sxT = sin(axT);
  float cyT = cos(ayT), syT = sin(ayT);

  // Primary oblique directional light #1 (fixed upper-left grazing ~20 deg)
  vec3 lw1 = normalize(vec3(uLightDir.x, uLightDir.y, 0.34));
  vec3 r1a = vec3(lw1.x * cxT + lw1.z * sxT, lw1.y, -lw1.x * sxT + lw1.z * cxT);
  vec3 Lside = normalize(vec3(r1a.x, r1a.y * cyT + r1a.z * syT, max(0.16, -r1a.y * syT + r1a.z * cyT)));

  // Raking facet component of fixed oblique light #1 (same azimuth, low grazing elevation)
  vec3 lw1Rake = normalize(vec3(uLightDir.x * 1.05, uLightDir.y * 1.04, 0.24));
  vec3 r1r = vec3(lw1Rake.x * cxT + lw1Rake.z * sxT, lw1Rake.y, -lw1Rake.x * sxT + lw1Rake.z * cxT);
  vec3 Lrake = normalize(vec3(r1r.x, r1r.y * cyT + r1r.z * syT, max(0.14, -r1r.y * syT + r1r.z * cyT)));

  // Secondary oblique directional light #2 (fixed opposite lower-right ~28 deg)
  vec3 lw2 = normalize(vec3(-uLightDir.x * 0.88, -uLightDir.y * 0.80, 0.44));
  vec3 r2a = vec3(lw2.x * cxT + lw2.z * sxT, lw2.y, -lw2.x * sxT + lw2.z * cxT);
  vec3 Lrim = normalize(vec3(r2a.x, r2a.y * cyT + r2a.z * syT, max(0.18, -r2a.y * syT + r2a.z * cyT)));

  // Constant low-power diffuse illumination linked strictly to the display plane normal
  vec3 L_overhead = vec3(0.0, 0.0, 1.0);

  vec3 Lbounce = normalize(vec3(0.14, 0.90, 0.40));
  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);

  // Raking micro-facet relief from both fixed oblique directional lights
  float rakeMicroDelta = clamp((dot(N, Lrake) - dot(N_macro, Lrake)) * 1.90, -0.30, 0.34) * satinMask;
  float rimMicroCatch = clamp((dot(N, Lrim) - dot(N_macro, Lrim)) * 1.50, 0.0, 0.32) * satinMask;

  // --- 4. CONTINUOUS OPTICAL (n + ik), PIGMENTATION & PRECISION CONDUCTOR FINISH ---
  vec3 tint = mix(uPigmentTint, uPigmentTint * vec3(1.06, 1.06, 1.06), patinaAmt * oxBurnish);
  float microVar = (beadVal - 0.5) * 0.036
      + brushTrace
      + latheVar
      + patinaAmt * ((oxBloom - 0.5) * 0.055 - softDimple * 0.048);

  vec3 F0_raw = evalConductorFresnel(1.0, uOptN, uOptK, evalQuality) * tint;
  vec3 F_view_raw = evalConductorFresnel(ndotv, uOptN, uOptK, evalQuality) * tint;
  // High-k aluminium alloys have naturally higher raw Fresnel (~0.92); keep satin ink legibility calibrated smoothly
  float alAtten = smoothstep(4.8, 6.6, uOptK.g);
  vec3 F0 = clamp(F0_raw * mix(1.0, 0.80, alAtten) * (1.0 + microVar * satinMask), vec3(0.32), vec3(0.88));
  vec3 F_view = clamp(F_view_raw * mix(1.0, 0.82, alAtten) * (1.0 + microVar * satinMask), vec3(0.32), vec3(0.96));
  F0 = mix(F0, F0 * 1.09, inBevel * (0.42 + 0.26 * chamferSharp));

  // Uniform surface roughness across the machined face (no blotchy/uneven roughness variation)
  float baseRough = clamp(uFinish.x, 0.08, 0.85);
  float deckRough = mix(baseRough, max(0.20, baseRough - 0.16), patinaAmt * oxBurnish);
  float bevelRough = mix(0.12, 0.048, chamferSharp);
  float surfRough = mix(deckRough, bevelRough, inBevel);

  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlRim = clamp(dot(N, Lrim), 0.0, 1.0);
  float ndotlBounce = clamp(dot(N, Lbounce), 0.0, 1.0);
  float onOxide = oxidationAmt > 0.02 ? orenNayarDiffuse(N, V, Lside, 0.56) : ndotlSide;

  // World-fixed environment reflection rotated strictly by device tilt
  vec3 R_dev = reflect(-V, N);
  vec3 R = normalize(vec3(R_dev.x - effTilt.x * 0.42, R_dev.y - effTilt.y * 0.34, R_dev.z));
  vec3 envChrome = sampleChromeEnv(R, surfRough, uEnvContrast, uLightColor);

  vec3 warmLobbyCol = vec3(1.04, 0.96, 0.84);
  vec3 coolRimCol = vec3(0.88, 0.95, 1.06);
  float ndotlOv = clamp(dot(N, L_overhead), 0.0, 1.0);

  // Continuous isotropic + crisp directional linear/radial anisotropic GGX metallic sheen bands
  float specSideIso = ggxSpec(N, V, Lside, surfRough);
  float specRimIso = ggxSpec(N, V, Lrim, max(0.085, surfRough * 0.76));

  float anisoAmt = clamp(uFinish.y, 0.0, 1.0);
  vec2 linDir = vec2(cos(uFinish.z), sin(uFinish.z));
  float axBrush = mix(0.24, 0.088, anisoAmt);
  float ayBrush = mix(0.30, 0.44, anisoAmt);
  float specAnisoLin = anisoGGX(N, V, Lside, linDir, axBrush, ayBrush);
  float specAnisoRim = anisoGGX(N, V, Lrim, linDir, axBrush * 1.08, ayBrush * 1.12);
  float specAnisoRad = radialPolish > 0.01 ? anisoGGX(N, V, Lside, tanDir, 0.095, 0.48) : 0.0;
  float specAniso = mix(specAnisoLin * (0.20 + 0.76 * anisoAmt), specAnisoRad * 1.12, radialPolish) * satinMask;
  float specAnisoSec = specAnisoRim * (0.14 + 0.56 * anisoAmt) * (1.0 - radialPolish * 0.60) * satinMask;

  // Continuous optical surface regime factors (uniform roughness across the plate):
  float polishFactor = smoothstep(0.19, 0.085, deckRough) * bareMetalMask;
  float fineMatteFactor = smoothstep(0.26, 0.37, deckRough) * bareMetalMask;
  float coarseSatinFactor = clamp((1.0 - polishFactor) * (1.0 - fineMatteFactor) * bareMetalMask * smoothstep(0.025, 0.075, grainAmp), 0.0, 1.0);

  // Metallic reflection ribbon driven strictly by the fixed oblique light direction & device tilt
  float sheenAxis = (u - 0.38) * (-sideDir2.x * 0.86) + (v - 0.32) * (-sideDir2.y * 0.62) - effTilt.x * (0.38 + 0.18 * polishFactor) - effTilt.y * (0.24 + 0.12 * polishFactor);
  float sheenWidth = mix(mix(0.16, 0.064, anisoAmt), 0.038, polishFactor);
  float metalSheenBand = exp(-(sheenAxis * sheenAxis) / sheenWidth) * bareMetalMask * satinMask * (1.0 - fineMatteFactor * 0.88);
  float polishSweep = exp(-((sheenAxis + 0.40) * (sheenAxis + 0.40)) / 0.028) * polishFactor * satinMask;

  // Razor-crisp micro-facet sparkle driven strongly by the two fixed oblique directional lights
  float specMicroSharp = ggxSpec(N, V, Lrake, max(0.072, surfRough * 0.44)) * 0.66
      + ggxSpec(N, V, Lrim, max(0.080, surfRough * 0.50)) * 0.34;
  float glintRegime = (0.40 + 1.05 * coarseSatinFactor) * (1.0 - fineMatteFactor * 0.88) * (1.0 - polishFactor * 0.68);
  float microGlint = (pow(microCrystal, 1.85) * (0.38 + 0.62 * metalSheenBand) + specMicroSharp * 0.72) * bareMetalMask * satinMask * (0.32 + 0.68 * ndotlSide) * glintRegime;

  vec3 msComp = kullaContyComp(ndotv, surfRough, F0);

  // CNC parting groove cavity AO & lit edge wall
  float grooveAo = 1.0 - stepGroove * (0.44 + 0.20 * sideOpp);
  float grooveLitWall = stepGroove * clamp(-stepDelta * 3.0, 0.0, 1.0) * sideLit;
  float bevelContrast = 1.0 + inBevel * (mix(0.28, 0.56, chamferSharp) * sideLit - mix(0.36, 0.62, chamferSharp) * sideOpp - 0.04 * tBevel);

  vec3 keyLight = mix(vec3(1.06, 1.03, 0.99), uLightColor, 0.44);
  vec3 paperBounce = toLinear(clamp(uPaperTint, vec3(0.2), vec3(0.98)));
  vec3 headerBounce = toLinear(clamp(uHeaderTint, vec3(0.08), vec3(0.98)));

  // Pronounced oblique directional gradient across the plate, sweeping naturally as phone tilts
  float obliqueProj = clamp(0.5 + ((u - 0.5) * sideDir2.x + (v - 0.5) * sideDir2.y) * 1.15, 0.0, 1.0);
  float faceKeyFalloff = mix(mix(0.76, 1.24, obliqueProj), mix(0.86, 1.14, obliqueProj), fineMatteFactor);

  float matteDiff = fineMatteFactor > 0.02 ? orenNayarDiffuse(N, V, Lside, 0.42) : ndotlSide;
  float diffuseTerm = mix(mix(ndotlSide, matteDiff, fineMatteFactor * 0.85), onOxide, oxidationAmt * (1.0 - oxBurnish * 0.65));
  float baseEnvFace = mix(mix(0.46, 0.78, polishFactor), 0.22, fineMatteFactor);
  float envWeight = mix(mix(baseEnvFace, mix(0.76, 0.96, polishFactor), inBevel), mix(0.34, 0.62, inBevel), patinaAmt * (1.0 - oxBurnish));
  float diffuseScale = mix(mix(mix(0.78, 0.44, polishFactor), 1.24, fineMatteFactor), 1.08, patinaAmt + oxidationAmt * 0.6);

  // Strong oblique raking micro-facet contrast: sharpens micro-peaks & V-troughs cleanly
  float rakeReliefFactor = 1.0 + rakeMicroDelta * mix(1.38, 0.54, polishFactor);

  // Low-power display-normal diffuse fill + dominant dual world-fixed oblique directional lights
  vec3 velvetBase = F0 * msComp * (
    warmLobbyCol * (0.04 + 0.06 * ndotlOv) * diffuseScale
    + keyLight * (0.06 + 0.62 * diffuseTerm) * diffuseScale
    + coolRimCol * ((0.04 + 0.34 * ndotlRim) * diffuseScale + rimMicroCatch * 0.54 * (1.0 - polishFactor * 0.60))
    + envChrome * envWeight
    + paperBounce * (0.045 * inBevel * ndotlBounce * smoothstep(0.2, 0.9, n2.y))
    + headerBounce * (0.045 * inBevel * smoothstep(0.2, 0.9, -n2.y))
  ) * rakeReliefFactor * faceKeyFalloff * bevelContrast * grooveAo;

  // Continuous anodized gold inlay inside the lower groove (e.g. Canon EOS 50e USM gold band)
  float inlayGold = uCoating.w * stepGroove * smoothstep(0.4, 0.92, n2.y) * 0.28;
  velvetBase += vec3(0.66, 0.48, 0.15) * inlayGold;

  float specMatteAtten = 1.0 - fineMatteFactor * 0.66;
  vec3 chromeSpec = F_view * msComp * (
    keyLight * specSideIso * (mix(0.16, 0.30, polishFactor) * specMatteAtten + mix(0.60, 1.05, chamferSharp) * inBevel * sideLit) * mix(1.0, 0.62 + 0.38 * oxBurnish, patinaAmt)
    + coolRimCol * specRimIso * (mix(0.10, 0.18, polishFactor) * (0.50 + 0.50 * coarseSatinFactor) * specMatteAtten + 0.54 * inBevel * sideOpp) * bareMetalMask
    + keyLight * specAniso * (0.34 + 0.24 * brushAmp) * (1.0 - fineMatteFactor * 0.85)
    + coolRimCol * specAnisoSec * (0.20 + 0.16 * brushAmp) * (1.0 - fineMatteFactor * 0.85)
    + mix(keyLight, coolRimCol, 0.24) * (metalSheenBand * (0.20 + 0.16 * anisoAmt + 0.22 * polishFactor) * (1.0 + brushTrace * 2.8) + polishSweep * 0.24)
    + mix(keyLight, coolRimCol, 0.32) * (microGlint * 0.36)
    + keyLight * (grooveLitWall * 0.58)
  );

  // Razor-crisp diamond-cut outer arris highlights from both fixed oblique directional lights
  float outerRim = smoothstep(mix(1.12, 0.68, chamferSharp), 0.04, eDp);
  vec3 rimHighlight = F_view * (
    keyLight * pow(max(0.0001, sideLit), 1.16) * mix(0.48, 0.82, chamferSharp)
    + coolRimCol * pow(max(0.0001, sideOpp), 1.28) * mix(0.24, 0.44, chamferSharp)
  ) * outerRim;
  float outerUndercut = 1.0 - outerRim * sideOpp * mix(0.24, 0.40, chamferSharp);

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
  void tiltReflections;
  const scrollParallaxRef = useRef(scrollParallax);
  const scrollPxRef = useRef(scrollPx);
  const cardOffsetPxRef = useRef(cardOffsetPx);
  const continuousParallaxRef = useRef(continuousParallax);
  const fidelityRef = useRef(resolveEvaluationFidelity(lightweight));

  targetCompRef.current = targetComp;
  scrollParallaxRef.current = scrollParallax;
  scrollPxRef.current = scrollPx;
  cardOffsetPxRef.current = cardOffsetPx;
  continuousParallaxRef.current = continuousParallax;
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

      // Synchronize live DOM border radius with the interpolated SDF fillet radius
      const radiusCss = `${packed.geom[2].toFixed(2)}px`;
      if (container.style.borderRadius !== radiusCss) {
        container.style.borderRadius = radiusCss;
        canvas.style.borderRadius = radiusCss;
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
