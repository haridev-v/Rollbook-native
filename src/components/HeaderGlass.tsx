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
import { hexToRgb, resolveCameraCovering } from '../lib/theme';
import { FIXED_UI_LIGHT_DIR, tiltSensorHub } from '../lib/tiltSensorHub';
import { ChamferFinish, GlassMaterial } from './DockGlass';

interface HeaderGlassProps {
  theme: ThemeSpec;
  cameraName?: string | null;
  tactileSurface?: boolean;
  materialComposition?: CameraMaterialComposition;
  chamferFinish: ChamferFinish;
  glassMaterial: GlassMaterial;
  topFaceReflection: boolean;
  tiltReflections: boolean;
  arCoatingEnabled: boolean;
  children: React.ReactNode;
}

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Unified 7-Layer Parametric Top-Plate Crystal & Substrate Evaluator.
// Eliminates all discrete uHeaderSubMode step() switches: every material transition
// (e.g., Kodak Retina Reflex III honeycomb selenium meter & satin chrome -> Canon EOS 50e
// satin champagne aluminium & organic rounded bevel) continuously interpolates its physical
// parameters and renders real intermediate states.
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPigmentTex;
uniform vec2 uBounds;
uniform float uPxPerDp;
uniform vec3 uHeaderRgb;
uniform vec3 uHeaderGlow;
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

// Unified 7-Layer Parametric Material Uniforms (from materialEvaluator.ts)
uniform vec3 uOptN;
uniform vec3 uOptK;
uniform vec4 uFinish;      // roughness, anisotropy, polishAngle, radialPolish
uniform vec4 uMicroA;      // grainAmp, grainFreq, brushAmp, leatherRelief
uniform vec4 uMicroB;      // polymerRibRelief, knurlAmp, flakeDensity, seleniumGrid
uniform vec4 uCoating;     // thicknessNm, ior, clearcoatWeight, inlayGold
uniform vec4 uGeom;        // bevelWidthDp, chamferSharpness, filletRadiusDp, engravingDepth
uniform vec3 uPigmentTint; // metallicTintRgb
uniform vec4 uPigmentMeta; // flopStrength, bakeliteFlow, transmission, metallicWeight
uniform vec4 uAgeing;      // patina, oxidation, wearPolishing, evalQuality
// Camera covering (rubber / leatherette) + tactile view morph (1 on Today/Meter, 0 on Rolls/Lab/Gallery)
uniform vec3 uCoveringRgb;
uniform vec4 uCoveringMeta; // x=isRubber, y=pebbleScale, z=hideStretch, w=ribAmount
uniform vec2 uTactileMeta;  // x=tactileAmt (0..1), y=coveringGloss

const float PI = 3.14159265;
const mat2 OCT_ROT = mat2(0.80, -0.60, 0.60, 0.80);
const mat2 OCT_ROT_T = mat2(0.80, 0.60, -0.60, 0.80);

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

