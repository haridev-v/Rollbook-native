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

// Monolithic single-piece chamfered flint-glass optical shader (n = 1.75).
// Preserves full Snell refraction, Cauchy RGB dispersion, architectural skylight reflections,
// metallic flake sparkle, TIR internal glow, and outer-rim Fresnel diffraction across ONE
// continuous C2 crystal profile — zero inner-pill shadow or shoulder outline seam.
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

vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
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

vec3 evalSubstrate(vec2 coord, float pillCx, float radius, float pillHalfW, float pillHalfH, float pillR) {
  vec2 lo = vec2(1.0, 1.0);
  vec2 hi = max(lo, uBounds - vec2(1.0, 1.0));
  vec2 c = clamp(coord, lo, hi);

  vec2 pigUv = vec2(fract((c.x - uPlateShiftPx) / max(1.0, uBounds.x)), c.y / max(1.0, uBounds.y));
  vec3 pigCol = tintPigment(texture2D(uPigmentTex, pigUv).rgb);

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
    vec3 silCol = texture2D(uSilverTex, silUv).rgb;
    return mix(pigCol, silCol, silMask);
  }
  return pigCol;
}

vec2 snellOffset(vec3 N, vec3 V, float ndotv, float ior, float thickness) {
  float eta = 1.0 / ior;
  float k = max(0.0, 1.0 - eta * eta * (1.0 - ndotv * ndotv));
  float f = eta * ndotv - sqrt(k);
  vec3 T = -eta * V + f * N;
  float scale = thickness / max(0.30, -T.z);
  float tz0 = -sqrt(max(0.1, 1.0 - eta * eta * (1.0 - V.z * V.z)));
  float scale0 = thickness / max(0.30, -tz0);
  return T.xy * scale - (-eta * V.xy) * scale0;
}

float ggxHalf(vec3 N, vec3 V, vec3 L, float alpha) {
  vec3 H = normalize(L + V);
  float nh = clamp(dot(N, H), 0.0, 1.0);
  float a2 = alpha * alpha;
  float denom = nh * nh * (a2 - 1.0) + 1.0;
  return clamp((a2 * a2) / (denom * denom + 1e-5), 0.0, 1.0);
}

float flakeGlint(vec2 cell, vec2 lightTilt, float width) {
  vec3 h = hash32(cell);
  float gate = smoothstep(0.56, 0.96, h.z);
  vec2 d = (h.xy - 0.5) * 1.18 - lightTilt;
  return exp(-dot(d, d) / width) * gate;
}

