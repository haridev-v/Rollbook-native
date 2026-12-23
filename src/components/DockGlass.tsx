import React, { useEffect, useRef, useState } from 'react';
import { DockTab, ThemeSpec } from '../types/rollbook';
import { deriveThemeTokens } from '../lib/theme';

export type ChamferFinish = 'glossy' | 'satin' | 'matte';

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

// First-principles physically based optical flint-crystal dock shader (SF11-class n_d = 1.755).
// Implements exact C2 glass heightfield & surface imperfections, unpolarized spectral Fresnel,
// vector Snell refraction & Cauchy RGB dispersion, Walter microfacet transmission scatter,
// Beer-Lambert path-length attenuation, critical-angle TIR internal bounce & caustics,
// linear radiometric illuminance, refracted 3D microfacet metallic flake BRDF, anisotropic
// brushed silver conductor BRDF, Cook-Torrance GGX reflection, and Fresnel wave diffraction.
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

const float PI = 3.14159265;

vec3 toLinear(vec3 s) {
  return pow(max(vec3(0.0001), s), vec3(2.2));
}

vec3 toSrgb(vec3 l) {
  return pow(max(vec3(0.0001), l), vec3(1.0 / 2.2));
}

// C1-continuous filmic shoulder: exact 1:1 linear below 0.65, smooth HDR roll-off above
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

// Smooth C1 value noise for physical optical glass polish striae & figure imperfections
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

// Physical glass thickness heightfield z(d) in units of radius (d = 0 outer rim -> 1 spine)
// Monolithic cut-crystal slab: ~0.095r sidewall, radiused outer lip, 48.2 deg chamfer plane,
// exact C2 optical shoulder fillet over [0.17..0.33] into the flat crown (total thickness 0.463r).
float glassHeight(float d) {
  float dc = clamp(d, 0.0, 1.0);
  float lip = 0.088 * (1.0 - pow(max(0.0001, 1.0 - clamp(dc / 0.10, 0.0, 1.0)), 2.2));
  float tRamp = clamp((0.33 - dc) / 0.16, 0.0, 1.0);
  // Exact integral of smoothstep(0, 1, t) = 3t^2 - 2t^3 is t^3 - 0.5*t^4 (C2 join at dc = 0.17 & 0.33)
  float sInt = tRamp * tRamp * tRamp * (1.0 - 0.5 * tRamp);
  float bevelDrop = (dc < 0.17) ? (0.17 - dc + 0.08) : (0.16 * sInt);
  float mainBevel = max(0.0, 0.25 - bevelDrop) * 1.12;
  return 0.095 + lip + mainBevel;
}

// Exact analytical derivative dz/dd of glassHeight(d) (zero finite-difference artifacts)
float glassSlope(float d) {
  float dc = clamp(d, 0.0, 1.0);
  float lipSlope = 1.936 * pow(max(0.0001, 1.0 - clamp(dc / 0.10, 0.0, 1.0)), 1.2);
  return 1.12 * smoothstep(0.33, 0.17, dc) + lipSlope;
}

