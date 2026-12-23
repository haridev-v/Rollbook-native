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

// Monolithic single-piece chamfered solid-glass optical shader.
// Uses a single continuous height profile z(d) -> smooth normal N(d),
// real Snell refraction (n = 1.54) through one solid glass volume, unified
// GGX specular + studio reflection, and opposing internal caustic bounce.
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

// Evaluate the recessed substrate (pigment + embedded brushed-silver indicator) underneath the solid glass
vec3 evalSubstrate(vec2 coord, float pillCx, float radius, float pillHalfW, float pillHalfH, float pillR) {
  vec2 lo = vec2(1.0, 1.0);
  vec2 hi = max(lo, uBounds - vec2(1.0, 1.0));
  vec2 c = clamp(coord, lo, hi);

  vec2 pigUv = vec2(fract((c.x - uPlateShiftPx) / max(1.0, uBounds.x)), c.y / max(1.0, uBounds.y));
  vec3 pigCol = tintPigment(texture2D(uPigmentTex, pigUv).rgb);

  float d = pillSdf(c, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float silMask = 1.0 - smoothstep(-0.9, 0.9, d);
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

// Exact Snell refraction displacement through a solid slab of local optical thickness h
vec2 snellOffset(vec3 N, vec3 V, float ndotv, float ior, float thickness) {
  float eta = 1.0 / ior;
  float k = max(0.0, 1.0 - eta * eta * (1.0 - ndotv * ndotv));
  float f = eta * ndotv - sqrt(k);
  vec3 T = -eta * V + f * N;
  float scale = thickness / max(0.35, -T.z);
  float tz0 = -sqrt(max(0.1, 1.0 - eta * eta * (1.0 - V.z * V.z)));
  float scale0 = thickness / max(0.35, -tz0);
  return T.xy * scale - (-eta * V.xy) * scale0;
}

// Physically based GGX specular distribution
float ggxD(float ndoth, float roughness) {
  float a = max(0.035, roughness * roughness);
  float a2 = a * a;
  float denom = ndoth * ndoth * (a2 - 1.0) + 1.0;
  return a2 / (3.14159265 * denom * denom + 1e-5);
}

// Smooth C2 chamfer profile: returns vec2(normalized height z in [0..1], slope |dz/dd|)
// Single monolithic crystal cross-section: flat optical table -> smooth fillet -> chamfer plane -> outer edge roll
vec2 glassProfile(float d) {
  float bevelW = 0.22; // chamfer width as fraction of dock radius (~7px on 64px dock)
  if (d >= bevelW) {
    return vec2(1.0, 0.0);
  }
  // t = 0 at outer rim, t = 1 at top flat table
  float t = clamp(d / bevelW, 0.0, 1.0);
  // Smooth cubic-quintic transition into a crisp ~38 deg chamfer with micro-fillet at shoulder & rim
  // Height z(t) rises smoothly from 0 at rim to 1 at flat table with zero C1 kink
  float s = t * t * (3.0 - 2.0 * t);
  float z = mix(pow(t, 0.72), s, 0.55);
  // Exact analytical derivative dz/dt converted to physical slope dz/d_px
  float dzdt = mix(0.72 * pow(max(0.004, t), -0.28), 6.0 * t * (1.0 - t), 0.55);
  // Scale slope: flat at t=1 (slope=0), ~0.78 on mid-chamfer, rolling smoothly steeper right at the outer edge
  float shoulderFade = 1.0 - smoothstep(0.68, 1.0, t);
  float edgeRoll = smoothstep(0.22, 0.0, t) * 1.15;
  float slope = (0.72 * shoulderFade + edgeRoll) * clamp(dzdt * 0.85, 0.0, 2.4);
  return vec2(clamp(z, 0.0, 1.0), slope);
}

// Continuous physical studio environment (no hard overlays — sampled strictly via reflected vector R)
vec3 sampleStudioEnv(vec3 R, float parallax) {
  vec2 dir = R.xy + vec2(parallax * 0.28, 0.0);
  // Soft overhead skylight strip + subtle warm horizon bounce
  float skyGrad = smoothstep(-0.65, 0.85, -dir.y);
  float keyBox = exp(-pow((dir.x + 0.38) / 0.55, 2.0) - pow((dir.y + 0.52) / 0.34, 2.0));
  float fillBox = exp(-pow((dir.x - 0.62) / 0.72, 2.0) - pow((dir.y + 0.28) / 0.45, 2.0));
  float horizonDip = exp(-pow((dir.y - 0.12) / 0.24, 2.0));

  vec3 skyCol = mix(vec3(0.05, 0.055, 0.065), vec3(0.26, 0.25, 0.23), skyGrad);
  vec3 warmKey = vec3(1.00, 0.94, 0.84) * keyBox * 0.95;
  vec3 coolFill = vec3(0.84, 0.90, 0.96) * fillBox * 0.42;
  vec3 env = (skyCol + warmKey + coolFill) * (1.0 - 0.35 * horizonDip);
  return env;
}

float flakeGlint(vec2 cell, vec2 lightTilt, float width) {
  vec3 h = hash32(cell);
  float gate = smoothstep(0.62, 0.97, h.z);
  vec2 d = (h.xy - 0.5) * 1.15 - lightTilt;
  return exp(-dot(d, d) / width) * gate;
}

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);

  float radius = max(1.0, uBounds.y * 0.5);
  vec2 p = xy - uBounds * 0.5;
  float spanX = max(0.0, uBounds.x * 0.5 - radius);
  vec2 radial = p - vec2(clamp(p.x, -spanX, spanX), 0.0);
  float len = length(radial);

  float outerAlpha = 1.0 - smoothstep(radius - 0.8, radius + 0.35, len);
  if (outerAlpha <= 0.001) {
    gl_FragColor = vec4(0.0);
    return;
  }

  // Outward unit normal in the 2D stadium plane
  vec2 n2 = radial / max(0.0005, len);
  float d = clamp(1.0 - len / radius, 0.0, 1.0);
  float u = xy.x / max(1.0, uBounds.x);
  float v = xy.y / max(1.0, uBounds.y);
  float isoX = p.x / radius;
  float isoY = p.y / radius;

  // Single continuous glass surface height & slope
  vec2 prof = glassProfile(d);
  float heightZ = prof.x;
  float slope = prof.y;

  // Gentle optical crown across the flat top so the entire slab reads as one solid lens
  float bevelFactor = clamp(slope / 0.85, 0.0, 1.0);
  vec2 crownGrad = vec2(isoX * 0.008, isoY * 0.028) * (1.0 - bevelFactor * 0.7);
  float nz = inversesqrt(1.0 + slope * slope);
  vec3 N = normalize(vec3(n2.x * slope * nz + crownGrad.x, n2.y * slope * nz + crownGrad.y, nz));

  // View vector with gentle perspective across the dock width
  vec3 V = normalize(vec3((u - 0.5) * 0.16 - uTilt.x * 0.08, (v - 0.5) * 0.10 - uTilt.y * 0.06, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // Underlying recessed silver plate geometry
  float inset = radius * 0.1875;
  float cellW = (uBounds.x - 2.0 * inset) / 5.0;
  float pillCx = inset + (uShift + 0.5) * cellW;
  float pillHalfW = max(1.0, cellW * 0.5 - radius * 0.03125);
  float pillHalfH = max(1.0, radius - inset);
  float pillR = min(pillHalfH, radius * 0.75);

  // Continuous solid-glass Snell refraction (n = 1.54 optical glass) scaled by true local slab thickness
  float slabThick = radius * (0.14 + 0.24 * heightZ);
  vec2 offG = snellOffset(N, V, ndotv, 1.540, slabThick);
  vec2 offR = snellOffset(N, V, ndotv, 1.522, slabThick);
  vec2 offB = snellOffset(N, V, ndotv, 1.564, slabThick);

  vec2 sampleAt = xy + offG;
  vec2 sampleR = xy + offG + (offR - offG) * 2.2;
  vec2 sampleB = xy + offG + (offB - offG) * 2.2;

  vec3 subG = evalSubstrate(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  vec3 subCol = vec3(
    evalSubstrate(sampleR, pillCx, radius, pillHalfW, pillHalfH, pillR).r,
    subG.g,
    evalSubstrate(sampleB, pillCx, radius, pillHalfW, pillHalfH, pillR).b
  );

  // Optional Satin / Matte chamfer micro-scatter — smoothly weighted by bevel slope (no hard inner edge!)
  float chamferScatter = uMatteAmt * smoothstep(0.08, 0.85, bevelFactor);
  if (chamferScatter > 0.01) {
    vec3 mj = hash32(xy);
    float blurRad = 2.6 * chamferScatter;
    vec2 jit = (mj.xy - 0.5) * 1.8 * chamferScatter;
    vec3 b0 = evalSubstrate(sampleAt + jit, pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 b1 = evalSubstrate(sampleAt + vec2(blurRad, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 b2 = evalSubstrate(sampleAt - vec2(blurRad, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 b3 = evalSubstrate(sampleAt + vec2(0.0, blurRad), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 b4 = evalSubstrate(sampleAt - vec2(0.0, blurRad), pillCx, radius, pillHalfW, pillHalfH, pillR);
    vec3 frosted = (b0 + b1 + b2 + b3 + b4) * 0.20 + (mj.z - 0.5) * 0.022 * chamferScatter;
    subCol = mix(subCol, frosted, chamferScatter * 0.65);
  }

  // Refracted mask of the recessed silver indicator under the glass
  float pillDist = pillSdf(sampleAt, pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pillFeather = 0.9 + 1.8 * chamferScatter;
  float silver = 1.0 - smoothstep(-pillFeather, pillFeather, pillDist);
  float pigment = 1.0 - silver;

  // Soft internal ambient occlusion right beside the recessed silver inlay
  float pillAoDist = pillSdf(sampleAt - vec2(1.0, 1.4), pillCx, radius, pillHalfW, pillHalfH, pillR);
  float pillAo = smoothstep(3.6, -0.6, pillAoDist) * pigment;

  // True Beer-Lambert volume depth shading through the single solid glass body
  float pathLen = (0.45 + 0.55 * heightZ) / max(0.45, ndotv);
  vec3 volumeTint = mix(vec3(1.0), clamp(uDockRgb * 1.35 + vec3(0.18), 0.25, 1.0), pigment * 0.35);
  vec3 glassAtten = exp(-vec3(0.14, 0.22, 0.20) * pathLen * pigment);
  // Subtle natural directional volume shading across the whole slab (top-left lit, bottom-right deeper)
  vec3 Lkey = normalize(vec3(-0.42 + uTilt.x * 0.25, -0.62 + uTilt.y * 0.20, 0.66));
  vec3 Lrim = normalize(vec3(0.55, 0.58, 0.60));
  float bodyShade = 0.86 + 0.16 * clamp(dot(N, Lkey), 0.0, 1.0);
  // Subtle dark internal edge depth right at the very outer wall (total internal reflection darkening)
  float outerWallDark = 1.0 - 0.28 * smoothstep(0.07, 0.0, d) * (1.0 - 0.45 * uMatteAmt);

  vec3 rgb = subCol * volumeTint * glassAtten * bodyShade * outerWallDark * (1.0 - pillAo * 0.26);

  // Subtle metallic flake glint embedded inside the deep pigment substrate (visible through the glass)
  vec3 texBase = (
    evalSubstrate(sampleAt + vec2(1.4, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrate(sampleAt - vec2(1.4, 0.0), pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrate(sampleAt + vec2(0.0, 1.4), pillCx, radius, pillHalfW, pillHalfH, pillR) +
    evalSubstrate(sampleAt - vec2(0.0, 1.4), pillCx, radius, pillHalfW, pillHalfH, pillR)
  ) * 0.25;
  float flake = smoothstep(0.02, 0.085, dot(subG - texBase, vec3(0.2126, 0.7152, 0.0722)));
  vec2 flakeCell = floor((sampleAt - vec2(uPlateShiftPx, 0.0)) / 1.7);
  vec2 lightTilt = vec2(
    (uTilt.x * 0.55 + (u - 0.5) * 0.12 - 0.08) / 1.6,
    (uTilt.y * 0.55 + (v - 0.5) * 0.10 - 0.08) / 1.6
  );
  float glint = pow(max(0.0, flakeGlint(flakeCell, lightTilt, 0.036)), 1.4);
  vec3 flakeHue = mix(normalize(max(subG, vec3(0.08))), vec3(1.0, 0.92, 0.74), 0.40);
  rgb += pigment * uSparkleAmt * flake * glint * flakeHue * (1.0 - chamferScatter * 0.7) * 0.75;

  // Subtle brushed metal angle sheen on the recessed silver selector
  float pillSheen = silver * exp(-pow(((sampleAt.x - pillCx) / max(1.0, pillHalfW)) - uTilt.x * 0.75, 2.0) / 0.50);
  rgb += vec3(1.0, 0.96, 0.88) * pillSheen * 0.07;

  // Schlick Fresnel for optical crown/flint glass (F0 = 0.048)
  float fres = 0.048 + 0.952 * pow(1.0 - ndotv, 4.6);

  // Unified surface reflection of the continuous studio environment via R = reflect(-V, N)
  vec3 R = reflect(-V, N);
  float reflParallax = uReflMoveAmt * (uShift - 2.0) * 0.45 - uTilt.x * 0.35;
  vec3 envCol = sampleStudioEnv(R, reflParallax);
  // Roughness smoothly transitions from polished flat glass (0.14) to subtle satin/matte on the chamfer
  float surfRough = mix(0.14, mix(0.16, 0.44, uMatteAmt), bevelFactor);
  vec3 envSoft = mix(envCol, vec3(dot(envCol, vec3(0.30, 0.59, 0.11))) * vec3(1.02, 0.96, 0.88), chamferScatter * 0.55);

  // Physically based GGX specular from key light (top-left) — smoothly sweeps over the chamfer curvature
  vec3 Hkey = normalize(Lkey + V);
  float ndothKey = clamp(dot(N, Hkey), 0.0, 1.0);
  float specKey = ggxD(ndothKey, surfRough) * (0.048 + 0.952 * pow(1.0 - clamp(dot(Hkey, V), 0.0, 1.0), 5.0));

  // Secondary opposing internal glass caustic (light entering top-left, refracting & bouncing out lower-right chamfer)
  float oppMask = smoothstep(0.15, 0.92, dot(N.xy, normalize(vec2(0.58, 0.81))));
  float internalCaustic = oppMask * bevelFactor * (0.28 + 0.72 * fres) * (1.0 - 0.45 * uMatteAmt);
  vec3 causticCol = mix(uDockGlow * 2.2, vec3(1.0, 0.86, 0.64), 0.35);

  // Subtle top-left rim grazing Fresnel catchlight strictly at the physical chamfer edge
  float topLeftCatch = smoothstep(0.10, 0.95, dot(N.xy, normalize(vec2(-0.52, -0.85))));
  float bevelSheen = topLeftCatch * bevelFactor * fres * mix(0.95, 0.55, uMatteAmt);

  // Combine transmitted solid-glass volume + Fresnel reflection + unified GGX specular + internal caustic
  float reflWeight = mix(0.16, 0.82, fres) * mix(1.0, 0.55, silver);
  rgb = mix(rgb, rgb + envSoft * 0.85, reflWeight);
  rgb += vec3(1.00, 0.95, 0.86) * min(0.85, specKey * 0.24) * mix(1.0, 0.50, silver);
  rgb += vec3(1.00, 0.91, 0.74) * bevelSheen * mix(0.85, 0.42, silver);
  rgb += causticCol * internalCaustic * mix(0.55, 0.25, silver);

  // Crisp subtle outer physical rim hairline (only the true outer 1.2px edge of the cut crystal)
  float outerLip = smoothstep(1.6, 0.2, d * radius);
  float lipLight = 0.25 + 0.75 * clamp(dot(n2, normalize(vec2(-0.65, -0.76))), 0.0, 1.0);
  rgb += vec3(1.00, 0.92, 0.78) * outerLip * lipLight * mix(0.38, 0.22, uMatteAmt);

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