// Architectural dual-window skylight reflection environment (100% NaN-safe, x*x only)
vec3 sampleSurroundings(float rx, float ry) {
  float sL = rx + 0.18 * ry;
  float winL = (smoothstep(-2.35, -2.05, sL) - smoothstep(-0.72, -0.46, sL))
      * (0.45 + 0.55 * smoothstep(0.65, -0.55, ry));
  float m1 = (ry + 0.08) / 0.11;
  float m2 = (sL + 1.48) / 0.07;
  float transomL = max(0.18, 1.0 - 0.68 * exp(-(m1 * m1)) - 0.45 * exp(-(m2 * m2)));
  float fL1 = (sL + 2.42) / 0.18;
  float fL2 = (sL + 0.56) / 0.20;
  float frameShadowL = (exp(-(fL1 * fL1)) + exp(-(fL2 * fL2))) * 0.42;

  float sR = rx - 0.16 * ry;
  float winR = (smoothstep(0.62, 0.88, sR) - smoothstep(1.95, 2.28, sR))
      * (0.42 + 0.58 * smoothstep(0.75, -0.50, ry));
  float sillR = 0.82 + 0.18 * cos(ry * 2.8);
  float fR1 = (sR - 0.55) / 0.22;
  float fR2 = (sR - 2.18) / 0.20;
  float frameShadowR = (exp(-(fR1 * fR1)) + exp(-(fR2 * fR2))) * 0.36;

  float dc = (rx - 0.06) / 0.68;
  float darkCenter = exp(-(dc * dc)) * (0.50 + 0.50 * smoothstep(-0.55, 0.65, ry));
  float envDark = clamp(darkCenter * 0.85 + frameShadowL + frameShadowR, 0.0, 1.0);
  return vec3(clamp(winL * transomL, 0.0, 1.0), clamp(winR * sillR, 0.0, 1.0), envDark);
}

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);

  float radius = max(1.0, uBounds.y * 0.5);
  float pxPerDp = radius / 32.0;
  vec2 p = xy - uBounds * 0.5;
  float spanX = max(0.0, uBounds.x * 0.5 - radius);
  vec2 radial = p - vec2(clamp(p.x, -spanX, spanX), 0.0);
  float len = length(radial);

  float outerAlpha = 1.0 - smoothstep(radius - 0.85, radius + 0.35, len);
  if (outerAlpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  vec2 n = radial / max(0.0005, len);
  float d = clamp(1.0 - len / radius, 0.0, 1.0);
  float eDp = d * 32.0; // density-independent distance from outer glass rim in dp
  float u = xy.x / max(1.0, uBounds.x);
  float v = xy.y / max(1.0, uBounds.y);
  float isoX = p.x / radius;
  float isoY = p.y / radius;

  // Continuous C2 monolithic crystal bevel: NO step-cut inner pill, NO inner shadow, NO shoulder outline!
  // Smoothly bends from gentle crown on the flat table into a high-refraction chamfer skirt at the rim.
  float bevelW = 0.29;
  float bevelT = smoothstep(bevelW, 0.0, d); // 0 on flat crown -> smoothly 1 at outer crystal rim
  float outerTurn = smoothstep(0.11, 0.0, d);
  float slope = pow(max(0.0001, bevelT), 1.35) * 1.48 + pow(max(0.0001, outerTurn), 1.65) * 2.25;
  float nz = inversesqrt(1.0 + slope * slope);
  vec2 crownSlope = vec2(isoX * 0.006, isoY * 0.024) * (1.0 - bevelT * 0.65);
  vec3 N = normalize(vec3(n.x * slope * nz + crownSlope.x, n.y * slope * nz + crownSlope.y, nz));

  float obTiltX = -0.80 + uTilt.x * 0.28 * uSparkleAmt;
  float obTiltY = -0.80 + uTilt.y * 0.24 * uSparkleAmt;
  vec2 obL = normalize(vec2(obTiltX, obTiltY));
  float obLit = clamp(dot(n, obL), 0.0, 1.0);
  float obOpp = clamp(-dot(n, obL), 0.0, 1.0);

  vec3 V = normalize(vec3((u - 0.5) * 0.20, (v - 0.5) * 0.12, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // Underlying recessed silver plate geometry
  float inset = radius * 0.1875;
  float cellW = (uBounds.x - 2.0 * inset) / 5.0;
  float pillCx = inset + (uShift + 0.5) * cellW;
  float pillHalfW = max(1.0, cellW * 0.5 - radius * 0.03125);
  float pillHalfH = max(1.0, radius - inset);
  float pillR = min(pillHalfH, radius * 0.75);

  // Full flint-crystal Snell refraction (n = 1.750) + strong Cauchy RGB dispersion (1.712 / 1.750 / 1.798)
  float fres = 0.0744 + 0.9256 * pow(max(0.0001, 1.0 - ndotv), 4.2);
  float fresBoost = 1.0 + 0.95 * fres;
  float glassThick = radius * (0.36 - 0.09 * bevelT) * fresBoost;
  vec2 offG = snellOffset(N, V, ndotv, 1.750, glassThick);
  vec2 offR = snellOffset(N, V, ndotv, 1.712, glassThick);
  vec2 offB = snellOffset(N, V, ndotv, 1.798, glassThick);

  vec2 sampleAt = xy + offG;
  vec2 sampleR = xy + offG + (offR - offG) * 3.0;
  vec2 sampleB = xy + offG + (offB - offG) * 3.0;

  vec3 cG = evalSubstrate(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  vec3 c = vec3(
    evalSubstrate(sampleR, pillCx, radius, pillHalfW, pillHalfH, pillR).r,
    cG.g,
    evalSubstrate(sampleB, pillCx, radius, pillHalfW, pillHalfH, pillR).b
  );
  vec3 cDispDelta = c - cG;

  // Continuous frosted micro-facet scatter along the outer chamfer for Satin / Matte finishes
  // Smoothly ramps with bevelT^1.6 so there is NEVER a hard inner ring separating two pills
  float frostWeight = uMatteAmt * pow(max(0.0001, bevelT), 1.6);
  if (frostWeight > 0.01) {
    vec3 mj = hash32(xy);
    vec2 jit = (mj.xy - 0.5) * (2.6 * pxPerDp) * frostWeight;
    float rad = (3.6 * pxPerDp) * frostWeight;
    vec3 f0 = evalSubstrate(sampleAt + jit, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f1 = evalSubstrate(sampleAt + vec2(rad, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f2 = evalSubstrate(sampleAt - vec2(rad, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f3 = evalSubstrate(sampleAt + vec2(0.0, rad), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 f4 = evalSubstrate(sampleAt - vec2(0.0, rad), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 frosted = (f0 + f1 + f2 + f3 + f4) * 0.20 + (mj.z - 0.5) * 0.032 * frostWeight;
    c = mix(cG, frosted, frostWeight * 0.72) + cDispDelta * (1.0 - frostWeight * 0.35);
  }

  // Exact refracted silver selector plate mask + soft recessed drop shadow in pigment
  float pillDist = pillSdf(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pillFeather = (0.9 + 2.2 * frostWeight) * pxPerDp;
  float silver = 1.0 - smoothstep(-pillFeather, pillFeather, pillDist);
  float pigment = 1.0 - silver;
  float pillShadowDist = pillSdf(sampleAt - vec2(1.4, 1.8) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pillAo = smoothstep(4.2 * pxPerDp, -0.5 * pxPerDp, pillShadowDist) * pigment;

  // Smooth monolithic glass volume shading (deep bottom-right flop + outer edge absorption trough; ZERO inner shadow!)
  float chamferShade = 1.0 - bevelT * (0.20 * obOpp + 0.05 * (1.0 - obLit));
  float troughPos = (eDp - 1.8) / 1.15;
  float edgeTrough = 1.0 - exp(-(troughPos * troughPos)) * (0.32 * obOpp + 0.12 * (1.0 - obLit)) * (1.0 - 0.45 * uMatteAmt);
  float flopCoord = isoY * 0.80 + (isoX / 4.75) * 0.45;
  float flopShade = (1.0 - 0.70 * smoothstep(0.15, 1.05, flopCoord) * (0.42 + 0.58 * obOpp) * pigment)
      * chamferShade * edgeTrough * (1.0 - fres * 0.18 * bevelT * obOpp) * (1.0 - pillAo * 0.30);

  vec3 rgb = c * flopShade;
  float lum = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
  rgb = mix(rgb, max(vec3(0.0), vec3(lum) + (rgb - vec3(lum)) * 1.12) * 0.88, pigment);

  // Subtle metallic rim catch on the recessed silver plate beneath the glass
  float pillRimMask = smoothstep(-3.0 * pxPerDp, -1.1 * pxPerDp, pillDist) * (1.0 - smoothstep(-1.1 * pxPerDp, 0.2 * pxPerDp, pillDist));
  vec2 pillEdgeVec = sampleAt - vec2(clamp(sampleAt.x, pillCx - (pillHalfW - pillR), pillCx + (pillHalfW - pillR)), radius);
  float pillLit = clamp(dot(normalize(pillEdgeVec + vec2(0.0001, 0.0001)), obL), 0.0, 1.0);
  rgb += silver * pillRimMask * (0.05 + 0.16 * pillLit) * vec3(1.00, 0.90, 0.70) * (1.0 - rgb * 0.40);

  // Metallic flake sparkle + Beer-Lambert internal diffusion
  vec3 texBase = (
    evalSubstrate(sampleAt + vec2(1.5, 0.0) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrate(sampleAt - vec2(1.5, 0.0) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrate(sampleAt + vec2(0.0, 1.5) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrate(sampleAt - vec2(0.0, 1.5) * pxPerDp, pillCx, radius, pillHalfW, pillHalfH, pillR)
  ) * 0.25;
  float flake = smoothstep(0.018, 0.082, dot(cG - texBase, vec3(0.2126, 0.7152, 0.0722)));
  vec2 flakeCell = floor((sampleAt - vec2(uPlateShiftPx, 0.0)) / (1.6 * pxPerDp));
  vec2 lightTilt = vec2(
    (uTilt.x * 0.62 * uSparkleAmt + (u - 0.5) * 0.14 - 0.10) / 1.75,
    (uTilt.y * 0.60 * uSparkleAmt + (v - 0.5) * 0.10 - 0.10) / 1.75
  );
  float g0 = flakeGlint(flakeCell, lightTilt, 0.032);
  float gN = flakeGlint(flakeCell + vec2(1.0, 0.0), lightTilt, 0.072);
  float gS = flakeGlint(flakeCell - vec2(1.0, 0.0), lightTilt, 0.072);
  float gE = flakeGlint(flakeCell + vec2(0.0, 1.0), lightTilt, 0.072);
  float gW = flakeGlint(flakeCell - vec2(0.0, 1.0), lightTilt, 0.072);
  float core = pow(max(0.0001, g0), 1.35) * (1.0 - 0.65 * frostWeight);
  float bloom = (pow(max(0.0001, gN), 2.2) + pow(max(0.0001, gS), 2.2)
      + pow(max(0.0001, gE), 2.2) + pow(max(0.0001, gW), 2.2)) * 0.18;
  float pathLen = 0.75 + 0.38 * bevelT + 0.25 * (1.0 - ndotv);
  vec3 beerAtten = exp(-vec3(0.20, 0.44, 0.36) * pathLen);
  float internalTrans = 1.0 - fres * 0.62;
  vec3 pigmentDir = normalize(max(cG, vec3(0.08)));
  vec3 flakeHue = mix(pigmentDir, vec3(1.00, 0.90, 0.68), 0.36);
  rgb += pigment * uSparkleAmt * flake * internalTrans * beerAtten * flakeHue * (core * 1.35 + bloom * 0.58) * (1.0 - rgb * 0.28);

  // Brushed silver angle sheen (using x*x, never pow(negative, 2.0))
  float sheenDx = ((sampleAt.x - pillCx) / max(1.0, pillHalfW)) - uTilt.x * 0.85;
  float pillSheen = uSparkleAmt * silver * exp(-(sheenDx * sheenDx) / 0.42);
  rgb += vec3(1.00, 0.94, 0.80) * (pillSheen * 0.07) * (1.0 - rgb * 0.40);

  // Total Internal Reflection along the chamfer (sin theta_c = 1 / 1.75 = 0.571)
  float sinInternal = sqrt(max(0.0, 1.0 - N.z * N.z));
  float tir = smoothstep(0.50, 0.64, sinInternal) * bevelT;
  float tirSpark = tir * (0.35 + 0.65 * obLit) * bloom * flake * uSparkleAmt * pigment * (1.0 - 0.45 * uMatteAmt);
  rgb += tirSpark * uDockGlow * 1.65;
  // Warm internal caustic glow transmitted out the opposing bottom-right bevel
  float oppCaustic = tir * pow(max(0.0001, obOpp), 1.3) * (0.35 + 0.65 * fres) * (1.0 - 0.35 * uMatteAmt);
  rgb += mix(uDockGlow * 2.2, vec3(1.00, 0.84, 0.56), 0.35) * oppCaustic * mix(0.65, 0.25, silver);

  // Unified continuous skylight/window reflection via R = reflect(-V, N) across the ENTIRE glass piece
  float reflShift = uReflMoveAmt * (uShift - 2.0) * 0.72;
  float tiltReflX = uTilt.x * 0.42 * uSparkleAmt;
  float tiltReflY = uTilt.y * 0.30 * uSparkleAmt;
  vec3 R = reflect(-V, N);
  float envX = isoX * 0.52 + R.x * 1.85 + reflShift - tiltReflX;
  float envY = isoY * 0.65 + R.y * 1.75 - tiltReflY;
  vec3 env = sampleSurroundings(envX, envY);
  float darkMul = 1.0 - env.z * mix(0.24, 0.10, silver) * (0.65 + 0.35 * bevelT);
  rgb *= darkMul;

  float travelCoord = isoX + reflShift * 1.90 - tiltReflX * 1.40;
  float et1 = (travelCoord + 1.15) / 2.10;
  float et2 = (travelCoord - 2.15) / 1.55;
  float edgeTravel = clamp(0.42 + 0.72 * exp(-(et1 * et1)) + 0.58 * exp(-(et2 * et2)), 0.20, 1.35);

  // Smooth chamfer Fresnel + side grazing specular (NO inner shoulder line!)
  float bevelRough = mix(0.20, 0.44, uMatteAmt);
  float fresBevel = bevelT * (0.06 + 0.94 * pow(max(0.0001, obLit), 1.30)) * (0.24 + 0.76 * fres)
      * (0.45 + 0.55 * outerTurn) * edgeTravel;

  vec3 LsideL = normalize(vec3(-0.95, -0.16, 0.24));
  vec3 LsideR = normalize(vec3( 0.95, -0.16, 0.24));
  float dL = clamp(dot(N, LsideL), 0.0, 1.0);
  float dR = clamp(dot(N, LsideR), 0.0, 1.0);
  float wrapL = smoothstep(0.26, 0.88, dL) * bevelT * (0.40 + 0.60 * outerTurn);
  float wrapR = smoothstep(0.26, 0.88, dR) * bevelT * (0.40 + 0.60 * outerTurn);
  float ggxSide = bevelT * (ggxHalf(N, V, LsideL, bevelRough) * 0.78 + ggxHalf(N, V, LsideR, bevelRough) * 0.68);
  float sideChamfer = (wrapL * 0.46 + wrapR * 0.38 + ggxSide * mix(0.50, 0.36, uMatteAmt))
      * edgeTravel * mix(0.90, 0.45, silver);
  float matteSatin = frostWeight * (0.10 + 0.22 * obLit * edgeTravel) * (1.0 - 0.35 * env.z);
  // Single continuous reflection weight across crown + chamfer (no split face/bevel jump!)
  float surrSpec = (env.x * 0.28 + env.y * 0.22) * mix(0.88, mix(1.38, 0.76, uMatteAmt), bevelT);
  float warmSpec = surrSpec * mix(1.0, 0.44, silver)
      + fresBevel * mix(0.60, 0.40, uMatteAmt) * mix(0.82, 0.42, silver)
      + sideChamfer + matteSatin * mix(0.75, 0.35, silver);
  vec3 warmAmber = vec3(1.00, 0.84, 0.54);
  rgb += warmAmber * warmSpec * (1.0 - rgb * 0.30);

  // Prismatic Fresnel diffraction fringes ONLY along the true outer crystal edge (zero inner pill ring!)
  float diffScat = 1.0 - 0.52 * uMatteAmt * bevelT;
  float rM = smoothstep(5.4, 0.3, eDp) * (0.18 + 0.82 * obLit) * diffScat;
  float fR = exp(-eDp * 0.55) * cos(eDp * 1.35 - 0.55) * rM;
  float fG = exp(-eDp * 0.57) * cos(eDp * 1.62 - 0.55) * rM;
  float fB = exp(-eDp * 0.60) * cos(eDp * 1.90 - 0.55) * rM;
  float dg = (0.42 + 0.58 * fres) * mix(0.118, 0.065, silver);
  rgb += vec3(fR, fG, fB) * dg;

  // Moving warm intense highlight ONLY along the true outer physical crystal rim
  float sideCatch = pow(max(0.0001, abs(n.x)), 1.25) * (0.45 + 0.55 * smoothstep(0.45, -0.55, n.y));
  float edgeDir = clamp((0.88 * pow(max(0.0001, obLit), 1.15) + 0.68 * sideCatch + 0.08) * edgeTravel, 0.0, 1.45);
  float edgeSharp = mix(1.0, 0.68, uMatteAmt);
  float outEdgeCore = smoothstep(mix(0.88, 1.35, uMatteAmt), 0.04, eDp);
  float outEdgeGlow = smoothstep(mix(2.25, 3.05, uMatteAmt), 0.20, eDp);
  float outerInt = (outEdgeCore * 1.05 + outEdgeGlow * 0.48) * (0.28 + 0.72 * edgeDir) * (0.60 + 0.40 * fres) * edgeSharp;
  float hotCore = outEdgeCore * 0.85 * edgeDir * edgeSharp;
  rgb += vec3(1.00, 0.77, 0.36) * outerInt + vec3(0.37, 0.45, 0.38) * hotCore;

  gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), outerAlpha);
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