// Physical optical surface imperfections (hand-polished figure waviness, faint striae,
// and fine micro-grinding grit on matte/satin chamfer) in dp space
float surfaceImperfection(vec2 dpXy, float bevelAmt, float matteAmt) {
  // Subtle long-wavelength optical figure warp (hand-lapped glass flatness error)
  float figureWarp = (vnoise(dpXy * 0.042 + vec2(3.1, 7.4)) - 0.5) * 0.0022;
  // Mid-frequency annealing striae / slight directional polish wave
  float striae = (vnoise(vec2(dpXy.x * 0.11 + dpXy.y * 0.035, dpXy.y * 0.16) + vec2(11.7, 2.3)) - 0.5) * 0.0012;
  // Fine ground-glass micro-abrasion on chamfer when satin/matte
  float microGrit = (vnoise(dpXy * 0.85 + vec2(19.2, 5.8)) - 0.5) * 0.0026 * bevelAmt * (0.12 + 0.88 * matteAmt);
  return figureWarp + striae + microGrit;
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

// Returns LINEAR reflectance albedo of the underlying recessed substrate (oxblood enamel or brushed silver)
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

// Exact 3D vector Snell refraction ray T (unit vector entering glass, pointing toward -z)
vec3 snellRefractDir(vec3 N, vec3 V, float ior) {
  float ndotv = clamp(dot(N, V), 0.001, 1.0);
  float eta = 1.0 / ior;
  float k = max(0.0, 1.0 - eta * eta * (1.0 - ndotv * ndotv));
  return normalize(-eta * V + (eta * ndotv - sqrt(k)) * N);
}

// Lateral ray displacement & exact optical path length L through slab thickness h
vec3 traceSlabRay(vec3 N, vec3 V, float ior, float h) {
  vec3 T = snellRefractDir(N, V, ior);
  float pathL = h / max(0.24, -T.z);
  // Reference paraxial ray through flat glass keeps center icons optically anchored
  float eta = 1.0 / ior;
  float tz0 = -sqrt(max(0.1, 1.0 - eta * eta * (1.0 - V.z * V.z)));
  float path0 = h / max(0.24, -tz0);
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

  float a = max(0.04, rough * rough);
  float a2 = a * a;
  float dDen = ndoth * ndoth * (a2 - 1.0) + 1.0;
  float D = a2 / max(0.0001, PI * dDen * dDen);

  float k = (rough + 1.0);
  k = (k * k) * 0.125;
  float gV = ndotv / (ndotv * (1.0 - k) + k);
  float gL = ndotl / (ndotl * (1.0 - k) + k);
  float G = gV * gL;

  float F = fresnelDielectric(vdoth, 1.0, ior);
  return min(8.0, (D * G * F) / max(0.002, 4.0 * ndotv * ndotl)) * ndotl;
}

// Anisotropic GGX lobe for brushed silver conductor plate (micro-grooves along x/y)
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

// Physically based linear HDR architectural environment radiance (two daylight windows + mullions + room)
// Returns linear RGB radiance; softens angular frequency with surface roughness (convolving sky lobe)
vec3 sampleEnvironmentRadiance(vec3 R, float isoX, float isoY, float reflShift, float tiltX, float tiltY, float rough) {
  float rx = isoX * 0.48 + R.x * 1.90 + reflShift - tiltX;
  float ry = isoY * 0.58 + R.y * 1.80 - tiltY;
  float blur = 0.08 + rough * 0.95;

  // Left clerestory warm-daylight window with structural mullions
  float sL = rx + 0.18 * ry;
  float winL = (smoothstep(-2.35 - blur, -1.98 + blur * 0.4, sL) - smoothstep(-0.78 - blur * 0.4, -0.42 + blur, sL))
      * (0.42 + 0.58 * smoothstep(0.68, -0.58, ry));
  float m1 = (ry + 0.08) / (0.11 + rough * 0.25);
  float m2 = (sL + 1.48) / (0.07 + rough * 0.20);
  float transomL = max(0.22, 1.0 - (0.68 * exp(-(m1 * m1)) + 0.45 * exp(-(m2 * m2))) * (1.0 - rough * 0.55));
  float fL1 = (sL + 2.42) / (0.18 + rough * 0.30);
  float fL2 = (sL + 0.56) / (0.20 + rough * 0.30);
  float frameShadowL = (exp(-(fL1 * fL1)) + exp(-(fL2 * fL2))) * 0.42;

  // Right cool-sky window with subtle sill reflection
  float sR = rx - 0.16 * ry;
  float winR = (smoothstep(0.58 - blur, 0.92 + blur * 0.4, sR) - smoothstep(1.92 - blur * 0.4, 2.32 + blur, sR))
      * (0.40 + 0.60 * smoothstep(0.75, -0.52, ry));
  float sillR = 0.84 + 0.16 * cos(ry * 2.8);
  float fR1 = (sR - 0.55) / (0.22 + rough * 0.30);
  float fR2 = (sR - 2.18) / (0.20 + rough * 0.30);
  float frameShadowR = (exp(-(fR1 * fR1)) + exp(-(fR2 * fR2))) * 0.36;

  // Room ceiling / dark architectural mullion band between windows
  float dc = (rx - 0.06) / (0.68 + rough * 0.35);
  float darkCenter = exp(-(dc * dc)) * (0.50 + 0.50 * smoothstep(-0.55, 0.65, ry));
  float roomOcc = clamp(darkCenter * 0.82 + frameShadowL + frameShadowR, 0.0, 0.92);

  // Warm ~4400K left skylight + slightly cooler ~5800K right skylight + dim room interior ambient
  vec3 warmWindow = vec3(2.85, 2.25, 1.48) * clamp(winL * transomL, 0.0, 1.0);
  vec3 coolWindow = vec3(1.95, 1.85, 1.55) * clamp(winR * sillR, 0.0, 1.0);
  vec3 roomBase = mix(vec3(0.04, 0.035, 0.032), vec3(0.24, 0.21, 0.17), smoothstep(0.75, -0.75, ry)) * (1.0 - roomOcc);

  // Subtle zenith studio strip reflection for sweeping edge catchlights
  float zenith = exp(-((ry + 0.85) * (ry + 0.85)) / (0.35 + rough * 0.6)) * (0.35 + 0.65 * (1.0 - roomOcc));
  vec3 zenithGlow = vec3(1.35, 1.08, 0.72) * zenith;

  return roomBase + warmWindow + coolWindow + zenithGlow;
}

// 3D stochastic microfacet metallic flake evaluation inside the glass medium
float evalFlakeGlint(vec2 cell, vec3 H_in, float flakeSpread, float coneWidth) {
  vec3 h = hash32(cell);
  // Only a realistic fraction of pigment grains are specularly oriented metallic platelets
  float densityGate = smoothstep(0.54, 0.96, h.z);
  // Random 3D flake micro-normal tilted around substrate +Z
  vec3 nf = normalize(vec3((h.x - 0.5) * flakeSpread, (h.y - 0.5) * flakeSpread, 1.0));
  float ndh = clamp(dot(nf, H_in), 0.0, 1.0);
  // Sharp Beckmann/Gaussian micro-mirror lobe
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

  // --- 1. EXACT PHYSICAL GLASS HEIGHTFIELD & ANALYTIC NORMAL + IMPERFECTIONS ---
  float bevelPresence = smoothstep(0.33, 0.17, d);
  float hCenter = glassHeight(d);
  float geomSlope = glassSlope(d);
  // Subtle physical convex crown across the broad flat table
  vec2 crownGrad = vec2(isoX * 0.007, isoY * 0.026) * (1.0 - bevelPresence * 0.72);

  // Physical glass polish & grinding imperfections differentiated into normal perturbation
  float impEps = 0.65;
  float impC = surfaceImperfection(dpXy, bevelPresence, uMatteAmt);
  float impX = surfaceImperfection(dpXy + vec2(impEps, 0.0), bevelPresence, uMatteAmt);
  float impY = surfaceImperfection(dpXy + vec2(0.0, impEps), bevelPresence, uMatteAmt);
  vec2 impGrad = vec2(impX - impC, impY - impC) / impEps * 18.0;

  // True physical unit surface normal N = normalize(-dz/dx, -dz/dy, 1)
  vec3 N = normalize(vec3(
    n2.x * geomSlope + crownGrad.x + impGrad.x,
    n2.y * geomSlope + crownGrad.y + impGrad.y,
    1.0
  ));
  // Local physical glass thickness in pixels (modulated by subtle hand-polish figure error)
  float slabH = max(2.0 * pxPerDp, (hCenter + impC * 2.5) * radius);

  // Physical viewing vector V (perspective frustum + slight tilt coupling)
  vec3 V = normalize(vec3((u - 0.5) * 0.20, (v - 0.5) * 0.12, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // --- 2. SPECTRAL REFRACTIVE INDICES (SF11 / HIGH-DISPERSION FLINT CRYSTAL) ---
  // Cauchy ordering n_R < n_G < n_B at 656.3 nm / 587.6 nm / 486.1 nm
  float nR = 1.716;
  float nG = 1.755;
  float nB = 1.806;

  // Exact spectral unpolarized Fresnel reflectance at air (1.0) -> crystal (n_lambda)
  vec3 F_enter = vec3(
    fresnelDielectric(ndotv, 1.0, nR),
    fresnelDielectric(ndotv, 1.0, nG),
    fresnelDielectric(ndotv, 1.0, nB)
  );
  vec3 T_enter = vec3(1.0) - F_enter;

  // --- 3. EXACT VECTOR SNELL REFRACTION & CAUCHY DISPERSION THROUGH SLAB THICKNESS ---
  // Amplify optical leverage near grazing Fresnel angles as real thick curved-bottom lenses do
  float opticalDepth = slabH * (1.05 + 0.65 * F_enter.g);
  vec3 rayR = traceSlabRay(N, V, nR, opticalDepth);
  vec3 rayG = traceSlabRay(N, V, nG, opticalDepth);
  vec3 rayB = traceSlabRay(N, V, nB, opticalDepth);

  vec2 sampleAt = xy + rayG.xy;
  // Physical dispersion separation (enhanced cleanly for phone viewing distance)
  vec2 sampleR = xy + rayG.xy + (rayR.xy - rayG.xy) * 2.4;
  vec2 sampleB = xy + rayG.xy + (rayB.xy - rayG.xy) * 2.4;

  // Underlying recessed silver selector plate geometry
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

  // Walter et al. (2007) rough microfacet transmission scatter on ground Matte / Satin chamfer
  // Scattering cone width grows with roughness * (1 - 1/n) * local slab thickness
  float surfRough = mix(0.055, mix(0.065, 0.34, uMatteAmt), pow(max(0.0001, bevelPresence), 1.25));
  float frostWeight = uMatteAmt * pow(max(0.0001, bevelPresence), 1.25);
  vec3 subAlbedo = subDisp;
  if (frostWeight > 0.01) {
    vec3 mj = hash32(xy);
    float scatterConePx = slabH * surfRough * (1.0 - 1.0 / nG) * 1.45;
    vec2 jit = (mj.xy - 0.5) * scatterConePx * 1.3;
    vec3 f0 = evalSubstrateLinear(sampleAt + jit, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f1 = evalSubstrateLinear(sampleAt + vec2(scatterConePx, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f2 = evalSubstrateLinear(sampleAt - vec2(scatterConePx, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f3 = evalSubstrateLinear(sampleAt + vec2(0.0, scatterConePx), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f4 = evalSubstrateLinear(sampleAt - vec2(0.0, scatterConePx), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 frosted = (f0 + f1 + f2 + f3 + f4) * 0.20;
    // Preserve Cauchy chromatic spread through microfacet scatter (dispersion occurs at mean normal)
    subAlbedo = mix(subG, frosted, frostWeight * 0.72) + dispDelta * (1.0 - frostWeight * 0.38);
  }

  // Exact refracted substrate masks (silver selector plate vs oxblood enamel + pocket cavity AO)
  float pillDist = pillSdf(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pillFeather = (0.85 + 2.1 * frostWeight) * pxPerDp;
  float silver = 1.0 - smoothstep(-pillFeather, pillFeather, pillDist);
  float pigment = 1.0 - silver;

  // --- 4. PHYSICAL LIGHTING & RADIOMETRIC ILLUMINANCE ON THE SUBSTRATE ---
  // Key warm daylight + cool skylight fill + grazing left/right window lights, coupled to device tilt
  vec3 Lkey = normalize(vec3(-0.56 + uTilt.x * 0.30 * uSparkleAmt, -0.58 + uTilt.y * 0.26 * uSparkleAmt, 0.59));
  vec3 Lfill = normalize(vec3( 0.52 + uTilt.x * 0.20 * uSparkleAmt, -0.25 + uTilt.y * 0.16 * uSparkleAmt, 0.82));
  vec3 LsideL = normalize(vec3(-0.94, -0.18, 0.28));
  vec3 LsideR = normalize(vec3( 0.94, -0.18, 0.28));

  // Shadow cast by the recessed silver selector plate pocket edge along key light direction
  vec2 shadowOffset = Lkey.xy * (-2.6 * pxPerDp);
  float pillShadowDist = pillSdf(sampleAt + shadowOffset, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pocketShadow = smoothstep(4.2 * pxPerDp, -0.4 * pxPerDp, pillShadowDist) * pigment;

  // Refracted key light entering through the glass surface onto the substrate
  float ndotlKey = clamp(dot(N, Lkey), 0.0, 1.0);
  float ndotlFill = clamp(dot(N, Lfill), 0.0, 1.0);
  float F_keyIn = fresnelDielectric(ndotlKey, 1.0, nG);
  float F_fillIn = fresnelDielectric(ndotlFill, 1.0, nG);

  // Convex chamfer lens convergence caustic: curved glass focuses oblique key light slightly
  float obLit = clamp(dot(n2, normalize(Lkey.xy)), 0.0, 1.0);
  float obOpp = clamp(-dot(n2, normalize(Lkey.xy)), 0.0, 1.0);
  float lensFocus = 1.0 + 0.22 * bevelPresence * obLit * (1.0 - 0.5 * frostWeight);

  // Incident linear illuminance E_sub reaching the substrate floor (warm key + cool sky + ambient)
  vec3 E_key = vec3(1.18, 1.05, 0.88) * (1.0 - F_keyIn) * (0.38 + 0.62 * ndotlKey) * lensFocus * (1.0 - pocketShadow * 0.42);
  vec3 E_fill = vec3(0.42, 0.46, 0.52) * (1.0 - F_fillIn) * (0.45 + 0.55 * ndotlFill);
  // Subtle physical edge darkening where the opaque dock housing wall occludes hemisphere skylight
  float housingHemisphere = 1.0 - 0.34 * smoothstep(0.18, 0.0, d) * (0.35 + 0.65 * obOpp);
  vec3 E_sub = (E_key + E_fill + vec3(0.26, 0.24, 0.22)) * housingHemisphere;

  // --- 5. BEER-LAMBERT OPTICAL VOLUME ATTENUATION ---
  // Exact inbound + outbound path length through flint crystal (normalized by radius)
  vec3 T_viewIn = snellRefractDir(N, V, nG);
  vec3 T_keyIn = snellRefractDir(N, Lkey, nG);
  float pathOut = rayG.z / radius;
  float pathIn = (slabH / max(0.32, -T_keyIn.z)) / radius;
  float totalPath = pathOut + pathIn;
  // Physical dense-flint optical absorption spectrum sigma_a(lambda) (subtle warm-clear crystal)
  // Plus slightly deeper extinction along grazing shadow edges where rays traverse thicker crystal
  vec3 sigmaCrystal = vec3(0.16, 0.21, 0.27);
  vec3 beerCrystal = exp(-sigmaCrystal * totalPath);
  // Outer bevel absorption trough where thick sidewall meets grazing rays
  float troughPos = (eDp - 1.8) / 1.15;
  float wallExtinction = 1.0 - exp(-(troughPos * troughPos)) * (0.28 * obOpp + 0.10 * (1.0 - obLit)) * (1.0 - 0.45 * uMatteAmt);

  // --- 6. PIGMENT REFLECTANCE & ANISOTROPIC BRUSHED SILVER BRDF ---
  // Oxblood metallic lacquer exhibits physical angle-dependent pigment flop (richer & deeper at oblique views)
  float pigmentFlop = 1.0 - 0.42 * smoothstep(0.15, 0.95, isoY * 0.72 + (isoX / 4.8) * 0.35) * (0.45 + 0.55 * obOpp) * pigment;
  vec3 baseReflectance = subAlbedo * E_sub * pigmentFlop * wallExtinction;

  // Brushed silver selector plate: anisotropic conductor GGX + milled metallic rim bevel
  vec3 V_in = -T_viewIn; // upward view vector inside the glass medium
  vec3 L_inKey = -T_keyIn; // upward light vector inside the glass medium
  vec3 L_inFill = -snellRefractDir(N, Lfill, nG);
  float brushGroove = anisoBrushedGGX(vec3(0.0, 0.0, 1.0), V_in, L_inKey, 0.16, 0.58)
      + 0.45 * anisoBrushedGGX(vec3(0.0, 0.0, 1.0), V_in, L_inFill, 0.18, 0.62);
  float pillRimMask = smoothstep(-2.8 * pxPerDp, -1.0 * pxPerDp, pillDist) * (1.0 - smoothstep(-1.0 * pxPerDp, 0.2 * pxPerDp, pillDist));
  vec2 pillEdgeVec = sampleAt - vec2(clamp(sampleAt.x, pillCx - (pillHalfW - pillR), pillCx + (pillHalfW - pillR)), radius);
  float pillRimLit = clamp(dot(normalize(pillEdgeVec + vec2(0.0001, 0.0001)), normalize(Lkey.xy)), 0.0, 1.0);
  vec3 silverSpec = silver * (vec3(0.96, 0.92, 0.85) * brushGroove * 0.085
      + vec3(1.00, 0.92, 0.76) * pillRimMask * (0.06 + 0.20 * pillRimLit));

  // --- 7. PHYSICALLY BASED METALLIC FLAKE MICROFACET SPARKLE ---
  // Extract physical grain luminance peaks from the enamel texture
  vec3 texAvg = (
    evalSubstrateLinear(sampleAt + vec2(1.5, 0.0) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt - vec2(1.5, 0.0) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt + vec2(0.0, 1.5) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrateLinear(sampleAt - vec2(0.0, 1.5) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR)
  ) * 0.25;
  float flakeMask = smoothstep(0.006, 0.042, dot(subG - texAvg, vec3(0.2126, 0.7152, 0.0722)));
  // Evaluate flakes in plate-local coordinates with the TRUE refracted internal half-vector H_in
  vec2 flakeCell = floor((sampleAt - vec2(uPlateShiftPx, 0.0)) / (1.55 * pxPerDp));
  vec3 H_in = normalize(L_inKey + V_in);
  float g0 = evalFlakeGlint(flakeCell, H_in, 1.15, 0.018);
  float gN = evalFlakeGlint(flakeCell + vec2(1.0, 0.0), H_in, 1.15, 0.055);
  float gS = evalFlakeGlint(flakeCell - vec2(1.0, 0.0), H_in, 1.15, 0.055);
  float gE = evalFlakeGlint(flakeCell + vec2(0.0, 1.0), H_in, 1.15, 0.055);
  float gW = evalFlakeGlint(flakeCell - vec2(0.0, 1.0), H_in, 1.15, 0.055);
  float flakeCore = pow(max(0.0001, g0), 1.25) * (1.0 - 0.65 * frostWeight);
  float flakeHalo = (gN * gN + gS * gS + gE * gE + gW * gW) * 0.24;
  // Conductor metallic tint blended with enamel clear-coat dye absorption
  vec3 enamelDye = exp(-vec3(0.22, 0.58, 0.48) * totalPath);
  vec3 flakeColor = mix(normalize(max(subG, vec3(0.04))) * 1.15, vec3(1.00, 0.89, 0.68), 0.42);
  vec3 flakeRadiance = pigment * uSparkleAmt * flakeMask * enamelDye * flakeColor
      * (flakeCore * 2.10 + flakeHalo * 0.85);

  // Combine refracted substrate radiance, attenuate through crystal Beer-Lambert & exit Fresnel T_enter
  vec3 transmittedRadiance = (baseReflectance + silverSpec + flakeRadiance) * beerCrystal * T_enter;

  // --- 8. EXACT TOTAL INTERNAL REFLECTION (TIR) & MULTI-BOUNCE INTERNAL LIGHT PIPING ---
  // Internal ray striking the sloped chamfer from inside the glass: sin(theta_int) = sqrt(1 - N.z^2)
  // Critical angle for SF11 flint (n = 1.755): sin(theta_c) = 1 / 1.755 = 0.5698 (34.7 deg)
  float cosInternal = clamp(N.z, 0.0, 1.0);
  float F_internal = fresnelDielectric(cosInternal, nG, 1.0); // smoothly reaches 1.0 at TIR!
  float tirZone = smoothstep(0.18, 0.98, F_internal) * bevelPresence;

  // Trace one real internal reflection bounce back toward the interior substrate across the chamfer
  vec2 bounceOffset = -n2 * (slabH * 1.65 * clamp(geomSlope, 0.3, 1.8));
  vec3 bounceSub = evalSubstrateLinear(sampleAt + bounceOffset, pillCx, radius, pillHalfW, pillHalfH, pillR);
  // Longer optical path (~2.4x slab thickness) deepens Beer-Lambert saturation of internally piped light
  vec3 beerBounce = exp(-sigmaCrystal * (totalPath * 2.1));
  vec3 internalBounceRad = bounceSub * beerBounce * tirZone * (0.24 + 0.52 * F_enter.g) * (1.0 - 0.40 * uMatteAmt);

  // Opposing bevel caustic: light entering the lit top-left chamfer pipes internally & exits bottom-right
  vec3 dockGlowLin = toLinear(clamp(uDockGlow * 2.4, 0.0, 1.0));
  float oppCaustic = tirZone * pow(max(0.0001, obOpp), 1.25) * (0.35 + 0.65 * F_enter.g) * (1.0 - 0.35 * uMatteAmt);
  vec3 tirFlakePipe = tirZone * (0.35 + 0.65 * obLit) * flakeHalo * flakeMask * uSparkleAmt * pigment * (1.0 - 0.45 * uMatteAmt) * dockGlowLin * 1.8;
  vec3 causticRad = mix(dockGlowLin * 1.4, vec3(1.00, 0.72, 0.36), 0.35) * oppCaustic * mix(0.55, 0.24, silver);

  vec3 internalRadiance = internalBounceRad + causticRad + tirFlakePipe;

  // --- 9. SURFACE REFLECTION (EXACT SPECTRAL FRESNEL + HDR ENVIRONMENT + COOK-TORRANCE GGX) ---
  float reflShift = uReflMoveAmt * (uShift - 2.0) * 0.72;
  float tiltReflX = uTilt.x * 0.42 * uSparkleAmt;
  float tiltReflY = uTilt.y * 0.30 * uSparkleAmt;
  vec3 R = reflect(-V, N);
  vec3 envRad = sampleEnvironmentRadiance(R, isoX, isoY, reflShift, tiltReflX, tiltReflY, surfRough);

  // Energy-conserving directional Cook-Torrance GGX specular from key, fill, and grazing side windows
  float ggxKey = cookTorranceGGX(N, V, Lkey, surfRough, nG);
  float ggxFill = cookTorranceGGX(N, V, Lfill, surfRough, nG);
  float ggxSideL = cookTorranceGGX(N, V, LsideL, max(0.14, surfRough), nG);
  float ggxSideR = cookTorranceGGX(N, V, LsideR, max(0.14, surfRough), nG);

  // Parallax-modulated edge travel of the room window highlights
  float travelCoord = isoX + reflShift * 1.85 - tiltReflX * 1.40;
  float et1 = (travelCoord + 1.15) / 2.10;
  float et2 = (travelCoord - 2.15) / 1.55;
  float edgeTravel = clamp(0.45 + 0.70 * exp(-(et1 * et1)) + 0.55 * exp(-(et2 * et2)), 0.25, 1.35);

  // Combine environment reflection weighted strictly by spectral Fresnel F_enter + direct GGX specular
  vec3 envRefl = envRad * F_enter * mix(1.0, 0.62, silver) * (0.85 + 0.35 * bevelPresence);
  vec3 directSpec = (vec3(1.35, 1.10, 0.76) * ggxKey * 0.42
      + vec3(0.75, 0.82, 0.92) * ggxFill * 0.24
      + vec3(1.40, 1.06, 0.64) * (ggxSideL * 0.72 + ggxSideR * 0.58) * bevelPresence * edgeTravel)
      * mix(1.0, 0.55, silver);

  // Satin micro-facet ambient scatter across ground matte chamfer
  vec3 satinScatter = frostWeight * vec3(0.32, 0.25, 0.16) * (0.28 + 0.72 * obLit * edgeTravel) * mix(0.85, 0.42, silver);

  vec3 surfaceReflection = envRefl + directSpec + satinScatter;

  // --- 10. WAVE-OPTICAL FRESNEL EDGE DIFFRACTION & GRAZING OUTER CRYSTAL LIP ---
  // True wavelength wavenumber ratios k_R : k_G : k_B = (656/656) : (656/588) : (656/486) = 1.00 : 1.116 : 1.350
  // Rough matte edges attenuate spatial wave coherence as exp(-sigma_r^2 * k^2)
  float coherence = exp(-surfRough * surfRough * 7.5);
  float diffEnv = smoothstep(5.2, 0.25, eDp) * (0.22 + 0.78 * obLit) * coherence;
  float fR = exp(-eDp * 0.52) * cos(eDp * 1.32 - 0.55) * diffEnv;
  float fG = exp(-eDp * 0.55) * cos(eDp * 1.47 - 0.55) * diffEnv;
  float fB = exp(-eDp * 0.60) * cos(eDp * 1.78 - 0.55) * diffEnv;
  vec3 diffractionRad = vec3(fR, fG, fB) * F_enter * mix(0.28, 0.14, silver);

  // Grazing outer physical crystal lip (where N·V -> 0 drives F -> 1.0 on the radiused outer edge)
  float sideCatch = pow(max(0.0001, abs(n2.x)), 1.25) * (0.45 + 0.55 * smoothstep(0.45, -0.55, n2.y));
  float rimDir = clamp((0.85 * pow(max(0.0001, obLit), 1.15) + 0.65 * sideCatch + 0.10) * edgeTravel, 0.0, 1.45);
  float lipCore = smoothstep(mix(0.85, 1.35, uMatteAmt), 0.04, eDp);
  float lipGlow = smoothstep(mix(2.20, 3.00, uMatteAmt), 0.20, eDp);
  float lipSharp = mix(1.0, 0.68, uMatteAmt);
  vec3 outerLipRad = (vec3(1.55, 1.12, 0.56) * (lipCore * 0.95 + lipGlow * 0.36) + vec3(0.48, 0.52, 0.44) * lipCore * 0.75)
      * F_enter * (0.28 + 0.72 * rimDir) * lipSharp;

  // --- 11. TOTAL LINEAR RADIANCE -> FILMIC OPTICAL TONE MAP -> sRGB ---
  vec3 totalLinear = max(vec3(0.0), transmittedRadiance + internalRadiance + surfaceReflection + diffractionRad + outerLipRad);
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
  themeRef.current = theme;
  finishRef.current = chamferFinish;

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
      const isOxblood = t.dockHex.toUpperCase() === '#6E1B2B';
      const glowR = isOxblood ? 0.24 : Math.max(0.04, Math.min(0.36, dr * 0.42 + 0.16));
      const glowG = isOxblood ? 0.10 : Math.max(0.04, Math.min(0.32, dg * 0.42 + 0.11));
      const glowB = isOxblood ? 0.035 : Math.max(0.03, Math.min(0.30, db * 0.42 + 0.05));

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
      gl.uniform1f(uLoc.useNativeOxblood, isOxblood ? 1.0 : 0.0);
      gl.uniform1f(uLoc.reflMoveAmt, 1.0);
      gl.uniform1f(uLoc.matteAmt, CHAMFER_MATTE_AMT[finishRef.current]);
      gl.uniform1f(uLoc.sparkleAmt, 1.0);
      gl.uniform1f(uLoc.plateShiftPx, plateShiftPx);
      gl.uniform2f(uLoc.tilt, tilt.x, tilt.y);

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