float valueNoise(vec2 p) {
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

vec3 opticalToneMap(vec3 c) {
  vec3 hi = vec3(1.0) - exp(-max(vec3(0.0), c - vec3(0.86)) * 1.18);
  return mix(c, vec3(0.86) + hi * 0.14, step(vec3(0.86), c));
}

float sdRoundRect(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - max(vec2(1.0), halfSize - vec2(r));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

float fresnelDielectric(float cosI, float n1, float n2) {
  float c = clamp(cosI, 0.0, 1.0);
  float eta = n1 / n2;
  float sinT2 = eta * eta * max(0.0, 1.0 - c * c);
  if (sinT2 >= 1.0) return 1.0;
  float cosT = sqrt(max(0.0, 1.0 - sinT2));
  float rs = (n1 * c - n2 * cosT) / max(0.0001, n1 * c + n2 * cosT);
  float rp = (n2 * c - n1 * cosT) / max(0.0001, n2 * c + n1 * cosT);
  return clamp(0.5 * (rs * rs + rp * rp), 0.0, 1.0);
}

float fresnelMgF2(float cosI, float nGlass, float lambdaNm, float thicknessNm, float nf) {
  float ci = clamp(cosI, 0.001, 1.0);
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

vec3 snellRefractDir(vec3 N, vec3 V, float ior) {
  float cosI = clamp(dot(N, V), 0.001, 1.0);
  float eta = 1.0 / ior;
  float k = max(0.0, 1.0 - eta * eta * (1.0 - cosI * cosI));
  return normalize(-eta * V + (eta * cosI - sqrt(k)) * N);
}

vec3 traceSlabRay(vec3 N, vec3 V, float ior, float slabH) {
  vec3 T = snellRefractDir(N, V, ior);
  float dz = max(0.28, -T.z);
  float t = slabH / dz;
  return vec3(T.x * t, T.y * t, t);
}

float cookTorranceGGX(vec3 N, vec3 V, vec3 L, float rough, float ior) {
  vec3 H = normalize(V + L);
  float ndh = clamp(dot(N, H), 0.0, 1.0);
  float ndv = clamp(dot(N, V), 0.001, 1.0);
  float ndl = clamp(dot(N, L), 0.001, 1.0);
  float vdh = clamp(dot(V, H), 0.0, 1.0);

  float a = max(0.018, rough * rough);
  float a2 = a * a;
  float dDen = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / max(0.00001, PI * dDen * dDen);

  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
  float F = fresnelDielectric(vdh, 1.0, ior);
  return clamp((D * G * F) / max(0.001, 4.0 * ndv * ndl), 0.0, 6.0);
}

float headerGlassHeightDp(float eDp, float bevelDp, float chamferSharp) {
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float wall = smoothstep(0.76, 0.0, eDp);
  float expPow = mix(1.85, 1.32, chamferSharp);
  float h = 3.68 - 1.88 * pow(max(0.0001, tBevel), expPow) - 0.44 * wall;
  return max(1.32, h);
}

float headerGlassSlope(float eDp, float bevelDp, float chamferSharp) {
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float feather = mix(0.95, 0.38, chamferSharp);
  float bevelMask = smoothstep(bevelDp + feather, bevelDp - feather * 0.85, eDp);
  float wall = smoothstep(0.80, 0.0, eDp);
  float crispBevel = mix(0.44, 0.96, pow(max(0.0001, tBevel), 1.28));
  float softBevel = sin(tBevel * 1.45) * 0.72;
  return bevelMask * mix(softBevel, crispBevel, chamferSharp) + wall * mix(0.38, 0.58, chamferSharp);
}

float surfaceImperfection(vec2 dpXy, float inBevel, float matteAmt) {
  float wave = (valueNoise(dpXy * 0.036 + vec2(5.1, 1.9)) - 0.5) * 0.0013
      + (valueNoise(dpXy * 0.095 + vec2(2.7, 8.4)) - 0.5) * 0.0005;
  float grind = (valueNoise(dpXy * 1.15) - 0.5) * 0.0038 * matteAmt * inBevel;
  return wave + grind;
}

vec3 evalHeaderSubstrateLinear(vec2 sampleXy) {
  vec2 uv = clamp(sampleXy / max(vec2(1.0), uBounds), vec2(0.005), vec2(0.995));
  vec3 texRgb = texture2D(uPigmentTex, uv).rgb;
  float lum = dot(texRgb, vec3(0.299, 0.587, 0.114));
  float metalW = clamp(uPigmentMeta.w, 0.0, 1.0);
  float grainDev = (lum - 0.55) * mix(0.24, 0.07, metalW);
  vec2 sDp = sampleXy / max(0.5, uPxPerDp);
  float microGrain = (gradNoiseD(sDp * 0.72 + vec2(4.1, 2.7)).x - 0.5) * mix(0.012, 0.018, metalW);
  vec3 tinted = clamp(uHeaderRgb * (1.0 + grainDev + microGrain), vec3(0.01), vec3(0.99));
  return toLinear(tinted);
}

vec3 sampleSurroundingsRadiance(
  vec3 R,
  float isoX,
  float isoY,
  float tiltX,
  float tiltY,
  float rough,
  float topReflAmt
) {
  float ex = R.x - tiltX * 0.34;
  float ey = R.y - tiltY * 0.26;
  float blur = 0.032 + rough * 0.36;

  float sL = ex + 0.34 * ey;
  float winLX = smoothstep(-1.42 - blur, -1.24 + blur * 0.35, sL)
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

  float mx = R.x + isoX * 0.036 - tiltX * 0.36;
  float my = R.y + isoY * 0.056 - tiltY * 0.32;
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
  vec3 flatTableSheen = skyColor * (pane1 * 0.72 + pane2 * 0.46) * crossBar * flatMask * topReflAmt;

  float groundBand = smoothstep(0.74 - blur * 0.4, 0.94 + blur * 0.4, ey);
  vec3 groundBounce = vec3(0.925, 0.900, 0.836) * groundBand * 0.42;

  vec3 warmWindow = vec3(4.55, 4.14, 3.52) * winL * mullionL;
  vec3 fillWindow = vec3(0.58, 0.56, 0.52) * winR * sillR;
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

// Organic non-axis-aligned Voronoi leatherette / vulcanite pebble evaluator (zero square grid)
vec4 evalHeaderOrganicLeather(vec2 dpCoord, float pebbleScale, float hideStretch, out float cellTone) {
  float invScale = 1.0 / max(0.35, pebbleScale);
  vec2 warpLow = vec2(
    gradNoiseD(dpCoord * 0.068 + vec2(3.1, 7.4)).x - 0.5,
    gradNoiseD(dpCoord * 0.068 + vec2(9.2, 1.8)).x - 0.5
  ) * (0.46 * invScale);
  vec2 warpMid = vec2(
    gradNoiseD(OCT_ROT * (dpCoord * pebbleScale * 0.60) + vec2(5.7, 2.3)).x - 0.5,
    gradNoiseD(OCT_ROT * (dpCoord * pebbleScale * 0.60) + vec2(14.1, 8.9)).x - 0.5
  ) * (0.19 * invScale);
  vec2 warped = dpCoord + warpLow + warpMid;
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
  float borderDist = clamp((d2 - d1) * 2.15, 0.0, 1.0);
  float creviceMask = smoothstep(0.03, 0.48, borderDist);
  float radialDome = sqrt(max(0.0, 1.0 - clamp(d1 * d1 * 1.65, 0.0, 0.96)));
  float pebbleDome = mix(creviceMask * 0.72, radialDome * creviceMask, 0.68);
  vec2 slopeDp = OCT_ROT_T * (-bestVec);
  return vec4(pebbleDome, creviceMask, slopeDp.x, slopeDp.y);
}

vec3 evalCameraCoveringLinear(
  vec2 dpCoord,
  vec3 V_in,
  vec3 L_in,
  vec3 E_sub,
  float bevelShade,
  float evalQuality
) {
  float isRubber = clamp(uCoveringMeta.x, 0.0, 1.0);
  float pebbleScale = max(0.45, uCoveringMeta.y);
  float hideStretch = clamp(uCoveringMeta.z, 0.0, 1.0);
  float ribAmt = clamp(uCoveringMeta.w, 0.0, 1.0);
  float gloss = clamp(uTactileMeta.y, 0.15, 0.75);

  vec3 baseLin = toLinear(clamp(uCoveringRgb, vec3(0.015), vec3(0.92)));
  vec2 microSlope = vec2(0.0);
  float cavityAo = 1.0;
  float microShadow = 1.0;
  float effRough = mix(0.62, 0.76, isRubber);
  float crownPol = 0.0;

  if (isRubber < 0.99) {
    float cellTone = 0.5;
    vec4 lc = evalHeaderOrganicLeather(dpCoord, pebbleScale * 0.68, hideStretch, cellTone);
    float dome = lc.x;
    float crev = lc.y;
    vec3 pore = gradNoiseD(OCT_ROT * (dpCoord * pebbleScale * 2.55) + vec2(11.3, 4.7));
    vec3 hideMacro = gradNoiseD(dpCoord * 0.042 + vec2(2.7, 6.1));

    float creaseVein = 0.0;
    if (hideStretch > 0.22) {
      float vw = abs(gradNoiseD(vec2(dpCoord.x * 0.14, dpCoord.y * 0.44) + hideMacro.yz * 1.3).x - 0.5) * 2.0;
      creaseVein = (1.0 - smoothstep(0.02, 0.14, vw)) * clamp((hideStretch - 0.22) * 1.4, 0.0, 1.0);
    }

    vec2 lSlope = lc.zw * (1.55 * crev) + (OCT_ROT_T * pore.yz) * (0.20 * dome) + hideMacro.yz * 0.08;
    float approxOcc = clamp(dot(lc.zw, -L_in.xy) * 0.92, 0.0, 1.0) * (1.0 - dome * 0.72);
    float lAo = mix(0.28, 1.24, dome) * (1.0 - creaseVein * 0.36) * (0.94 + 0.12 * cellTone);
    float lCrown = smoothstep(0.38, 0.90, dome) * (1.0 - creaseVein * 0.50);

    float lw = 1.0 - isRubber;
    microSlope += lSlope * lw;
    cavityAo *= mix(1.0, lAo, lw);
    microShadow *= mix(1.0, 1.0 - 0.52 * approxOcc, lw);
    crownPol += lCrown * lw;
    effRough = mix(effRough, mix(0.84, mix(0.42, 0.24, gloss), lCrown), lw);
    baseLin = mix(baseLin, max(baseLin * (0.94 + 0.12 * pore.x), vec3(0.012, 0.012, 0.013)), lw);
  }

  if (isRubber > 0.01) {
    // Bead-blasted matte EPDM grip elastomer + subtle moulded grip ribs
    vec3 stip1 = gradNoiseD(dpCoord * 2.35 + vec2(5.2, 8.1));
    vec3 stip2 = gradNoiseD(OCT_ROT * (dpCoord * 4.10) + vec2(14.7, 2.9));
    vec2 rSlope = stip1.yz * 0.24 + (OCT_ROT_T * stip2.yz) * 0.16;
    float rAo = 0.88 + 0.22 * (stip1.x * 0.62 + stip2.x * 0.38);
    float rShadow = 1.0;
    if (ribAmt > 0.05) {
      float phase = fract(dpCoord.x * 0.32) - 0.5;
      float dist = abs(phase) * 2.0;
      float rH = smoothstep(0.76, 0.28, dist);
      float wSlope = sign(phase) * smoothstep(0.18, 0.46, dist) * smoothstep(0.92, 0.56, dist) * 1.25;
      rSlope.x += wSlope * ribAmt;
      rAo *= mix(1.0, mix(0.38, 1.18, rH), ribAmt * 0.82);
      float nextPhase = fract((dpCoord.x + L_in.x * 1.1) * 0.32) - 0.5;
      float nextH = smoothstep(0.76, 0.28, abs(nextPhase) * 2.0);
      rShadow *= (1.0 - clamp((nextH - rH) * 1.6, 0.0, 1.0) * 0.48 * ribAmt);
    }
    microSlope += rSlope * isRubber;
    cavityAo *= mix(1.0, rAo, isRubber);
    microShadow *= mix(1.0, rShadow, isRubber);
    effRough = mix(effRough, 0.72, isRubber);
    baseLin = mix(baseLin, max(baseLin * 1.08, vec3(0.015, 0.017, 0.020)), isRubber);
  }

  // Raking dark-field light across camera covering pebbles & elastomer ribs
  vec3 L_rakeCov = normalize(vec3(L_in.x * 1.18, L_in.y * 1.18, max(0.24, L_in.z * 0.58)));
  vec3 nCov = normalize(vec3(microSlope.x, microSlope.y, 1.0));
  vec3 L_overhead = vec3(0.0, 0.0, 1.0);
  vec3 warmLobbyCol = vec3(1.06, 0.94, 0.78);
  float ndl = clamp(dot(nCov, L_rakeCov), 0.0, 1.0);
  float ndlOv = clamp(dot(nCov, L_overhead), 0.0, 1.0);
  float ndv = clamp(dot(nCov, V_in), 0.001, 1.0);
  float ggxBroad = cookTorranceGGX(nCov, V_in, L_rakeCov, effRough, 1.50);
  float ggxCrown = crownPol > 0.01 ? cookTorranceGGX(nCov, V_in, L_rakeCov, mix(0.34, 0.20, gloss), 1.54) * crownPol : 0.0;
  float ggxOv = cookTorranceGGX(nCov, V_in, L_overhead, mix(effRough, mix(0.42, 0.26, gloss), crownPol), 1.52);
  float grazingVelvet = pow(1.0 - ndv, 2.8) * (0.28 + 0.72 * ndl);

  vec3 diffIrrad = E_sub * (0.22 + 1.24 * ndl * microShadow) + warmLobbyCol * (0.045 * ndlOv * microShadow);
  vec3 specTint = mix(vec3(0.140, 0.134, 0.128), vec3(0.110, 0.115, 0.125), isRubber);
  vec3 specRad = specTint * uLightColor * (ggxBroad * 0.36 + ggxCrown * (0.28 + 0.28 * gloss)) * microShadow * bevelShade
      + specTint * warmLobbyCol * ggxOv * (0.08 + 0.14 * crownPol) * microShadow * bevelShade;
  vec3 velvetRad = vec3(0.088, 0.090, 0.094) * mix(uLightColor, warmLobbyCol, 0.38) * grazingVelvet * bevelShade;
  return baseLin * cavityAo * diffIrrad + specRad + velvetRad;
}

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);
  float pxPerDp = max(0.5, uPxPerDp);
  vec2 dpXy = xy / pxPerDp;
  vec2 halfSize = uBounds * 0.5;
  vec2 p = xy - halfSize;

  // --- 1. CONTINUOUS GEOMETRY LAYER ---
  float bevelDp = clamp(uGeom.x * 1.06, 2.4, 4.1);
  float chamferSharp = clamp(uGeom.y, 0.0, 1.0);
  float cornerR = min(min(halfSize.x, halfSize.y), uGeom.z * pxPerDp);
  float evalQuality = uAgeing.w;

  float sdf = sdRoundRect(p, halfSize, cornerR);
  float outerAlpha = 1.0 - smoothstep(-0.85, 0.35, sdf);
  if (outerAlpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  float gradEps = max(0.5, 0.45 * pxPerDp);
  vec2 sdfGrad = vec2(
    sdRoundRect(p + vec2(gradEps, 0.0), halfSize, cornerR) - sdRoundRect(p - vec2(gradEps, 0.0), halfSize, cornerR),
    sdRoundRect(p + vec2(0.0, gradEps), halfSize, cornerR) - sdRoundRect(p - vec2(0.0, gradEps), halfSize, cornerR)
  );
  vec2 n2 = sdfGrad / max(0.0005, length(sdfGrad));

  float eDp = max(0.0, -sdf) / pxPerDp;
  float u = xy.x / max(1.0, uBounds.x);
  float v = xy.y / max(1.0, uBounds.y);
  float normScale = max(1.0, min(halfSize.x, halfSize.y));
  float isoX = p.x / normScale;
  float isoY = p.y / normScale;

  float bevelFeather = mix(0.88, 0.40, chamferSharp);
  float inBevel = smoothstep(bevelDp + bevelFeather, bevelDp - bevelFeather, eDp);
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float outerWall = smoothstep(0.84, 0.0, eDp);
  float hCenterDp = headerGlassHeightDp(eDp, bevelDp, chamferSharp);
  float geomSlope = headerGlassSlope(eDp, bevelDp, chamferSharp);

  float impEps = 0.65;
  float impC = surfaceImperfection(dpXy, inBevel, uMatteAmt);
  float impX = surfaceImperfection(dpXy + vec2(impEps, 0.0), inBevel, uMatteAmt);
  float impY = surfaceImperfection(dpXy + vec2(0.0, impEps), inBevel, uMatteAmt);
  vec2 impGrad = vec2(impX - impC, impY - impC) / impEps * 13.0;

  vec3 N = normalize(vec3(
    n2.x * geomSlope + impGrad.x,
    n2.y * geomSlope + impGrad.y,
    1.0
  ));
  float slabH = max(1.12 * pxPerDp, (hCenterDp + impC * 28.0) * pxPerDp);

  vec3 V = normalize(vec3((u - 0.5) * 0.16, (v - 0.5) * 0.10, 1.0));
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

  // --- 3. PRIMARY REFRACTION & SEIDEL ABERRATIONS (DECOUPLED FIDELITY) ---
  vec2 tang = vec2(-n2.y, n2.x);
  vec2 offAxis = vec2(p.x / max(1.0, halfSize.x), p.y / max(1.0, halfSize.y));
  float r2 = clamp(dot(offAxis, offAxis), 0.0, 2.0);
  float cornerWeight = smoothstep(0.32, 1.20, r2);
  float bevelCurv = inBevel * (0.35 + 0.65 * tBevel * tBevel);

  float opticalDepth = slabH * (0.98 + 0.88 * inBevel + 0.40 * F_enter.g);
  vec3 rayR = traceSlabRay(N, V, nR, opticalDepth);
  vec3 rayG = traceSlabRay(N, V, nG, opticalDepth);
  vec3 rayB = traceSlabRay(N, V, nB, opticalDepth);

  vec2 barrelDistort = -n2 * (0.90 * bevelCurv * (0.45 + 0.55 * clamp(nG - 1.45, 0.0, 0.45)) * pxPerDp)
      + offAxis * (0.22 * r2 * inBevel * pxPerDp);
  vec2 latCaPx = offAxis * (0.048 + 0.19 * inBevel * (0.45 + 0.55 * tBevel)) * dispScale * pxPerDp;

  vec2 sampleAt = xy + rayG.xy + barrelDistort;
  vec2 sampleR = sampleAt + (rayR.xy - rayG.xy) + latCaPx;
  vec2 sampleB = sampleAt + (rayB.xy - rayG.xy) - latCaPx;

  vec3 subG = evalHeaderSubstrateLinear(sampleAt);
  vec3 subR = evalHeaderSubstrateLinear(sampleR);
  vec3 subB = evalHeaderSubstrateLinear(sampleB);
  vec3 subDisp = vec3(subR.r, subG.g, subB.b);
  if (inBevel > 0.01 && evalQuality > 0.75) {
    vec3 subAmber = evalHeaderSubstrateLinear(mix(sampleR, sampleAt, 0.48));
    vec3 subCyan = evalHeaderSubstrateLinear(mix(sampleAt, sampleB, 0.48));
    subDisp = vec3(
      0.62 * subR.r + 0.38 * subAmber.r,
      0.18 * subAmber.g + 0.64 * subG.g + 0.18 * subCyan.g,
      0.34 * subCyan.b + 0.66 * subB.b
    );
  }
  vec3 dispDelta = subDisp - subG;

  float surfRough = mix(0.036, mix(0.044, 0.30, uMatteAmt), inBevel);
  float frostWeight = uMatteAmt * inBevel;
  vec3 subAlbedo = subDisp;
  if (inBevel > 0.01 && evalQuality > 0.75) {
    float petzvalDefocus = inBevel * (0.20 + 0.80 * tBevel) * (0.58 + 0.42 * cornerWeight);
    float rSag = (0.24 + 0.80 * tBevel) * petzvalDefocus * pxPerDp;
    float rTan = (0.09 + 0.26 * tBevel) * petzvalDefocus * pxPerDp;
    float sphWeight = clamp(0.10 * tBevel * tBevel * inBevel * (1.0 - 0.35 * uMatteAmt), 0.0, 0.16);
    vec3 sSagP = evalHeaderSubstrateLinear(sampleAt + n2 * rSag);
    vec3 sSagM = evalHeaderSubstrateLinear(sampleAt - n2 * rSag);
    vec3 sTanP = evalHeaderSubstrateLinear(sampleAt + tang * rTan);
    vec3 sTanM = evalHeaderSubstrateLinear(sampleAt - tang * rTan);
    vec3 astigBlur = (sSagP + sSagM) * 0.34 + (sTanP + sTanM) * 0.16;
    vec3 sphHalo = (sSagP + sSagM + sTanP + sTanM) * 0.25;
    float locaAmt = clamp(0.07 * dispScale * petzvalDefocus, 0.0, 0.10);
    vec3 aberrated = vec3(
      mix(subDisp.r, astigBlur.r, 0.14 * petzvalDefocus + locaAmt * 0.45),
      mix(subDisp.g, astigBlur.g, 0.14 * petzvalDefocus),
      mix(subDisp.b, astigBlur.b, 0.14 * petzvalDefocus + locaAmt * 0.55)
    );
    subAlbedo = mix(aberrated, sphHalo, sphWeight);
  }

  if (frostWeight > 0.01) {
    vec3 mj = hash32(xy);
    float scatterConePx = slabH * surfRough * (1.0 - 1.0 / nG) * 1.45;
    vec2 jit = (mj.xy - 0.5) * scatterConePx * 1.25;
    vec3 f0 = evalHeaderSubstrateLinear(sampleAt + jit);
    vec3 f1 = evalHeaderSubstrateLinear(sampleAt + vec2(scatterConePx, 0.0));
    vec3 f2 = evalHeaderSubstrateLinear(sampleAt - vec2(scatterConePx, 0.0));
    vec3 f3 = evalHeaderSubstrateLinear(sampleAt + vec2(0.0, scatterConePx));
    vec3 f4 = evalHeaderSubstrateLinear(sampleAt - vec2(0.0, scatterConePx));
    vec3 frosted = (f0 + f1 + f2 + f3 + f4) * 0.20;
    subAlbedo = mix(subAlbedo, frosted, frostWeight * 0.68) + dispDelta * (1.0 - frostWeight * 0.35) * 0.15;
  }

  float subLum = dot(subG, vec3(0.2126, 0.7152, 0.0722));
  float lightSub = smoothstep(0.14, 0.54, subLum);

  // --- 4. WORLD-FIXED ROOM LIGHTING (CONSTANT LOW-POWER DIFFUSE OVERHEAD + TWO OBLIQUE DIRECTIONAL LIGHTS) ---
  vec2 effHdrTilt = uTilt * uSparkleAmt * uReflMoveAmt;
  float axH = effHdrTilt.x * 0.54;
  float ayH = effHdrTilt.y * 0.48;
  float cxH = cos(axH), sxH = sin(axH);
  float cyH = cos(ayH), syH = sin(ayH);
  vec3 lwH1 = normalize(vec3(uLightDir.x, uLightDir.y, 0.34));
  vec3 rH1 = vec3(lwH1.x * cxH + lwH1.z * sxH, lwH1.y, -lwH1.x * sxH + lwH1.z * cxH);
  vec3 Lside = normalize(vec3(rH1.x, rH1.y * cyH + rH1.z * syH, max(0.16, -rH1.y * syH + rH1.z * cyH)));

  vec3 lwH2 = normalize(vec3(-uLightDir.x * 0.86, -uLightDir.y * 0.78, 0.44));
  vec3 rH2 = vec3(lwH2.x * cxH + lwH2.z * sxH, lwH2.y, -lwH2.x * sxH + lwH2.z * cxH);
  vec3 Lrim = normalize(vec3(rH2.x, rH2.y * cyH + rH2.z * syH, max(0.18, -rH2.y * syH + rH2.z * cyH)));

  // Constant diffuse low-power illumination linked strictly to the display plane normal
  vec3 L_ovSub = vec3(0.0, 0.0, 1.0);

  vec3 Lbounce = normalize(vec3(0.12, 0.92, 0.37));
  vec3 creamPaperLin = vec3(0.925, 0.900, 0.836);
  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);
  float bottomFacing = clamp(dot(N, Lbounce), 0.0, 1.0);

  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlRim = clamp(dot(N, Lrim), 0.0, 1.0);
  float F_sideIn = fresnelDielectric(ndotlSide, 1.0, nG);

  float bevelDepthShade = 1.0 - inBevel * (mix(0.46, 0.34, lightSub) * sideOpp + mix(0.22, 0.15, lightSub) * tBevel);
  float shadowCreaseDrop = 1.0 - mix(0.22, 0.16, lightSub) * smoothstep(bevelDp + 0.28, bevelDp - 0.52, eDp) * sideOpp;

  float ndotlOvSub = clamp(dot(N, L_ovSub), 0.0, 1.0);
  vec3 E_side = (vec3(1.86, 1.70, 1.48) * uLightColor) * (1.0 - F_sideIn) * (0.14 + 0.86 * ndotlSide);
  vec3 E_rim = vec3(0.72, 0.80, 0.94) * (0.12 + 0.88 * ndotlRim);
  vec3 E_overhead = vec3(1.02, 0.97, 0.90) * (0.05 * ndotlOvSub);
  vec3 E_bounce = creamPaperLin * (0.06 * inBevel * tBevel * smoothstep(0.25, 0.92, n2.y));
  float wallHemisphere = (1.0 - mix(0.30, 0.22, lightSub) * smoothstep(1.92, 0.0, eDp) * (0.35 + 0.65 * sideOpp))
      * bevelDepthShade * shadowCreaseDrop;
  vec3 ambientFill = mix(vec3(0.28, 0.28, 0.27), vec3(0.24, 0.24, 0.23), lightSub) * mix(vec3(1.0), uLightColor, 0.20);
  vec3 E_sub = ((E_side + E_rim) * mix(1.0, 0.72, lightSub) + E_overhead * mix(1.0, 0.78, lightSub) + E_bounce + ambientFill) * wallHemisphere;

  // --- 5. BEER-LAMBERT OPTICAL VOLUME ---
  vec3 T_viewIn = snellRefractDir(N, V, nG);
  vec3 T_sideIn = snellRefractDir(N, Lside, nG);
  float optRef = 28.0 * pxPerDp;
  float pathOut = rayG.z / optRef;
  float pathIn = (slabH / max(0.28, -T_sideIn.z)) / optRef;
  float bevelPathBoost = inBevel * (0.34 * tBevel + 0.54 * sideOpp * tBevel);
  float edgeLongPath = outerWall * (1.72 + 1.08 * sideOpp) * (1.0 - 0.40 * uMatteAmt);
  float totalPath = (pathOut + pathIn) * 0.72 + bevelPathBoost + edgeLongPath;
  vec3 sigmaGlass = uGlassSigma;
  vec3 beerGlass = exp(-sigmaGlass * totalPath);

  // --- 6. UNIFIED PARAMETRIC SUBSTRATE BRDF (ZERO DISCRETE MODE BRANCHES) ---
  vec3 V_in = -T_viewIn;
  vec3 L_inSide = -T_sideIn;
  vec3 H_in = normalize(L_inSide + V_in);

  float subRough = clamp(uFinish.x, 0.06, 0.88);
  float anisoAmt = clamp(uFinish.y, 0.0, 1.0);
  float radialPolish = clamp(uFinish.w, 0.0, 1.0);
  float grainAmp = uMicroA.x;
  float grainFreq = max(0.35, uMicroA.y);
  float brushAmp = uMicroA.z;
  float knurlAmt = clamp(uMicroB.y, 0.0, 1.0);
  float flakeAmt = clamp(uMicroB.z, 0.0, 1.0);
  float seleniumAmt = clamp(uMicroB.w, 0.0, 1.0);
  float clearcoatW = clamp(uCoating.z, 0.0, 1.0);
  float inlayGold = clamp(uCoating.w, 0.0, 1.0);
  float flopStrength = clamp(uPigmentMeta.x, 0.0, 1.0);
  float metalW = clamp(uPigmentMeta.w, 0.0, 1.0);
  float patinaAmt = clamp(uAgeing.x, 0.0, 1.0);
  float wearAmt = clamp(uAgeing.z, 0.0, 1.0);

  vec3 nPaint = normalize(vec3(isoX * 0.016, isoY * 0.028, 1.0));
  float ndhPaint = clamp(dot(nPaint, H_in), 0.0, 1.0);
  float flopTravel = clamp(1.0 - ndhPaint, 0.0, 1.0);

  float maxPig = max(0.06, max(subG.r, max(subG.g, subG.b)));
  vec3 candyDye = pow(max(vec3(0.02), subG / maxPig), vec3(0.78));
  vec3 deepVelvet = pow(max(vec3(0.0001), subAlbedo), vec3(mix(1.24, 1.08, lightSub))) * mix(0.86, 0.96, lightSub);
  vec3 paintBase = mix(subAlbedo, deepVelvet, smoothstep(0.05, 0.28, flopTravel) * mix(0.65, 0.28, lightSub) * flopStrength);
  float aFlop = 0.34;
  float aFlop2 = aFlop * aFlop;
  float flopDen = ndhPaint * ndhPaint * (aFlop2 - 1.0) + 1.0;
  float metallicContinuum = clamp(aFlop2 / max(0.001, PI * flopDen * flopDen), 0.0, 1.8);
  vec3 candyFlopSheen = flopStrength * candyDye * vec3(1.14, 0.86, 0.56) * metallicContinuum * mix(0.064, 0.032, lightSub) * bevelDepthShade;

  // Continuous microstructure normal & modulation (satin bead + brush + radial lathe + knurl collar + patina)
  float aaG1 = nyquistAtten(grainFreq, pxPerDp);
  float aaG2 = nyquistAtten(grainFreq * 1.92, pxPerDp);
  vec3 gA = gradNoiseD(dpXy * grainFreq + vec2(3.1, 7.7));
  vec3 gB = gradNoiseD(OCT_ROT * (dpXy * grainFreq * 1.92) + vec2(11.3, 4.9));
  vec2 grainGrad = gA.yz * (0.58 * aaG1) + (OCT_ROT_T * gB.yz) * (0.42 * aaG2);
  float grainVal = (mix(0.5, gA.x, aaG1) * 0.60 + mix(0.5, gB.x, aaG2) * 0.40 - 0.5);

  vec2 microGrad = grainGrad * grainAmp;
  float microMod = grainVal * (0.28 * grainAmp + 0.015);

  if (brushAmp > 0.005) {
    float aaBr = nyquistAtten(1.65, pxPerDp);
    vec3 brTrace = gradNoiseD(vec2(dpXy.x * 0.055, dpXy.y * 1.65) + vec2(2.1, 5.4));
    microMod += (mix(0.5, brTrace.x, aaBr) - 0.5) * 0.042 * brushAmp;
    microGrad.y += brTrace.z * (0.045 * brushAmp * aaBr);
  }

  vec2 dialC = vec2(uBounds.x * 0.5, uBounds.y * 1.35) / pxPerDp;
  vec2 dRel = dpXy - dialC;
  float dRad = length(dRel);
  vec2 radDir = dRel / max(0.5, dRad);
  vec2 tanDir = vec2(-radDir.y, radDir.x);
  float dialAniso = 0.0;
  if (radialPolish > 0.005) {
    float latheScale = clamp(grainFreq / 0.85, 0.62, 1.65);
    float aaLathe = nyquistAtten(0.82 * latheScale, pxPerDp);
    float latheTrack = (sin(dRad * (5.0 * latheScale)) * 0.5 + 0.5) * aaLathe + 0.5 * (1.0 - aaLathe);
    microGrad += radDir * ((latheTrack - 0.5) * 0.12 * radialPolish);
    microMod += (latheTrack - 0.5) * 0.065 * radialPolish;
    float ht = dot(H_in.xy, tanDir) / 0.13;
    float hr = dot(H_in.xy, radDir) / 0.44;
    float hz = max(0.001, H_in.z);
    dialAniso = clamp(1.0 / max(0.02, PI * 0.13 * 0.44 * pow(ht * ht + hr * hr + hz * hz, 2.0)), 0.0, 2.6) * radialPolish;
  }

  float knurlBand = 0.0;
  float knurlCrown = 0.0;
  float knurlAo = 1.0;
  if (knurlAmt > 0.005) {
    float knurlFreq = clamp(0.36 + grainFreq * 0.06, 0.38, 0.46);
    knurlBand = smoothstep(6.0, 3.2, eDp) * knurlAmt;
    float kuF = fract((dpXy.x + dpXy.y) * knurlFreq) - 0.5;
    float kvF = fract((dpXy.x - dpXy.y) * knurlFreq) - 0.5;
    float ku = abs(kuF) * 2.0;
    float kv = abs(kvF) * 2.0;
    float pyrH = min(1.0 - ku, 1.0 - kv);
    float kAa = max(0.08, knurlFreq * 2.1 / max(1.0, pxPerDp));
    knurlCrown = smoothstep(0.70 - kAa, 0.85 + kAa, pyrH);
    knurlAo = mix(1.0, mix(0.42, 1.24, smoothstep(0.04, 0.82, pyrH)), knurlBand);
    float useU = smoothstep(-kAa, kAa, ku - kv);
    vec2 knurlSlope = mix(vec2(sign(kvF), -sign(kvF)), vec2(sign(kuF), sign(kuF)), useU)
        * (0.48 * smoothstep(0.02, 0.18, pyrH) * (1.0 - knurlCrown * 0.85) * knurlBand);
    microGrad += knurlSlope;
    float tickX = abs(fract(dpXy.x / 7.5) - 0.5);
    float tickMark = smoothstep(0.09, 0.02, tickX)
        * smoothstep(10.0, 7.2, (uBounds.y / pxPerDp) - dpXy.y)
        * smoothstep(2.8, 4.4, (uBounds.y / pxPerDp) - dpXy.y) * knurlAmt;
    knurlAo *= (1.0 - tickMark * 0.34);
  }

  // Organic atmospheric oxide patina bloom & micro-dimples (scaled smoothly by patinaAmt)
  float oxBloom = 0.5;
  float oxBurnish = 0.0;
  float softDimple = 0.0;
  if (patinaAmt > 0.005) {
    vec2 oxWarp = vec2(
      gradNoiseD(dpXy * 0.016 + vec2(2.3, 8.1)).x - 0.5,
      gradNoiseD(dpXy * 0.016 + vec2(11.7, 4.2)).x - 0.5
    ) * 14.0;
    oxBloom = evalQuality > 0.75
        ? fbmRot((dpXy + oxWarp) * 0.015 + vec2(3.7, 9.2))
        : gradNoiseD((dpXy + oxWarp) * 0.018 + vec2(3.7, 9.2)).x;
    float edgeBurnish = smoothstep(14.0, 2.5, eDp) * (0.44 * wearAmt);
    oxBurnish = clamp(smoothstep(0.30, 0.82, oxBloom) * 0.56 + edgeBurnish, 0.0, 1.0);
    vec3 dimple = gradNoiseD(OCT_ROT * (dpXy * 0.84) + vec2(14.1, 3.3));
    softDimple = smoothstep(0.76, 0.94, dimple.x) * nyquistAtten(0.84, pxPerDp) * patinaAmt;
    microGrad -= (OCT_ROT_T * dimple.yz) * (softDimple * 0.06);
    microMod += ((oxBloom - 0.5) * 0.07 - softDimple * 0.055) * patinaAmt;
  }

  vec3 nSub = normalize(vec3(nPaint.x + microGrad.x, nPaint.y + microGrad.y, 1.0));
  float ndvSub = clamp(dot(nSub, V_in), 0.001, 1.0);
  float effRough = mix(subRough, max(0.24, subRough - 0.16), patinaAmt * oxBurnish);
  effRough = mix(effRough, 0.14, knurlBand * knurlCrown);

  // Unified Conductor + Dielectric Substrate Radiance
  vec3 F_cond = evalConductorFresnel(ndvSub, uOptN, uOptK, evalQuality) * uPigmentTint;
  vec3 F_avgCond = (20.0 * F_cond + vec3(1.0)) / 21.0;
  vec3 kcGain = vec3(1.0) + F_avgCond * (effRough * effRough * (0.32 + 0.46 * (1.0 - ndvSub)));

  // Continuous directional anisotropic specular + isotropic GGX
  float ax = max(0.10, effRough * (1.0 - 0.48 * anisoAmt));
  float ay = max(0.12, effRough * (1.0 + 0.42 * anisoAmt));
  float hx = H_in.x / ax;
  float hy = H_in.y / ay;
  float hz = max(0.001, H_in.z);
  float aDen = hx * hx + hy * hy + hz * hz;
  float anisoD = clamp(1.0 / max(0.01, PI * ax * ay * aDen * aDen), 0.0, 2.8);
  float isoSpec = cookTorranceGGX(nSub, V_in, L_inSide, effRough, mix(1.54, 1.78, metalW));

  // Quiet USM anodized gold hairline inset right above lower bevel shoulder (driven by uCoating.w)
  float goldLineDist = abs(((uBounds.y / pxPerDp) - dpXy.y) - 3.6);
  float usmGoldHairline = exp(-(goldLineDist * goldLineDist) / 0.16) * 0.42 * inlayGold;

  // Studio wrap band for machined conductors
  float bandPhase = isoX * 1.28 - uTilt.x * 0.78 * uReflMoveAmt + isoY * 0.28;
  float darkHorizon = exp(-pow(sin(bandPhase) + 0.15, 2.0) / 0.26);
  float wrapContrast = mix(0.0, mix(0.76, 0.22, smoothstep(0.26, 0.42, effRough)), metalW * (1.0 - patinaAmt * 0.85));
  float bandWrap = mix(1.05, 0.84, darkHorizon * wrapContrast);

  vec3 dielecRad = paintBase * (1.0 + microMod) * knurlAo * E_sub
      + candyFlopSheen
      + (subAlbedo * 0.85 + vec3(0.045)) * uLightColor * isoSpec * (0.20 + 0.16 * clearcoatW) * bevelDepthShade;

  vec3 conductorTint = mix(subAlbedo, F_cond * 0.90, 0.30) * mix(vec3(1.0), uPigmentTint, 0.45);
  conductorTint = mix(conductorTint * (1.0 + microMod), vec3(0.58, 0.43, 0.16), usmGoldHairline);
  vec3 conductorRad = conductorTint * kcGain * bandWrap * knurlAo * E_sub
      + F_cond * kcGain * uLightColor
        * (mix(isoSpec * 0.18, anisoD * 0.102, clamp(anisoAmt + 0.35 * (1.0 - patinaAmt), 0.0, 1.0))
           + dialAniso * 0.085 * (1.0 - 0.5 * knurlBand)
           + isoSpec * 0.22 * knurlBand
           + 0.036 * clamp(dot(nSub, L_inSide), 0.0, 1.0))
        * mix(1.0, mix(0.52, 1.0, oxBurnish), patinaAmt) * bevelDepthShade;

  vec3 baseReflectance = mix(dielecRad, conductorRad, metalW);

  // Continuous edge-brassing wear (lacquer worn organically to exposed CuZn37 brass along shoulders)
  float brassWearStrength = clearcoatW * wearAmt * (1.0 - metalW * 0.55);
  if (brassWearStrength > 0.05) {
    vec2 wearWarp = vec2(
      gradNoiseD(dpXy * 0.032 + vec2(1.9, 6.4)).x - 0.5,
      gradNoiseD(dpXy * 0.032 + vec2(8.7, 2.1)).x - 0.5
    ) * 6.0;
    float wearNoise = fbmRot((dpXy + wearWarp) * 0.048 + vec2(2.4, 5.1));
    float edgeWear = smoothstep(4.6, 0.35, eDp) * smoothstep(0.36, 0.78, wearNoise + 0.28 * cornerWeight) * brassWearStrength;
    float wearLip = exp(-pow((edgeWear - 0.48) / 0.10, 2.0)) * (0.35 + 0.65 * sideLit) * brassWearStrength;
    vec3 F_brass = evalConductorFresnel(ndvSub, vec3(0.44, 0.56, 1.18), vec3(3.55, 2.55, 1.92), evalQuality);
    float brassSpec = cookTorranceGGX(nSub, V_in, L_inSide, 0.22, 1.85);
    vec3 wornBrass = F_brass * vec3(0.62, 0.48, 0.23) * E_sub
        + F_brass * uLightColor * brassSpec * 0.34 * (0.40 + 0.60 * sideLit);
    baseReflectance = mix(baseReflectance, wornBrass, clamp(edgeWear * 0.90, 0.0, 0.90))
        + vec3(0.18, 0.14, 0.08) * uLightColor * wearLip * 0.24;
  }

  // Continuous honeycomb selenium photocell baffle grid (morphs 1.0 -> 0.0 smoothly leaving Retina Reflex III!)
  if (seleniumAmt > 0.005) {
    vec2 sDp = dpXy * 0.40;
    vec2 hexR = vec2(1.0, 1.73205);
    vec2 hexH = hexR * 0.5;
    vec2 a = mod(sDp, hexR) - hexH;
    vec2 b = mod(sDp - hexH, hexR) - hexH;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float hexDist = max(abs(gv.x), dot(abs(gv), vec2(0.5, 0.866025)));
    float hexAa = max(0.045, 0.44 / max(1.0, pxPerDp));
    float cellBaffle = smoothstep(0.45 + hexAa, 0.37 - hexAa * 0.5, hexDist);
    vec3 nCell = normalize(vec3(-gv.x * 1.64 * cellBaffle, -gv.y * 1.64 * cellBaffle, 1.0));
    float cellSpec = cookTorranceGGX(nCell, V_in, L_inSide, 0.15, 1.64);
    float cellGlint = clamp(dot(nCell, L_inSide), 0.0, 1.0);
    vec2 causticOff = gv + L_inSide.xy * 0.14;
    float microCaustic = exp(-dot(causticOff, causticOff) / 0.026) * cellBaffle;
    vec3 waferTint = mix(vec3(0.010, 0.012, 0.016), vec3(0.034, 0.052, 0.078), cellBaffle * (0.30 + 0.70 * cellGlint));
    float baffleAo = mix(0.22, 1.22, cellBaffle);
    float windowMask = smoothstep(3.0, 5.2, eDp);
    vec3 housingCol = subAlbedo * 0.72 * E_sub;
    vec3 cellCol = waferTint * baffleAo * (E_sub * 0.86 + vec3(0.09))
        + vec3(0.058, 0.088, 0.136) * uLightColor * microCaustic * 0.30 * wallHemisphere
        + vec3(0.098, 0.130, 0.178) * uLightColor * cellSpec * 0.32 * cellBaffle * wallHemisphere;
    baseReflectance = mix(baseReflectance, mix(housingCol, cellCol, windowMask), seleniumAmt);
  }

  // --- 7. CONTINUOUS TWO-DEPTH METALLIC FLAKE SUSPENSION (SCALED BY uMicroB.z) ---
  vec3 flakeRadiance = vec3(0.0);
  float silkySheen = 0.0;
  float flakeDensity = 0.75;
  if (flakeAmt > 0.005) {
    vec3 texAvg = (
      evalHeaderSubstrateLinear(sampleAt + vec2(1.2, 0.0) * pxPerDp) +
      evalHeaderSubstrateLinear(sampleAt - vec2(1.2, 0.0) * pxPerDp) +
      evalHeaderSubstrateLinear(sampleAt + vec2(0.0, 1.2) * pxPerDp) +
      evalHeaderSubstrateLinear(sampleAt - vec2(0.0, 1.2) * pxPerDp)
    ) * 0.25;
    float grainBoost = smoothstep(0.003, 0.032, dot(subG - texAvg, vec3(0.2126, 0.7152, 0.0722)));
    flakeDensity = 0.62 + 0.38 * grainBoost;
    vec3 H_flake = normalize(H_in - vec3(nPaint.xy * 0.65, 0.0));
    float flakeLitCos = clamp(dot(nPaint, L_inSide), 0.0, 1.0);
    vec3 E_flakeIn = (vec3(1.28, 1.04, 0.76) * (1.0 - F_sideIn) * (0.18 + 0.82 * ndotlSide) * (0.42 + 0.58 * flakeLitCos)
        + vec3(0.15, 0.13, 0.10)) * wallHemisphere;
    vec2 flakeCellA = floor(sampleAt / (0.52 * pxPerDp));
    float edgeAberr = inBevel * (0.28 + 0.72 * tBevel) * (0.55 + 0.45 * cornerWeight);
    float gA0 = evalFlakeGlint(flakeCellA, H_flake, 0.92, 0.088 + 0.045 * edgeAberr, 0.14);
    float gAN = evalFlakeGlint(flakeCellA + vec2(1.0, 0.0), H_flake, 0.92, 0.125 + 0.03 * edgeAberr, 0.14);
    float gAS = evalFlakeGlint(flakeCellA - vec2(1.0, 0.0), H_flake, 0.92, 0.125 + 0.03 * edgeAberr, 0.14);
    float gAE = evalFlakeGlint(flakeCellA + vec2(0.0, 1.0), H_flake, 0.92, 0.125 + 0.03 * edgeAberr, 0.14);
    float gAW = evalFlakeGlint(flakeCellA - vec2(0.0, 1.0), H_flake, 0.92, 0.125 + 0.03 * edgeAberr, 0.14);
    silkySheen = (gA0 * 0.32 + (gAN + gAS + gAE + gAW) * 0.17);
    float microSpark = pow(max(0.0001, gA0), 4.2) * (1.0 - 0.72 * frostWeight);
    vec3 sheenTint = mix(candyDye * 1.10, vec3(1.20, 0.82, 0.40), mix(0.42, 0.28, lightSub));

    vec2 deepParallax = T_viewIn.xy * (0.72 * pxPerDp);
    vec2 flakeCellB = floor((sampleAt + deepParallax) / (0.80 * pxPerDp) + vec2(37.2, 19.7));
    float gB0 = evalFlakeGlint(flakeCellB, H_flake, 1.18, 0.105 + 0.03 * edgeAberr, 0.18);
    float gBN = evalFlakeGlint(flakeCellB + vec2(1.0, 0.0), H_flake, 1.18, 0.138, 0.18);
    float gBS = evalFlakeGlint(flakeCellB - vec2(1.0, 0.0), H_flake, 1.18, 0.138, 0.18);
    float deepSheen = gB0 * 0.50 + (gBN + gBS) * 0.25;
    vec3 deepTint = candyDye * candyDye * vec3(1.32, 0.94, 0.54);

    float flakeScale = mix(0.88, 0.28, lightSub) * flakeAmt;
    flakeRadiance = uSparkleAmt * flakeScale * flakeDensity * E_flakeIn
        * (sheenTint * (silkySheen * 0.24 + microSpark * 0.26)
           + deepTint * (deepSheen * 0.24 * (1.0 - 0.45 * frostWeight)));
  }

  // On Today & Meter (uTactileMeta.x -> 1): top panel is ALWAYS modelled after the actual camera's rubber or leatherette!
  // On Film (Rolls), Lab, and Gallery (uTactileMeta.x -> 0): clean, calm cohesive archival header with zero tactile relief!
  float tactileAmt = clamp(uTactileMeta.x, 0.0, 1.0);
  vec3 cleanArchivalRad = toLinear(uHeaderRgb) * (E_sub * 0.94 + vec3(0.04));
  vec3 coveringRad = tactileAmt > 0.005
      ? evalCameraCoveringLinear(dpXy, V_in, L_inSide, E_sub, bevelDepthShade, evalQuality)
      : cleanArchivalRad;
  vec3 finalSubRad = mix(cleanArchivalRad, coveringRad, tactileAmt);
  vec3 transmittedRadiance = finalSubRad * mix(vec3(1.0), beerGlass, tactileAmt) * mix(vec3(0.96), T_enter, tactileAmt);

  // --- 8. SECONDARY REFRACTION & BEVEL CAUSTIC ---
  float quietOptic = clamp(seleniumAmt + patinaAmt * 0.8 + (1.0 - metalW) * (1.0 - clearcoatW) * 0.6, 0.0, 1.0);
  float ghostGain = mix(1.0, 0.58, metalW) * mix(1.0, 0.44, quietOptic);
  float causticGain = mix(1.0, 0.50, metalW) * mix(1.0, 0.30, quietOptic);
  float F_internal = fresnelDielectric(clamp(N.z, 0.0, 1.0), nG, 1.0);
  vec3 beerGhost = exp(-sigmaGlass * (totalPath * 1.8));
  vec3 secondSurfaceGhost = vec3(0.0);
  if (inBevel > 0.01 && evalQuality > 0.75) {
    vec3 T_viewR = snellRefractDir(N, V, nR);
    vec3 T_viewB = snellRefractDir(N, V, nB);
    float tanTtR = length(T_viewR.xy) / max(0.30, -T_viewR.z);
    float tanTtG = length(T_viewIn.xy) / max(0.30, -T_viewIn.z);
    float tanTtB = length(T_viewB.xy) / max(0.30, -T_viewB.z);
    vec2 ghostOffR = -n2 * (1.75 * slabH * tanTtR) + latCaPx * 0.60;
    vec2 ghostOffG = -n2 * (1.75 * slabH * tanTtG);
    vec2 ghostOffB = -n2 * (1.75 * slabH * tanTtB) - latCaPx * 0.60;
    vec3 ghostSub = vec3(
      evalHeaderSubstrateLinear(sampleR + ghostOffR).r,
      evalHeaderSubstrateLinear(sampleAt + ghostOffG).g,
      evalHeaderSubstrateLinear(sampleB + ghostOffB).b
    );
    secondSurfaceGhost = (ghostSub * mix(0.22, 0.13, lightSub) * ghostGain * bevelDepthShade)
        * beerGhost * F_internal * inBevel * (1.0 - 0.45 * uMatteAmt);
  }

  vec3 headerGlowLin = toLinear(clamp(uHeaderGlow * 1.8, 0.0, 1.0));
  vec3 warmAmberCaustic = vec3(1.22, 0.86, 0.42) * uLightColor;
  float caustShift = 0.14 * dispScale;
  float cBandR = exp(-((eDp - (0.84 - caustShift)) * (eDp - (0.84 - caustShift))) / 0.56);
  float cBandG = exp(-((eDp - 0.84) * (eDp - 0.84)) / 0.56);
  float cBandB = exp(-((eDp - (0.84 + caustShift)) * (eDp - (0.84 + caustShift))) / 0.56);
  vec3 outerCausticRgb = vec3(cBandR, cBandG, cBandB);
  float pipedTirBase = inBevel * pow(max(0.0001, sideOpp), 1.65) * (0.30 + 0.70 * F_internal) * (1.0 - 0.40 * uMatteAmt);
  vec3 pipedCaustic = mix(headerGlowLin * 1.25, warmAmberCaustic, 0.62 * flopStrength + 0.35 * wearAmt) * outerCausticRgb * pipedTirBase * causticGain * mix(0.76, 0.48, lightSub);
  vec3 tirSpark = inBevel * F_internal * (0.15 + 0.85 * sideLit) * silkySheen * flakeDensity * uSparkleAmt * flakeAmt * mix(0.88, 0.28, lightSub) * (1.0 - 0.50 * uMatteAmt)
      * mix(headerGlowLin, warmAmberCaustic, 0.55) * 0.58;

  vec3 internalRadiance = secondSurfaceGhost + pipedCaustic + tirSpark;

  // --- 9. FRONT-SURFACE REFLECTIONS ---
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

  float subReflMod = mix(1.0, 1.12, clearcoatW * wearAmt)
      * mix(1.0, 0.72, seleniumAmt * (1.0 - inBevel))
      * mix(1.0, 0.82, patinaAmt * (1.0 - inBevel))
      * mix(0.48, 1.0, inBevel);
  vec3 envRefl = envRad * F_enter * subReflMod * mix(1.0, mix(0.76, 0.64, inBevel), lightSub);
  float comaWing = ggxComa * inBevel * tBevel * abs(n2.x) * (1.0 - 0.55 * uMatteAmt);
  vec3 sideInPlaneSpec = (vec3(1.64, 1.54, 1.38) * uLightColor) * (ggxSide * (0.03 + 0.97 * inBevel * edgeTravel) + comaWing * 0.20)
      * mix(1.0, 0.72, lightSub);

  float arrisDistDp = abs(eDp - bevelDp);
  float arrisWidth = mix(0.36, 0.14, chamferSharp);
  float arrisSpecBand = exp(-(arrisDistDp * arrisDistDp) / max(0.05, arrisWidth * (1.0 + 3.0 * uMatteAmt)));
  vec3 arrisCreaseGlint = (vec3(2.08, 1.98, 1.80) * uLightColor) * arrisSpecBand * pow(max(0.0001, sideLit), 1.35)
      * F_enter * (1.0 - 0.68 * uMatteAmt) * mix(1.0, 0.76, lightSub) * mix(0.55, 1.0, chamferSharp);

  vec3 paperBounceRefl = creamPaperLin * (ggxBounce * 0.04 + 0.09 * bottomFacing * inBevel * tBevel * tBevel * F_enter.g)
      * smoothstep(0.20, 0.90, n2.y) * mix(1.0, 0.65, lightSub);
  vec3 satinSheen = frostWeight * (vec3(0.24, 0.22, 0.19) * uLightColor) * (0.10 + 0.90 * sideLit * edgeTravel) * mix(0.82, 0.48, lightSub);

  float ggxRimGlass = cookTorranceGGX(N, V, Lrim, max(0.06, surfRough), nG);
  vec3 rimBevelSpec = vec3(0.92, 0.98, 1.10) * ggxRimGlass * (0.02 + 0.74 * inBevel * (0.35 + 0.65 * sideOpp)) * mix(1.0, 0.72, lightSub);
  float ggxOverheadGlass = cookTorranceGGX(N, V, L_ovSub, max(0.26, surfRough + 0.16), nG);
  vec3 overheadLobbyRefl = vec3(1.02, 0.97, 0.90) * ggxOverheadGlass * (0.004 + 0.04 * inBevel) * mix(1.0, 0.68, lightSub);

  vec3 surfaceReflection = envRefl + sideInPlaneSpec * 1.18 + rimBevelSpec + arrisCreaseGlint + paperBounceRefl + satinSheen + overheadLobbyRefl;

  // --- 10. EDGE DIFFRACTION & OUTER POLISHED ARRIS ---
  float coherence = exp(-surfRough * surfRough * 7.5);
  float diffEnv = smoothstep(2.1, 0.16, eDp) * (0.12 + 0.88 * sideLit) * coherence;
  float fR = max(0.0, exp(-eDp * 0.72) * cos(eDp * 1.48 - 0.55)) * diffEnv;
  float fG = max(0.0, exp(-eDp * 0.73) * cos(eDp * 1.56 - 0.55)) * diffEnv;
  float fB = max(0.0, exp(-eDp * 0.75) * cos(eDp * 1.66 - 0.55)) * diffEnv;
  vec3 diffractionRad = vec3(fR, fG, fB) * F_enter * mix(0.08, 0.04, lightSub);

  float outerArris = smoothstep(mix(0.56, 0.92, max(uMatteAmt, 1.0 - chamferSharp)), 0.04, eDp);
  float arrisDir = clamp((0.96 * pow(max(0.0001, sideLit), 1.25) + 0.06) * edgeTravel, 0.0, 1.35);
  float lowerArrisBounce = smoothstep(0.35, 0.96, n2.y) * 0.14;
  vec3 outerArrisRad = (vec3(1.58, 1.44, 1.22) * arrisDir + creamPaperLin * lowerArrisBounce)
      * outerArris * F_enter * mix(0.95, 0.58, uMatteAmt);

  // On non-tactile views (Rolls/Lab/Gallery), keep a crisp whisper-quiet rim instead of heavy bevel optics
  float opticPresence = mix(0.24, 1.0, tactileAmt);
  vec3 totalLinear = max(
    vec3(0.0),
    transmittedRadiance
      + (internalRadiance * 0.38 + surfaceReflection * 0.56 + diffractionRad * 0.45 + outerArrisRad * 0.72) * opticPresence
  );
  vec3 finalSrgb = clamp(toSrgb(opticalToneMap(totalLinear)), 0.0, 1.0);

  gl_FragColor = vec4(finalSrgb, outerAlpha);
}
`;

function createSolidTexture(
  gl: WebGLRenderingContext,
  r: number,
  g: number,
  b: number,
): WebGLTexture | null {
  const tex = gl.createTexture();
  if (!tex) return null;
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

export const HeaderGlass: React.FC<HeaderGlassProps> = ({
  theme,
  cameraName,
  tactileSurface = true,
  materialComposition,
  chamferFinish,
  glassMaterial,
  topFaceReflection,
  tiltReflections,
  arCoatingEnabled,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(true);

  const isLightweight = theme.id === 'field_draft';
  const targetComp =
    materialComposition ??
    resolveMaterialComposition(theme, {
      glassMaterial,
      chamferFinish,
      arCoatingEnabled,
      topFaceReflection,
    });
  const coveringSpec = resolveCameraCovering(theme, cameraName);

  // Top panel is ALWAYS modelled after the actual camera's authentic rubber or leatherette wrap
  // across all tabs on camera editions so it never flips between metal and leatherette.
  const alwaysCovering = theme.id.startsWith('auto_') || tactileSurface;
  const targetCompRef = useRef(targetComp);
  void tiltReflections;
  const fidelityRef = useRef(resolveEvaluationFidelity(isLightweight));
  const coveringRef = useRef(coveringSpec);
  const tactileTargetRef = useRef(alwaysCovering ? 1.0 : 0.0);
  targetCompRef.current = targetComp;
  fidelityRef.current = resolveEvaluationFidelity(isLightweight);
  coveringRef.current = coveringSpec;
  tactileTargetRef.current = alwaysCovering ? 1.0 : 0.0;

  useEffect(() => {
    if (isLightweight) {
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
      pigmentTex: gl.getUniformLocation(prog, 'uPigmentTex'),
      bounds: gl.getUniformLocation(prog, 'uBounds'),
      pxPerDp: gl.getUniformLocation(prog, 'uPxPerDp'),
      headerRgb: gl.getUniformLocation(prog, 'uHeaderRgb'),
      headerGlow: gl.getUniformLocation(prog, 'uHeaderGlow'),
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
      optN: gl.getUniformLocation(prog, 'uOptN'),
      optK: gl.getUniformLocation(prog, 'uOptK'),
      finish: gl.getUniformLocation(prog, 'uFinish'),
      microA: gl.getUniformLocation(prog, 'uMicroA'),
      microB: gl.getUniformLocation(prog, 'uMicroB'),
      coating: gl.getUniformLocation(prog, 'uCoating'),
      geom: gl.getUniformLocation(prog, 'uGeom'),
      pigmentTint: gl.getUniformLocation(prog, 'uPigmentTint'),
      pigmentMeta: gl.getUniformLocation(prog, 'uPigmentMeta'),
      ageing: gl.getUniformLocation(prog, 'uAgeing'),
      coveringRgb: gl.getUniformLocation(prog, 'uCoveringRgb'),
      coveringMeta: gl.getUniformLocation(prog, 'uCoveringMeta'),
      tactileMeta: gl.getUniformLocation(prog, 'uTactileMeta'),
    };

    const silverTex = createSolidTexture(gl, 212, 216, 216);
    const enamelTex = createSolidTexture(gl, 150, 150, 150);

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
    loadImgTexture('/textures/silver_metal.png', silverTex);
    loadImgTexture('/textures/oxblood_pigment.png', enamelTex);

    const releaseTilt = tiltSensorHub.acquire();

    let rafId = 0;
    let lastTs = performance.now();
    let currentComp: CameraMaterialComposition | null = null;
    let curTactile = tactileTargetRef.current;
    const initCovRgb = hexToRgb(coveringRef.current.coveringHex);
    const curCov = {
      r: initCovRgb[0] / 255,
      g: initCovRgb[1] / 255,
      b: initCovRgb[2] / 255,
      isRubber: coveringRef.current.isRubber ? 1.0 : 0.0,
      pebbleScale: coveringRef.current.pebbleScale,
      hideStretch: coveringRef.current.hideStretch,
      ribAmount: coveringRef.current.ribAmount,
      gloss: coveringRef.current.gloss,
    };

    const render = (ts: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      lastTs = ts;
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.max(2, Math.round(rect.width * dpr));
      const targetH = Math.max(2, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      // Top surface always responds to tilt & studio/overhead lighting even if bottom dock reflections are toggled off
      const t = tiltSensorHub.read(ts, true);

      // Continuously morph all 7 physical material layers (~760ms physical transformation)
      currentComp = stepCompositionMorph(currentComp, targetCompRef.current, dt, 4.0);
      const comp = currentComp;
      const packed = packMaterialForGpu(comp.header, fidelityRef.current);

      // Sync DOM corner fillet smoothly with the SDF fillet radius
      const radiusCss = `${packed.geom[2].toFixed(2)}px`;
      if (container.style.borderRadius !== radiusCss) {
        container.style.borderRadius = radiusCss;
        canvas.style.borderRadius = radiusCss;
      }

      const [hr, hg, hb] = comp.headerRgb;
      const glowR = Math.min(1, hr * 0.72 + 0.24);
      const glowG = Math.min(1, hg * 0.62 + 0.16);
      const glowB = Math.min(1, hb * 0.45 + 0.08);
      const useMetallicBaseTex = packed.pigmentMeta[3] >= 0.5;

      gl.viewport(0, 0, targetW, targetH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, useMetallicBaseTex ? silverTex : enamelTex);
      gl.uniform1i(uLoc.pigmentTex, 0);

      gl.uniform2f(uLoc.bounds, targetW, targetH);
      gl.uniform1f(uLoc.pxPerDp, dpr);
      gl.uniform3f(uLoc.headerRgb, hr, hg, hb);
      gl.uniform3f(uLoc.headerGlow, glowR, glowG, glowB);
      gl.uniform1f(uLoc.reflMoveAmt, 1.0);
      gl.uniform1f(uLoc.matteAmt, comp.glass.chamferMatte);
      gl.uniform1f(uLoc.sparkleAmt, 1.0);
      gl.uniform2f(uLoc.tilt, t.x, t.y);
      gl.uniform3f(uLoc.glassIor, comp.glass.iorRgb[0], comp.glass.iorRgb[1], comp.glass.iorRgb[2]);
      gl.uniform3f(uLoc.glassSigma, comp.glass.sigmaRgb[0], comp.glass.sigmaRgb[1], comp.glass.sigmaRgb[2]);
      gl.uniform1f(uLoc.topReflAmt, comp.glass.topFaceReflection);
      gl.uniform1f(uLoc.arCoatAmt, comp.glass.arCoatingAmount);
      gl.uniform3f(uLoc.lightColor, comp.lighting.color[0], comp.lighting.color[1], comp.lighting.color[2]);
      gl.uniform3f(uLoc.lightDir, FIXED_UI_LIGHT_DIR[0], FIXED_UI_LIGHT_DIR[1], FIXED_UI_LIGHT_DIR[2]);
      gl.uniform1f(uLoc.envContrast, comp.lighting.envContrast);

      gl.uniform3f(uLoc.optN, packed.optN[0], packed.optN[1], packed.optN[2]);
      gl.uniform3f(uLoc.optK, packed.optK[0], packed.optK[1], packed.optK[2]);
      gl.uniform4f(uLoc.finish, packed.finish[0], packed.finish[1], packed.finish[2], packed.finish[3]);
      gl.uniform4f(uLoc.microA, packed.microA[0], packed.microA[1], packed.microA[2], packed.microA[3]);
      gl.uniform4f(uLoc.microB, packed.microB[0], packed.microB[1], packed.microB[2], packed.microB[3]);
      gl.uniform4f(uLoc.coating, packed.coating[0], packed.coating[1], packed.coating[2], packed.coating[3]);
      gl.uniform4f(uLoc.geom, packed.geom[0], packed.geom[1], packed.geom[2], packed.geom[3]);
      gl.uniform3f(uLoc.pigmentTint, packed.pigmentTint[0], packed.pigmentTint[1], packed.pigmentTint[2]);
      gl.uniform4f(uLoc.pigmentMeta, packed.pigmentMeta[0], packed.pigmentMeta[1], packed.pigmentMeta[2], packed.pigmentMeta[3]);
      const covTarget = coveringRef.current;
      const covRgb = hexToRgb(covTarget.coveringHex);
      const covAlpha = 1 - Math.exp(-dt * 6.5);
      curTactile += (tactileTargetRef.current - curTactile) * covAlpha;
      curCov.r += (covRgb[0] / 255 - curCov.r) * covAlpha;
      curCov.g += (covRgb[1] / 255 - curCov.g) * covAlpha;
      curCov.b += (covRgb[2] / 255 - curCov.b) * covAlpha;
      curCov.isRubber += ((covTarget.isRubber ? 1.0 : 0.0) - curCov.isRubber) * covAlpha;
      curCov.pebbleScale += (covTarget.pebbleScale - curCov.pebbleScale) * covAlpha;
      curCov.hideStretch += (covTarget.hideStretch - curCov.hideStretch) * covAlpha;
      curCov.ribAmount += (covTarget.ribAmount - curCov.ribAmount) * covAlpha;
      curCov.gloss += (covTarget.gloss - curCov.gloss) * covAlpha;

      gl.uniform4f(uLoc.ageing, packed.ageing[0], packed.ageing[1], packed.ageing[2], packed.ageing[3]);
      gl.uniform3f(uLoc.coveringRgb, curCov.r, curCov.g, curCov.b);
      gl.uniform4f(uLoc.coveringMeta, curCov.isRubber, curCov.pebbleScale, curCov.hideStretch, curCov.ribAmount);
      gl.uniform2f(uLoc.tactileMeta, curTactile, curCov.gloss);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      releaseTilt();
      if (silverTex) gl.deleteTexture(silverTex);
      if (enamelTex) gl.deleteTexture(enamelTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isLightweight]);

  return (
    <header className="sticky top-0 z-30 px-3 sm:px-5 pt-2.5 pb-1 pointer-events-none">
      <div
        ref={containerRef}
        className="relative max-w-5xl mx-auto overflow-hidden pointer-events-auto"
        style={{
          borderRadius: 'var(--rb-header-radius, 20px)',
          color: alwaysCovering && !isLightweight ? 'var(--rb-header-ink-tactile, #F7F5EE)' : 'var(--rb-header-ink)',
          border: isLightweight || !alwaysCovering ? '1px solid var(--rb-border)' : undefined,
          boxShadow: isLightweight || !alwaysCovering
            ? '0 2px 8px rgba(18, 22, 26, 0.08)'
            : glassMaterial === 'float'
              ? '0 1px 2px rgba(24,18,16,0.22), 4px 8px 18px -8px rgba(24,18,16,0.34), 2px 5px 10px -4px rgba(34,128,98,0.20)'
              : glassMaterial === 'flint'
                ? '0 1px 2px rgba(24,18,16,0.22), 4px 8px 18px -8px rgba(24,18,16,0.34), 2px 5px 10px -4px rgba(212,170,104,0.18)'
                : '0 1px 2px rgba(24,18,16,0.22), 4px 8px 18px -8px rgba(24,18,16,0.32), 2px 4px 8px -4px rgba(244,248,252,0.18)',
          backgroundColor: webglReady && !isLightweight
            ? 'transparent'
            : alwaysCovering
              ? coveringSpec.coveringHex
              : 'var(--rb-header)',
        }}
      >
        {!isLightweight && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{ borderRadius: 'var(--rb-header-radius, 20px)' }}
          />
        )}
        <div className="relative z-10">{children}</div>
      </div>
    </header>
  );
};
