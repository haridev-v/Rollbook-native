import React, { useEffect, useRef, useState } from 'react';
import { ThemeSpec } from '../types/rollbook';
import {
  ChamferFinish,
  GlassMaterial,
  GLASS_MATERIALS,
} from './DockGlass';

interface HeaderGlassProps {
  theme: ThemeSpec;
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

// Thinner-glass sculpted beveled optical crystal shader for the top header panel.
// Extends the exact physical material & light treatment of DockGlass (Cauchy RGB IOR,
// Beer-Lambert glass volume, metallic lacquer velvet flop + two-depth warm-amber micro-flakes,
// crisp warm-daylight outer crystal reflections, warm-amber internal bevel TIR exit caustic,
// primary/secondary chromatic + monochromatic Seidel aberrations, Fresnel edge diffraction)
// to a thinner ~3.7mm crystal slab with narrower ~3.2dp 3D beveled edges on a rounded rectangle.
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPigmentTex;
uniform vec2 uBounds;
uniform float uPxPerDp;
uniform float uCornerRadiusDp;
uniform vec3 uHeaderRgb;
uniform vec3 uHeaderGlow;
uniform float uIsSilverPlate;
uniform float uReflMoveAmt;
uniform float uMatteAmt;
uniform float uSparkleAmt;
uniform vec2 uTilt;
uniform vec3 uGlassIor;
uniform vec3 uGlassSigma;
uniform float uTopReflAmt;
uniform float uArCoatAmt;

const float PI = 3.14159265;

vec3 hash32(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash32(i).x;
  float b = hash32(i + vec2(1.0, 0.0)).x;
  float c = hash32(i + vec2(0.0, 1.0)).x;
  float d = hash32(i + vec2(1.0, 1.0)).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

vec3 toLinear(vec3 c) {
  return pow(max(vec3(0.0001), c), vec3(2.2));
}

vec3 toSrgb(vec3 c) {
  return pow(max(vec3(0.0001), c), vec3(1.0 / 2.2));
}

// Filmic optical tone-mapping preserving luminous metallic headers and crisp jewel highlights
vec3 opticalToneMap(vec3 c) {
  vec3 hi = vec3(1.0) - exp(-max(vec3(0.0), c - vec3(0.86)) * 1.18);
  return mix(c, vec3(0.86) + hi * 0.14, step(vec3(0.86), c));
}

// Exact rounded-rectangle SDF (negative inside, 0 on outer glass perimeter)
float sdRoundRect(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - max(vec2(1.0), halfSize - vec2(r));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Exact unpolarized Fresnel dielectric reflectance (Air <-> Optical Glass)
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

// Quarter-wave MgF2 thin-film anti-reflective Airy interference reflectance (nf = 1.38, nd = 138nm @ 552nm)
float fresnelMgF2(float cosI, float nGlass, float lambdaNm) {
  float nf = 1.38;
  float ci = clamp(cosI, 0.001, 1.0);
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

// Exact complex-IOR conductor Fresnel (n + ik) for bare satin Chromium top-plate beneath the thin glass
vec3 fresnelConductorNK(float cosTi, vec3 n, vec3 k) {
  float c = clamp(cosTi, 0.001, 1.0);
  float c2 = c * c;
  vec3 n2k2 = n * n + k * k;
  vec3 twoNC = 2.0 * n * c;
  vec3 rs = (n2k2 - twoNC + vec3(c2)) / max(vec3(0.0001), n2k2 + twoNC + vec3(c2));
  vec3 rp = (n2k2 * c2 - twoNC + vec3(1.0)) / max(vec3(0.0001), n2k2 * c2 + twoNC + vec3(1.0));
  return clamp(0.5 * (rs + rp), 0.0, 1.0);
}

// Exact 3D vector Snell refraction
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

// Cook-Torrance GGX specular BRDF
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

// Thinner ~3.7mm sculpted crystal profile (in dp): dead-flat interior, crisp narrow 3.2dp 3D bevel
float headerGlassHeightDp(float eDp, float bevelDp) {
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float wall = smoothstep(0.76, 0.0, eDp);
  float h = 3.68 - 1.88 * pow(max(0.0001, tBevel), 1.38) - 0.44 * wall;
  return max(1.32, h);
}

// Sculpted curving 3D bevel slope for thin glass: dead-flat table -> crisp arris -> steep curved bevel
float headerGlassSlope(float eDp, float bevelDp) {
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float bevelMask = smoothstep(bevelDp + 0.42, bevelDp - 0.38, eDp);
  float wall = smoothstep(0.80, 0.0, eDp);
  float curvedBevel = mix(0.42, 0.94, pow(max(0.0001, tBevel), 1.32));
  return bevelMask * curvedBevel + wall * 0.58;
}

// Subtle float-glass optical wave & micro-grind surface imperfection
float surfaceImperfection(vec2 dpXy, float inBevel, float matteAmt) {
  float wave = (valueNoise(dpXy * 0.036 + vec2(5.1, 1.9)) - 0.5) * 0.0013
      + (valueNoise(dpXy * 0.095 + vec2(2.7, 8.4)) - 0.5) * 0.0005;
  float grind = (valueNoise(dpXy * 1.15) - 0.5) * 0.0038 * matteAmt * inBevel;
  return wave + grind;
}

// Tint base fine-grain pigment texture to match the active theme header colour while preserving metallic grain
vec3 evalHeaderSubstrateLinear(vec2 sampleXy) {
  vec2 uv = clamp(sampleXy / max(vec2(1.0), uBounds), vec2(0.005), vec2(0.995));
  vec3 texRgb = texture2D(uPigmentTex, uv).rgb;
  float lum = dot(texRgb, vec3(0.299, 0.587, 0.114));
  // Subtle brushed / fine-enamel micro-texture variation around 1.0
  float grainDev = (lum - 0.55) * mix(0.30, 0.22, uIsSilverPlate);
  // Subtle fine horizontal brushed grain on vintage silver / anodized top-plate
  float brushY = floor(sampleXy.y / max(0.5, uPxPerDp * 0.65));
  float brushLine = (hash32(vec2(brushY, 7.0)).x - 0.5) * mix(0.014, 0.026, uIsSilverPlate);
  vec3 tinted = clamp(uHeaderRgb * (1.0 + grainDev + brushLine), vec3(0.01), vec3(0.99));
  return toLinear(tinted);
}

// Exact same surrounding studio radiance & crisp warm-daylight still-water mirror reflection as DockGlass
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

  // 1. Primary upper-left architectural daylight window (~4800K warm daylight)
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

  // 2. Restrained narrow rim fill on steep right grazing bevel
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

  // 3. Directional upper skylight strip biased toward the left key side
  float skyStrip = (smoothstep(-1.12 - blur, -0.96 + blur * 0.35, ey) - smoothstep(-0.82 - blur * 0.35, -0.72 + blur, ey))
      * smoothstep(0.62, -0.45, ex);

  // 4. Deep dark studio negative fill + still-water mirror reflection on flat top pane (tilt-only)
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
  float flatMask = smoothstep(0.42, 0.24, length(R.xy));
  vec3 flatTableSheen = skyColor * (pane1 * 2.15 + pane2 * 1.48) * crossBar * flatMask * topReflAmt;

  // 5. Tight warm #F6F3EB cream-paper bounce ONLY at steep bottom outer rim
  float groundBand = smoothstep(0.74 - blur * 0.4, 0.94 + blur * 0.4, ey);
  vec3 groundBounce = vec3(0.925, 0.900, 0.836) * groundBand * 0.42;

  vec3 warmWindow = vec3(4.55, 4.14, 3.52) * winL * mullionL;
  vec3 fillWindow = vec3(0.58, 0.56, 0.52) * winR * sillR;
  vec3 topLintel = vec3(1.08, 1.03, 0.94) * skyStrip * 0.58;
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

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);
  float pxPerDp = max(0.5, uPxPerDp);
  vec2 dpXy = xy / pxPerDp;
  vec2 halfSize = uBounds * 0.5;
  vec2 p = xy - halfSize;
  float cornerR = min(min(halfSize.x, halfSize.y), uCornerRadiusDp * pxPerDp);

  float sdf = sdRoundRect(p, halfSize, cornerR);
  float outerAlpha = 1.0 - smoothstep(-0.85, 0.35, sdf);
  if (outerAlpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Smooth C1 outward unit normal from rounded-rectangle SDF gradient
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

  // --- 1. THINNER ~3.7MM SCULPTED 3D BEVELED CRYSTAL GEOMETRY ---
  float bevelDp = 3.2;
  float inBevel = smoothstep(bevelDp + 0.44, bevelDp - 0.44, eDp);
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float outerWall = smoothstep(0.84, 0.0, eDp);
  float hCenterDp = headerGlassHeightDp(eDp, bevelDp);
  float geomSlope = headerGlassSlope(eDp, bevelDp);

  // Subtle physical float-glass wave & bevel micro-grinding normal perturbation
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

  // --- 2. EXACT SPECTRAL FRESNEL & TRUE FRAUNHOFER ABBE-NUMBER DISPERSION ---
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
  vec3 F_ar = vec3(
    fresnelMgF2(ndotv, nR, 656.3),
    fresnelMgF2(ndotv, nG, 552.0),
    fresnelMgF2(ndotv, nB, 486.1)
  );
  vec3 F_enter = mix(F_bare, F_ar, uArCoatAmt * 0.72);
  vec3 T_enter = vec3(1.0) - F_enter;

  // --- 3. PRIMARY REFRACTION: 5-BAND SPECTRAL SNELL + CHROMATIC + MONOCHROMATIC SEIDEL ABERRATIONS ---
  vec2 tang = vec2(-n2.y, n2.x);
  vec2 offAxis = vec2(p.x / max(1.0, halfSize.x), p.y / max(1.0, halfSize.y));
  float r2 = clamp(dot(offAxis, offAxis), 0.0, 2.0);
  float cornerWeight = smoothstep(0.32, 1.20, r2);
  float bevelCurv = inBevel * (0.35 + 0.65 * tBevel * tBevel);

  // Thinner optical depth than the 10mm dock -> tighter, crisper refraction right along the 3.2dp bevel
  float opticalDepth = slabH * (0.98 + 0.88 * inBevel + 0.40 * F_enter.g);
  vec3 rayR = traceSlabRay(N, V, nR, opticalDepth);
  vec3 rayG = traceSlabRay(N, V, nG, opticalDepth);
  vec3 rayB = traceSlabRay(N, V, nB, opticalDepth);

  // Monochromatic Distortion (proportional to thinner beveled crystal)
  vec2 barrelDistort = -n2 * (0.90 * bevelCurv * (0.45 + 0.55 * clamp(nG - 1.45, 0.0, 0.45)) * pxPerDp)
      + offAxis * (0.22 * r2 * inBevel * pxPerDp);

  // Transverse / Lateral Chromatic Aberration (refined hairline optical dispersion)
  vec2 latCaPx = offAxis * (0.048 + 0.19 * inBevel * (0.45 + 0.55 * tBevel)) * dispScale * pxPerDp;

  vec2 sampleAt = xy + rayG.xy + barrelDistort;
  vec2 sampleR = sampleAt + (rayR.xy - rayG.xy) + latCaPx;
  vec2 sampleB = sampleAt + (rayB.xy - rayG.xy) - latCaPx;

  vec3 subG = evalHeaderSubstrateLinear(sampleAt);
  vec3 subR = evalHeaderSubstrateLinear(sampleR);
  vec3 subB = evalHeaderSubstrateLinear(sampleB);
  vec3 subDisp = vec3(subR.r, subG.g, subB.b);
  // 5-band continuous spectral integration along curved bevel (656 / 612 / 555 / 508 / 465 nm)
  if (inBevel > 0.01) {
    vec3 subAmber = evalHeaderSubstrateLinear(mix(sampleR, sampleAt, 0.48));
    vec3 subCyan = evalHeaderSubstrateLinear(mix(sampleAt, sampleB, 0.48));
    subDisp = vec3(
      0.62 * subR.r + 0.38 * subAmber.r,
      0.18 * subAmber.g + 0.64 * subG.g + 0.18 * subCyan.g,
      0.34 * subCyan.b + 0.66 * subB.b
    );
  }
  vec3 dispDelta = subDisp - subG;

  // Shared Bevel Aberration Kernel (Astigmatism + Petzval Field Curvature + Spherical Halo + subtle Axial LoCA)
  float surfRough = mix(0.036, mix(0.044, 0.30, uMatteAmt), inBevel);
  float frostWeight = uMatteAmt * inBevel;
  vec3 subAlbedo = subDisp;
  if (inBevel > 0.01) {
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
    float focusG = mix(subDisp.g, astigBlur.g, 0.14 * petzvalDefocus);
    float focusR = mix(subDisp.r, astigBlur.r, 0.14 * petzvalDefocus + locaAmt * 0.45);
    float focusB = mix(subDisp.b, astigBlur.b, 0.14 * petzvalDefocus + locaAmt * 0.55);
    vec3 aberrated = vec3(focusR, focusG, focusB);
    subAlbedo = mix(aberrated, sphHalo, sphWeight);
  }

  // Acid-etched / ground bevel finish (Walter microfacet scatter on bevel facet only)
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

  // Adaptive substrate luminance balance: preserves razor-sharp dark ink legibility on light silver/mineral headers
  // while delivering full deep jewel velvet & warm amber glow on darker metallic lacquer headers
  float subLum = dot(subG, vec3(0.2126, 0.7152, 0.0722));
  float lightSub = smoothstep(0.14, 0.54, subLum);

  // --- 4. LIGHTING: EXACT SAME UPPER-LEFT ~19 DEG WARM DAYLIGHT + 3D BEVEL DEPTH SHADING ---
  vec3 Lside = normalize(vec3(-0.88 + uTilt.x * 0.26 * uSparkleAmt * uReflMoveAmt, -0.34 + uTilt.y * 0.22 * uSparkleAmt * uReflMoveAmt, 0.33));
  vec3 Lbounce = normalize(vec3(0.12, 0.92, 0.37));
  vec3 creamPaperLin = vec3(0.925, 0.900, 0.836);
  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);
  float bottomFacing = clamp(dot(N, Lbounce), 0.0, 1.0);

  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float F_sideIn = fresnelDielectric(ndotlSide, 1.0, nG);

  // 3D beveled edge shading: shadowed lower-right bevel slope deepens cleanly while upper-left slope stays luminous
  float bevelDepthShade = 1.0 - inBevel * (mix(0.46, 0.34, lightSub) * sideOpp + mix(0.22, 0.15, lightSub) * tBevel);
  float shadowCreaseDrop = 1.0 - mix(0.22, 0.16, lightSub) * smoothstep(bevelDp + 0.28, bevelDp - 0.52, eDp) * sideOpp;

  vec3 E_side = vec3(1.30, 1.13, 0.91) * (1.0 - F_sideIn) * (0.20 + 0.80 * ndotlSide);
  vec3 E_bounce = creamPaperLin * (0.06 * inBevel * tBevel * smoothstep(0.25, 0.92, n2.y));
  float wallHemisphere = (1.0 - mix(0.30, 0.22, lightSub) * smoothstep(1.92, 0.0, eDp) * (0.35 + 0.65 * sideOpp))
      * bevelDepthShade * shadowCreaseDrop;
  vec3 ambientFill = mix(vec3(0.64, 0.62, 0.58), vec3(0.46, 0.45, 0.43), lightSub);
  vec3 E_sub = (E_side * mix(1.0, 0.72, lightSub) + E_bounce + ambientFill) * wallHemisphere;

  // --- 5. THINNER-GLASS BEER-LAMBERT OPTICAL VOLUME ---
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

  // --- 6. HONEST SUBSTRATE BRDF: ENAMEL METALLIC PAINT vs BARE COMPLEX-IOR SATIN CHROME TOP PLATE ---
  vec3 V_in = -T_viewIn;
  vec3 L_inSide = -T_sideIn;
  vec3 H_in = normalize(L_inSide + V_in);
  float isEnamel = 1.0 - uIsSilverPlate;

  vec3 nPaint = normalize(vec3(isoX * 0.016, isoY * 0.028, 1.0));
  float ndhPaint = clamp(dot(nPaint, H_in), 0.0, 1.0);
  float flopTravel = clamp(1.0 - ndhPaint, 0.0, 1.0);

  float maxPig = max(0.06, max(subG.r, max(subG.g, subG.b)));
  vec3 candyDye = pow(max(vec3(0.02), subG / maxPig), vec3(0.78));
  vec3 deepVelvet = pow(max(vec3(0.0001), subAlbedo), vec3(mix(1.24, 1.08, lightSub))) * mix(0.86, 0.96, lightSub);
  vec3 paintBase = mix(subAlbedo, deepVelvet, smoothstep(0.05, 0.28, flopTravel) * mix(0.65, 0.28, lightSub) * isEnamel);

  float aFlop = 0.34;
  float aFlop2 = aFlop * aFlop;
  float flopDen = ndhPaint * ndhPaint * (aFlop2 - 1.0) + 1.0;
  float metallicContinuum = clamp(aFlop2 / max(0.001, PI * flopDen * flopDen), 0.0, 1.8);
  vec3 candyFlopSheen = isEnamel * candyDye * vec3(1.14, 0.86, 0.56) * metallicContinuum * mix(0.064, 0.032, lightSub) * bevelDepthShade;

  // Bare satin Chromium (Cr) top plate: exact complex-IOR conductor Fresnel (n + ik) + multi-scatter brushed sheen, zero paint glitter
  vec3 F_crSub = fresnelConductorNK(clamp(dot(nPaint, V_in), 0.001, 1.0), vec3(3.11, 3.21, 2.55), vec3(4.35, 4.46, 4.18));
  vec3 bareMetalSheen = uIsSilverPlate * F_crSub * (metallicContinuum * 0.055 + F_crSub * 0.045 * clamp(dot(nPaint, L_inSide), 0.0, 1.0)) * bevelDepthShade;

  vec3 baseReflectance = paintBase * E_sub + candyFlopSheen + bareMetalSheen;

  // --- 7. ULTRA-DENSE TWO-DEPTH METALLIC MICRO-SHEEN WITH WARM AMBER INTERNAL GLINTS + COMA ---
  vec3 texAvg = (
    evalHeaderSubstrateLinear(sampleAt + vec2(1.2, 0.0) * pxPerDp) +
    evalHeaderSubstrateLinear(sampleAt - vec2(1.2, 0.0) * pxPerDp) +
    evalHeaderSubstrateLinear(sampleAt + vec2(0.0, 1.2) * pxPerDp) +
    evalHeaderSubstrateLinear(sampleAt - vec2(0.0, 1.2) * pxPerDp)
  ) * 0.25;
  float grainBoost = smoothstep(0.003, 0.032, dot(subG - texAvg, vec3(0.2126, 0.7152, 0.0722)));
  float flakeDensity = 0.62 + 0.38 * grainBoost;

  vec3 H_flake = normalize(H_in - vec3(nPaint.xy * 0.65, 0.0));
  float flakeLitCos = clamp(dot(nPaint, L_inSide), 0.0, 1.0);
  vec3 E_flakeIn = (vec3(1.28, 1.04, 0.76) * (1.0 - F_sideIn) * (0.18 + 0.82 * ndotlSide) * (0.42 + 0.58 * flakeLitCos)
      + vec3(0.15, 0.13, 0.10)) * wallHemisphere;

  vec2 flakeCellA = floor(sampleAt / (0.52 * pxPerDp));
  float edgeAberr = inBevel * (0.28 + 0.72 * tBevel) * (0.55 + 0.45 * cornerWeight);
  float flakeConeA = 0.088 + 0.045 * edgeAberr;
  float gA0 = evalFlakeGlint(flakeCellA, H_flake, 0.92, flakeConeA, 0.14);
  float gAN = evalFlakeGlint(flakeCellA + vec2(1.0, 0.0), H_flake, 0.92, 0.125 + 0.03 * edgeAberr, 0.14);
  float gAS = evalFlakeGlint(flakeCellA - vec2(1.0, 0.0), H_flake, 0.92, 0.125 + 0.03 * edgeAberr, 0.14);
  float gAE = evalFlakeGlint(flakeCellA + vec2(0.0, 1.0), H_flake, 0.92, 0.125 + 0.03 * edgeAberr, 0.14);
  float gAW = evalFlakeGlint(flakeCellA - vec2(0.0, 1.0), H_flake, 0.92, 0.125 + 0.03 * edgeAberr, 0.14);
  float silkySheen = (gA0 * 0.32 + (gAN + gAS + gAE + gAW) * 0.17);
  float microSpark = pow(max(0.0001, gA0), 4.2) * (1.0 - 0.72 * frostWeight);
  vec3 sheenTint = mix(candyDye * 1.10, vec3(1.20, 0.82, 0.40), mix(0.42, 0.28, lightSub));

  // Off-axis Coma on bevel metallic flakes
  vec3 comaFlakeRad = vec3(0.0);
  if (inBevel > 0.02) {
    vec2 comaCell = floor((sampleAt - n2 * (0.84 * tBevel * pxPerDp)) / (0.52 * pxPerDp));
    float comaHead = evalFlakeGlint(comaCell, H_flake, 0.92, 0.145, 0.16);
    vec2 comaCell2 = floor((sampleAt - n2 * (1.60 * tBevel * pxPerDp)) / (0.52 * pxPerDp));
    float comaTail = evalFlakeGlint(comaCell2, H_flake, 0.92, 0.21, 0.18);
    vec3 comaTintHead = mix(sheenTint, vec3(0.92, 0.96, 1.18), 0.30 * dispScale);
    vec3 comaTintTail = mix(sheenTint, vec3(1.34, 0.76, 0.32), 0.55 * dispScale);
    comaFlakeRad = (comaTintHead * comaHead * 0.14 + comaTintTail * comaTail * 0.09) * edgeAberr * (1.0 - 0.65 * frostWeight);
  }

  // Deeper suspended metallic layer (shorter parallax for thinner crystal)
  vec2 deepParallax = T_viewIn.xy * (0.72 * pxPerDp);
  vec2 flakeCellB = floor((sampleAt + deepParallax) / (0.80 * pxPerDp) + vec2(37.2, 19.7));
  float gB0 = evalFlakeGlint(flakeCellB, H_flake, 1.18, 0.105 + 0.03 * edgeAberr, 0.18);
  float gBN = evalFlakeGlint(flakeCellB + vec2(1.0, 0.0), H_flake, 1.18, 0.138, 0.18);
  float gBS = evalFlakeGlint(flakeCellB - vec2(1.0, 0.0), H_flake, 1.18, 0.138, 0.18);
  float deepSheen = gB0 * 0.50 + (gBN + gBS) * 0.25;
  vec3 deepTint = candyDye * candyDye * vec3(1.32, 0.94, 0.54);

  float flakeScale = mix(0.88, 0.28, lightSub) * isEnamel;
  vec3 flakeRadiance = uSparkleAmt * flakeScale * flakeDensity * E_flakeIn
      * (sheenTint * (silkySheen * 0.24 + microSpark * 0.26)
         + comaFlakeRad
         + deepTint * (deepSheen * 0.24 * (1.0 - 0.45 * frostWeight)));

  vec3 transmittedRadiance = (baseReflectance + flakeRadiance) * beerGlass * T_enter;

  // --- 8. SECONDARY REFRACTION: RGB-DISPERSED SECOND-SURFACE GHOST + WARM AMBER CHROMATIC TIR CAUSTIC ---
  float F_internal = fresnelDielectric(clamp(N.z, 0.0, 1.0), nG, 1.0);
  vec3 beerGhost = exp(-sigmaGlass * (totalPath * 1.8));
  vec3 secondSurfaceGhost = vec3(0.0);
  if (inBevel > 0.01) {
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
    secondSurfaceGhost = (ghostSub * mix(0.22, 0.13, lightSub) * bevelDepthShade)
        * beerGhost * F_internal * inBevel * (1.0 - 0.45 * uMatteAmt);
  }

  // Secondary warm-amber chromatically dispersed TIR exit caustic along opposing lower-right beveled lip
  vec3 headerGlowLin = toLinear(clamp(uHeaderGlow * 1.8, 0.0, 1.0));
  vec3 warmAmberCaustic = vec3(1.32, 0.82, 0.30);
  float caustShift = 0.14 * dispScale;
  float cBandR = exp(-((eDp - (0.84 - caustShift)) * (eDp - (0.84 - caustShift))) / 0.56);
  float cBandG = exp(-((eDp - 0.84) * (eDp - 0.84)) / 0.56);
  float cBandB = exp(-((eDp - (0.84 + caustShift)) * (eDp - (0.84 + caustShift))) / 0.56);
  vec3 outerCausticRgb = vec3(cBandR, cBandG, cBandB);
  float pipedTirBase = inBevel * pow(max(0.0001, sideOpp), 1.65) * (0.30 + 0.70 * F_internal) * (1.0 - 0.40 * uMatteAmt);
  vec3 pipedCaustic = mix(headerGlowLin * 1.25, warmAmberCaustic, 0.68) * outerCausticRgb * pipedTirBase * mix(0.76, 0.48, lightSub);
  vec3 tirSpark = inBevel * F_internal * (0.15 + 0.85 * sideLit) * silkySheen * flakeDensity * uSparkleAmt * flakeScale * (1.0 - 0.50 * uMatteAmt)
      * mix(headerGlowLin, warmAmberCaustic, 0.55) * 0.58;

  vec3 internalRadiance = secondSurfaceGhost + pipedCaustic + tirSpark;

  // --- 9. FRONT-SURFACE REFLECTIONS: CRISP WARM-DAYLIGHT CRYSTAL (TILT-ONLY) + ARRIS GLINT + COMATIC FLARE ---
  float tiltReflX = uTilt.x * 0.42 * uSparkleAmt * uReflMoveAmt;
  float tiltReflY = uTilt.y * 0.30 * uSparkleAmt * uReflMoveAmt;
  vec3 R = reflect(-V, N);
  vec3 envRad = sampleSurroundingsRadiance(R, isoX, isoY, tiltReflX, tiltReflY, surfRough, uTopReflAmt);

  float ggxSide = cookTorranceGGX(N, V, Lside, surfRough, nG);
  float ggxComa = cookTorranceGGX(N, V, Lside, min(0.55, surfRough + 0.16), nG);
  float ggxBounce = cookTorranceGGX(N, V, Lbounce, max(0.28, surfRough), nG);
  float travelCoord = isoX - tiltReflX * 1.40;
  float et1 = (travelCoord + 1.15) / 2.10;
  float et2 = (travelCoord - 2.15) / 1.55;
  float edgeTravel = clamp(0.55 + 0.65 * exp(-(et1 * et1)) + 0.45 * exp(-(et2 * et2)), 0.30, 1.35);

  vec3 envRefl = envRad * F_enter * mix(1.0, mix(0.78, 0.64, inBevel), lightSub);
  float comaWing = ggxComa * inBevel * tBevel * abs(n2.x) * (1.0 - 0.55 * uMatteAmt);
  vec3 sideInPlaneSpec = vec3(1.75, 1.60, 1.35) * (ggxSide * (0.07 + 0.93 * inBevel * edgeTravel) + comaWing * 0.20)
      * mix(1.0, 0.72, lightSub);

  // Crisp directional specular catchlight along the upper-left polished 3D arris crease
  float arrisDistDp = abs(eDp - bevelDp);
  float arrisSpecBand = exp(-(arrisDistDp * arrisDistDp) / max(0.05, 0.14 * (1.0 + 3.0 * uMatteAmt)));
  vec3 arrisCreaseGlint = vec3(2.20, 2.04, 1.76) * arrisSpecBand * pow(max(0.0001, sideLit), 1.35)
      * F_enter * (1.0 - 0.68 * uMatteAmt) * mix(1.0, 0.76, lightSub);

  // Subtle cream-paper bounce tightly along the bottom outer bevel rim
  vec3 paperBounceRefl = creamPaperLin * (ggxBounce * 0.07 + 0.09 * bottomFacing * inBevel * tBevel * tBevel * F_enter.g)
      * smoothstep(0.20, 0.90, n2.y) * mix(1.0, 0.65, lightSub);
  vec3 satinSheen = frostWeight * vec3(0.24, 0.21, 0.18) * (0.10 + 0.90 * sideLit * edgeTravel) * mix(0.82, 0.48, lightSub);

  vec3 surfaceReflection = envRefl + sideInPlaneSpec + arrisCreaseGlint + paperBounceRefl + satinSheen;

  // --- 10. WAVE-OPTICAL FRESNEL EDGE DIFFRACTION & RAZOR-THIN POLISHED OUTER ARRIS ---
  float coherence = exp(-surfRough * surfRough * 7.5);
  float diffEnv = smoothstep(2.1, 0.16, eDp) * (0.12 + 0.88 * sideLit) * coherence;
  float fR = max(0.0, exp(-eDp * 0.72) * cos(eDp * 1.48 - 0.55)) * diffEnv;
  float fG = max(0.0, exp(-eDp * 0.73) * cos(eDp * 1.56 - 0.55)) * diffEnv;
  float fB = max(0.0, exp(-eDp * 0.75) * cos(eDp * 1.66 - 0.55)) * diffEnv;
  vec3 diffractionRad = vec3(fR, fG, fB) * F_enter * mix(0.08, 0.04, lightSub);

  float outerArris = smoothstep(mix(0.56, 0.86, uMatteAmt), 0.04, eDp);
  float arrisDir = clamp((0.96 * pow(max(0.0001, sideLit), 1.25) + 0.06) * edgeTravel, 0.0, 1.35);
  float lowerArrisBounce = smoothstep(0.35, 0.96, n2.y) * 0.14;
  vec3 outerArrisRad = (vec3(1.58, 1.44, 1.22) * arrisDir + creamPaperLin * lowerArrisBounce)
      * outerArris * F_enter * mix(0.95, 0.58, uMatteAmt);

  // --- 11. LINEAR RADIANCE -> FILMIC SHOULDER -> sRGB ---
  vec3 totalLinear = max(vec3(0.0), transmittedRadiance + internalRadiance + surfaceReflection + diffractionRad + outerArrisRad);
  vec3 finalSrgb = clamp(toSrgb(opticalToneMap(totalLinear)), 0.0, 1.0);

  gl_FragColor = vec4(finalSrgb, outerAlpha);
}
`;

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.78, 0.81, 0.81];
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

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
  themeRef.current = theme;
  finishRef.current = chamferFinish;
  materialRef.current = glassMaterial;
  topReflRef.current = topFaceReflection;
  tiltReflRef.current = tiltReflections;
  arCoatRef.current = arCoatingEnabled;

  const isLightweight = theme.id === 'field_draft';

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
      cornerRadiusDp: gl.getUniformLocation(prog, 'uCornerRadiusDp'),
      headerRgb: gl.getUniformLocation(prog, 'uHeaderRgb'),
      headerGlow: gl.getUniformLocation(prog, 'uHeaderGlow'),
      isSilverPlate: gl.getUniformLocation(prog, 'uIsSilverPlate'),
      reflMoveAmt: gl.getUniformLocation(prog, 'uReflMoveAmt'),
      matteAmt: gl.getUniformLocation(prog, 'uMatteAmt'),
      sparkleAmt: gl.getUniformLocation(prog, 'uSparkleAmt'),
      tilt: gl.getUniformLocation(prog, 'uTilt'),
      glassIor: gl.getUniformLocation(prog, 'uGlassIor'),
      glassSigma: gl.getUniformLocation(prog, 'uGlassSigma'),
      topReflAmt: gl.getUniformLocation(prog, 'uTopReflAmt'),
      arCoatAmt: gl.getUniformLocation(prog, 'uArCoatAmt'),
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

    const onPointerMove = (e: PointerEvent) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      tiltRef.current.tx = ((e.clientX / w) - 0.5) * 1.4;
      tiltRef.current.ty = ((e.clientY / h) - 0.5) * 1.1;
    };
    let refAlpha: number | null = null;
    let refBeta: number | null = null;
    let refGamma: number | null = null;
    const onOrientation = (e: DeviceOrientationEvent) => {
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
        const dGamma = e.gamma - refGamma;
        const dBeta = e.beta - refBeta;
        tiltRef.current.tx = Math.max(-1, Math.min(1, (dGamma + dAlpha * 0.45) / 28));
        tiltRef.current.ty = Math.max(-1, Math.min(1, dBeta / 28));
      }
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('deviceorientation', onOrientation, { passive: true });

    let rafId = 0;
    const render = () => {
      if (disposed) return;
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const targetW = Math.max(2, Math.round(rect.width * dpr));
      const targetH = Math.max(2, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const t = tiltRef.current;
      t.x += (t.tx - t.x) * 0.14;
      t.y += (t.ty - t.y) * 0.14;

      const curTheme = themeRef.current;
      const [hr, hg, hb] = hexToRgb01(curTheme.headerHex);
      const isSilver =
        curTheme.id === 'vintage_silver' || curTheme.id === 'material_honesty';
      const glowR = Math.min(1, hr * 0.72 + 0.24);
      const glowG = Math.min(1, hg * 0.62 + 0.16);
      const glowB = Math.min(1, hb * 0.45 + 0.08);
      const matteAmt =
        finishRef.current === 'matte' ? 1.0 : finishRef.current === 'satin' ? 0.35 : 0.0;
      const glassSpec = GLASS_MATERIALS[materialRef.current] ?? GLASS_MATERIALS.float;

      gl.viewport(0, 0, targetW, targetH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, isSilver ? silverTex : enamelTex);
      gl.uniform1i(uLoc.pigmentTex, 0);

      gl.uniform2f(uLoc.bounds, targetW, targetH);
      gl.uniform1f(uLoc.pxPerDp, dpr);
      gl.uniform1f(uLoc.cornerRadiusDp, 22.0);
      gl.uniform3f(uLoc.headerRgb, hr, hg, hb);
      gl.uniform3f(uLoc.headerGlow, glowR, glowG, glowB);
      gl.uniform1f(uLoc.isSilverPlate, isSilver ? 1.0 : 0.0);
      gl.uniform1f(uLoc.reflMoveAmt, tiltReflRef.current ? 1.0 : 0.0);
      gl.uniform1f(uLoc.matteAmt, matteAmt);
      gl.uniform1f(uLoc.sparkleAmt, 1.0);
      gl.uniform2f(uLoc.tilt, t.x, t.y);
      gl.uniform3f(uLoc.glassIor, glassSpec.ior[0], glassSpec.ior[1], glassSpec.ior[2]);
      gl.uniform3f(uLoc.glassSigma, glassSpec.sigma[0], glassSpec.sigma[1], glassSpec.sigma[2]);
      gl.uniform1f(uLoc.topReflAmt, topReflRef.current ? 1.0 : 0.0);
      gl.uniform1f(uLoc.arCoatAmt, arCoatRef.current ? 1.0 : 0.0);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      rafId = requestAnimationFrame(render);
    };
    rafId = requestAnimationFrame(render);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('deviceorientation', onOrientation);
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
        className="relative max-w-5xl mx-auto rounded-[22px] overflow-hidden pointer-events-auto"
        style={{
          color: 'var(--rb-header-ink)',
          border: isLightweight ? '1px solid var(--rb-border)' : undefined,
          boxShadow: isLightweight
            ? '0 2px 8px rgba(18, 22, 26, 0.10)'
            : glassMaterial === 'float'
              ? '0 1px 2px rgba(24,18,16,0.22), 4px 8px 18px -8px rgba(24,18,16,0.34), 2px 5px 10px -4px rgba(34,128,98,0.20)'
              : glassMaterial === 'flint'
                ? '0 1px 2px rgba(24,18,16,0.22), 4px 8px 18px -8px rgba(24,18,16,0.34), 2px 5px 10px -4px rgba(212,170,104,0.18)'
                : '0 1px 2px rgba(24,18,16,0.22), 4px 8px 18px -8px rgba(24,18,16,0.32), 2px 4px 8px -4px rgba(244,248,252,0.18)',
          backgroundColor: webglReady && !isLightweight ? 'transparent' : 'var(--rb-header)',
        }}
      >
        {!isLightweight && (
          <canvas
            ref={canvasRef}
            aria-hidden="true"
            className="absolute inset-0 w-full h-full pointer-events-none rounded-[22px]"
          />
        )}
        <div className="relative z-10">{children}</div>
      </div>
    </header>
  );
};
