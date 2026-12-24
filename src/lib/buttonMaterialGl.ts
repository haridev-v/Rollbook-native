import React, { useEffect, useRef, useState } from 'react';
import { FIXED_UI_LIGHT_DIR, tiltSensorHub } from './tiltSensorHub';

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Physically-based Concentric CNC Lathe-Turned Metal Button Shader Engine
// Uses the exact same optical & concentric lathe engine as MachinedDeckCard / HeaderGlass:
// SDF rounded-rect diamond chamfer bevel, analytical concentric radial lathe groove normals
// (dRad / radDir / tanDir), Nyquist anti-aliasing, tangential anisotropic GGX butterfly sheen,
// complex-IOR conductor Fresnel, dual-angle raking studio light + 3 m warm overhead reception light.
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform vec2 uBounds;
uniform float uPxPerDp;
uniform float uRadiusDp;
uniform vec3 uBaseRgb;
uniform float uIsAccent;
uniform vec2 uTilt;
uniform vec3 uLightDir;

const float PI = 3.14159265;

float nyquistAtten(float freqPerDp, float pxPerDp) {
  float cyclesPerPx = freqPerDp / max(1.0, pxPerDp);
  return smoothstep(0.68, 0.18, cyclesPerPx);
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

vec3 metalToneMap(vec3 x) {
  vec3 a = max(vec3(0.0), x);
  vec3 hi = vec3(1.0) - exp(-max(vec3(0.0), a - vec3(0.76)) * 1.45);
  return mix(a, vec3(0.76) + hi * 0.24, step(vec3(0.76), a));
}

vec3 sampleButtonEnv(vec3 R, float rough) {
  float blur = 0.02 + rough * rough * 0.55 + rough * 0.14;
  float keyBox = smoothstep(-1.10 - blur, -0.44 + blur, R.x + 0.26 * R.y)
      * smoothstep(0.28 + blur, -0.46 - blur, R.y);
  float rimStrip = smoothstep(0.52 - blur, 0.86 + blur, R.x - 0.14 * R.y)
      * smoothstep(0.22 + blur, -0.34 - blur, R.y) * 0.52;
  float overheadBar = exp(-((R.y + 0.50) * (R.y + 0.50)) / (0.022 + rough * rough * 0.42 + rough * 0.08))
      * smoothstep(0.78, -0.44, R.x) * 0.48;
  float horizonBand = exp(-((R.y - 0.10) * (R.y - 0.10)) / (0.014 + rough * rough * 0.36 + rough * 0.07));

  vec3 midSilver = vec3(0.74, 0.76, 0.80);
  vec3 darkFlag = vec3(0.20, 0.22, 0.25);
  vec3 env = mix(midSilver, darkFlag, horizonBand * 0.58);
  env += vec3(1.14, 1.15, 1.18) * keyBox * 0.72;
  env += vec3(1.12, 0.99, 0.82) * overheadBar * 0.66;
  env += vec3(0.92, 0.98, 1.08) * rimStrip * 0.56;
  return env;
}

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);
  float pxScale = max(0.5, uPxPerDp);
  vec2 dpXy = xy / pxScale;
  vec2 halfSize = uBounds * 0.5;
  vec2 p = xy - halfSize;

  float cornerR = clamp(uRadiusDp * pxScale, 2.0, min(halfSize.x, halfSize.y));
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

  // Precision diamond-cut outer chamfer bevel (same horological profile as MachinedDeckCard)
  float bevelDp = 2.0;
  float inBevel = smoothstep(bevelDp + 0.30, bevelDp - 0.25, eDp);
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  float chamferSlope = inBevel * mix(0.46, 0.88, pow(max(0.0001, tBevel), 1.08));
  float satinMask = 1.0 - inBevel * 0.86;

  // Concentric CNC lathe-turned micro-grooves radiating from exact button center
  vec2 dialC = halfSize / pxScale;
  vec2 dRel = dpXy - dialC;
  float dRad = length(dRel);
  vec2 radDir = dRel / max(0.35, dRad);
  vec2 tanDir = vec2(-radDir.y, radDir.x);

  float aaLathe = nyquistAtten(0.88, pxScale);
  float aaHarm = nyquistAtten(1.76, pxScale);
  float phase1 = dRad * 5.4;
  float phase2 = dRad * 10.8 + 1.05;
  float latheWave = (sin(phase1) * 0.5 + 0.5) * aaLathe + 0.5 * (1.0 - aaLathe);
  float latheHarm = (sin(phase2) * 0.5 + 0.5) * aaHarm + 0.5 * (1.0 - aaHarm);
  // True analytical radial normal derivative (d/dr sin(k*r) = k*cos(k*r))
  float radialDeriv = cos(phase1) * 0.22 * aaLathe + cos(phase2) * 0.085 * aaHarm;
  float centerDamp = smoothstep(0.0, 1.4, dRad);
  vec2 latheGrad = radDir * (radialDeriv * centerDamp);
  float latheVar = ((latheWave - 0.5) * 0.068 + (latheHarm - 0.5) * 0.028) * centerDamp;
  float grooveAo = 1.0 - (1.0 - latheWave) * 0.085 * centerDamp * satinMask;

  vec3 N_macro = normalize(vec3(
    n2.x * chamferSlope + (u - 0.5) * 0.09,
    n2.y * chamferSlope + (v - 0.5) * 0.11,
    1.0
  ));
  vec3 N = normalize(vec3(
    N_macro.x + latheGrad.x * satinMask,
    N_macro.y + latheGrad.y * satinMask,
    1.0
  ));
  vec3 V = normalize(vec3((u - 0.5) * 0.20, (v - 0.5) * 0.16, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // World-fixed room lights rotated rigidly by device tilt:
  // Constant low-power diffuse overhead + two fixed oblique directional lights (upper-left key & lower-right cool rim)
  float axT = uTilt.x * 0.56;
  float ayT = uTilt.y * 0.50;
  float cxT = cos(axT), sxT = sin(axT);
  float cyT = cos(ayT), syT = sin(ayT);

  vec3 lw1 = normalize(vec3(uLightDir.x, uLightDir.y, 0.34));
  vec3 r1a = vec3(lw1.x * cxT + lw1.z * sxT, lw1.y, -lw1.x * sxT + lw1.z * cxT);
  vec3 Lside = normalize(vec3(r1a.x, r1a.y * cyT + r1a.z * syT, max(0.16, -r1a.y * syT + r1a.z * cyT)));

  vec3 lw1R = normalize(vec3(uLightDir.x * 1.05, uLightDir.y * 1.04, 0.24));
  vec3 r1r = vec3(lw1R.x * cxT + lw1R.z * sxT, lw1R.y, -lw1R.x * sxT + lw1R.z * cxT);
  vec3 Lrake = normalize(vec3(r1r.x, r1r.y * cyT + r1r.z * syT, max(0.14, -r1r.y * syT + r1r.z * cyT)));

  vec3 lw2 = normalize(vec3(-uLightDir.x * 0.88, -uLightDir.y * 0.80, 0.44));
  vec3 r2a = vec3(lw2.x * cxT + lw2.z * sxT, lw2.y, -lw2.x * sxT + lw2.z * cxT);
  vec3 Lrim = normalize(vec3(r2a.x, r2a.y * cyT + r2a.z * syT, max(0.18, -r2a.y * syT + r2a.z * cyT)));

  // Constant diffuse low-power illumination linked strictly to display plane normal
  vec3 L_overhead = vec3(0.0, 0.0, 1.0);

  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);

  // Grazing micro-facet contrast across concentric lathe grooves (lit windward ridges vs leeward troughs)
  float rakeDelta = clamp((dot(N, Lrake) - dot(N_macro, Lrake)) * 1.85, -0.26, 0.30) * satinMask;
  float rimCatch = clamp((dot(N, Lrim) - dot(N_macro, Lrim)) * 1.40, 0.0, 0.26) * satinMask;

  vec3 baseLin = toLinear(clamp(uBaseRgb, vec3(0.02), vec3(0.96)));
  vec3 F0 = clamp(baseLin * (1.0 + latheVar * satinMask), vec3(0.02), vec3(0.92));
  vec3 F_view = F0 + (vec3(1.0) - F0) * pow(1.0 - ndotv, 5.0);
  vec3 F_aniso = mix(F_view, mix(baseLin * 1.35 + vec3(0.18), vec3(0.86, 0.88, 0.91), 0.45), uIsAccent * 0.65);

  float surfRough = mix(0.21, 0.06, inBevel);
  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlRim = clamp(dot(N, Lrim), 0.0, 1.0);
  float ndotlOv = clamp(dot(N, L_overhead), 0.0, 1.0);

  vec3 R_dev = reflect(-V, N);
  vec3 R = normalize(vec3(R_dev.x - uTilt.x * 0.42, R_dev.y - uTilt.y * 0.34, R_dev.z));
  vec3 envCol = sampleButtonEnv(R, surfRough);

  // Iconic tangential anisotropic GGX butterfly reflection along concentric lathe circles driven by the two fixed oblique lights
  float specAnisoRad = anisoGGX(N, V, Lside, tanDir, 0.098, 0.46) * satinMask;
  float specAnisoRim = anisoGGX(N, V, Lrim, tanDir, 0.112, 0.50) * satinMask;
  float specSideIso = ggxSpec(N, V, Lside, surfRough);
  float specRimIso = ggxSpec(N, V, Lrim, 0.13);

  vec3 keyLight = vec3(1.06, 1.03, 0.99);
  vec3 warmLobby = vec3(1.02, 0.97, 0.90);
  vec3 coolRim = vec3(0.88, 0.95, 1.08);

  float bevelContrast = 1.0 + inBevel * (0.54 * sideLit - 0.58 * sideOpp - 0.04 * tBevel);
  float envWeight = mix(mix(0.40, 0.24, uIsAccent), 0.76, inBevel);
  float diffScale = mix(0.76, 1.04, uIsAccent);

  // Low-power display-normal diffuse fill + dominant dual world-fixed oblique directional lights
  vec3 baseRad = F0 * (
    warmLobby * (0.04 + 0.06 * ndotlOv) * diffScale
    + keyLight * (0.08 + 0.62 * ndotlSide) * diffScale
    + coolRim * ((0.04 + 0.34 * ndotlRim) * diffScale + rimCatch * 0.52)
    + envCol * envWeight
  ) * (1.0 + rakeDelta * 1.24) * bevelContrast * grooveAo;

  // Radial bowtie sheen scales down slightly on dark anodized accents so white button text stays razor-crisp
  float sheenScale = mix(1.0, 0.60, uIsAccent);
  vec3 specRad = F_aniso * (
    keyLight * specAnisoRad * (0.48 * sheenScale)
    + coolRim * specAnisoRim * (0.28 * sheenScale)
    + keyLight * specSideIso * (0.14 * sheenScale + 0.92 * inBevel * sideLit)
    + coolRim * specRimIso * (0.09 * sheenScale + 0.48 * inBevel * sideOpp)
  );

  // Crisp diamond-cut outer arris rim highlights from both fixed oblique directional lights
  float outerRim = smoothstep(0.85, 0.04, eDp);
  vec3 rimHighlight = F_aniso * (
    keyLight * pow(max(0.0001, sideLit), 1.15) * mix(0.74, 0.50, uIsAccent)
    + coolRim * pow(max(0.0001, sideOpp), 1.28) * mix(0.36, 0.26, uIsAccent)
  ) * outerRim;
  float outerUndercut = 1.0 - outerRim * sideOpp * 0.38;

  vec3 totalLin = max(vec3(0.0), (baseRad + specRad + rimHighlight) * outerUndercut);
  vec3 finalSrgb = clamp(toSrgb(metalToneMap(totalLin)), 0.0, 1.0);
  gl_FragColor = vec4(finalSrgb, outerAlpha);
}
`;

interface SharedButtonGlState {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  prog: WebGLProgram;
  uBounds: WebGLUniformLocation | null;
  uPxPerDp: WebGLUniformLocation | null;
  uRadiusDp: WebGLUniformLocation | null;
  uBaseRgb: WebGLUniformLocation | null;
  uIsAccent: WebGLUniformLocation | null;
  uTilt: WebGLUniformLocation | null;
  uLightDir: WebGLUniformLocation | null;
  lost: boolean;
}

let sharedGl: SharedButtonGlState | null = null;
let sharedInitFailed = false;

function getSharedButtonGl(): SharedButtonGlState | null {
  if (sharedInitFailed || typeof document === 'undefined') return null;
  if (sharedGl && !sharedGl.lost && !sharedGl.gl.isContextLost()) {
    return sharedGl;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const gl = canvas.getContext('webgl', {
    alpha: true,
    antialias: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
  });
  if (!gl) {
    sharedInitFailed = true;
    return null;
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
  if (!vs || !fs) {
    sharedInitFailed = true;
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) {
    sharedInitFailed = true;
    return null;
  }
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    sharedInitFailed = true;
    return null;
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

  const state: SharedButtonGlState = {
    canvas,
    gl,
    prog,
    uBounds: gl.getUniformLocation(prog, 'uBounds'),
    uPxPerDp: gl.getUniformLocation(prog, 'uPxPerDp'),
    uRadiusDp: gl.getUniformLocation(prog, 'uRadiusDp'),
    uBaseRgb: gl.getUniformLocation(prog, 'uBaseRgb'),
    uIsAccent: gl.getUniformLocation(prog, 'uIsAccent'),
    uTilt: gl.getUniformLocation(prog, 'uTilt'),
    uLightDir: gl.getUniformLocation(prog, 'uLightDir'),
    lost: false,
  };

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    state.lost = true;
  });

  sharedGl = state;
  return state;
}

function parseCssColorToRgb01(colorStr: string, fallback: [number, number, number]): [number, number, number] {
  const s = colorStr.trim();
  if (s.startsWith('#')) {
    const hex = s.slice(1);
    const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    if (full.length === 6) {
      const n = parseInt(full, 16);
      if (!Number.isNaN(n)) {
        return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      }
    }
  }
  const m = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) {
    return [
      Math.max(0, Math.min(1, parseFloat(m[1]) / 255)),
      Math.max(0, Math.min(1, parseFloat(m[2]) / 255)),
      Math.max(0, Math.min(1, parseFloat(m[3]) / 255)),
    ];
  }
  return fallback;
}

function readButtonFinishActive(): boolean {
  if (typeof document === 'undefined') return false;
  const root = document.documentElement;
  return root.dataset.buttonFinish === 'knurled' && root.dataset.tactileView !== 'off';
}

function useKnurledFinishActive(): boolean {
  const [active, setActive] = useState<boolean>(() => readButtonFinishActive());
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const sync = () => setActive(readButtonFinishActive());
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-button-finish', 'data-tactile-view'],
    });
    return () => mo.disconnect();
  }, []);
  return active;
}

interface ButtonKnurlLayerProps {
  accent?: boolean;
}

/**
 * Real GPU concentric CNC lathe-turned knurling surface layer for precision German & Japanese
 * camera buttons. Shares ONE single offscreen WebGL context across the entire app (zero WebGL
 * context pressure on mobile browsers) and blits directly into a lightweight 2D canvas.
 */
export const ButtonKnurlLayer: React.FC<ButtonKnurlLayerProps> = ({ accent = false }) => {
  const active = useKnurledFinishActive();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!active) return;
    const dstCanvas = canvasRef.current;
    if (!dstCanvas) return;
    const parent = dstCanvas.parentElement;
    if (!parent) return;

    // Never illuminate menu/dialog controls
    if (parent.closest('[data-ui-menu="true"]')) return;

    const ctx2d = dstCanvas.getContext('2d');
    if (!ctx2d) return;

    const releaseTilt = tiltSensorHub.acquire();
    let disposed = false;
    let rafId = 0;
    let lastTiltX = 99;
    let lastTiltY = 99;
    let lastW = 0;
    let lastH = 0;
    let lastColorKey = '';

    const draw = (ts: number, force: boolean) => {
      if (disposed) return;
      const rect = parent.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
      const w = Math.max(4, Math.round(rect.width * dpr));
      const h = Math.max(4, Math.round(rect.height * dpr));

      const rootStyle = getComputedStyle(document.documentElement);
      const colorCss = accent
        ? rootStyle.getPropertyValue('--rb-panel-active-top') || rootStyle.getPropertyValue('--rb-accent')
        : rootStyle.getPropertyValue('--rb-panel-mid');
      const tilt = tiltSensorHub.read(ts, true);

      const moved = Math.abs(tilt.x - lastTiltX) > 0.008 || Math.abs(tilt.y - lastTiltY) > 0.008;
      if (!force && !moved && w === lastW && h === lastH && colorCss === lastColorKey) {
        return;
      }

      const engine = getSharedButtonGl();
      if (!engine) return;

      lastTiltX = tilt.x;
      lastTiltY = tilt.y;
      lastW = w;
      lastH = h;
      lastColorKey = colorCss;

      if (dstCanvas.width !== w || dstCanvas.height !== h) {
        dstCanvas.width = w;
        dstCanvas.height = h;
      }
      if (engine.canvas.width !== w || engine.canvas.height !== h) {
        engine.canvas.width = w;
        engine.canvas.height = h;
      }

      const parsedRadius = parseFloat(getComputedStyle(parent).borderRadius) || 10;
      const rgb = parseCssColorToRgb01(
        colorCss,
        accent ? [0.15, 0.28, 0.34] : [0.81, 0.83, 0.85],
      );

      const { gl } = engine;
      gl.useProgram(engine.prog);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(engine.uBounds, w, h);
      gl.uniform1f(engine.uPxPerDp, dpr);
      gl.uniform1f(engine.uRadiusDp, parsedRadius);
      gl.uniform3f(engine.uBaseRgb, rgb[0], rgb[1], rgb[2]);
      gl.uniform1f(engine.uIsAccent, accent ? 1.0 : 0.0);
      gl.uniform2f(engine.uTilt, tilt.x, tilt.y);
      gl.uniform3f(engine.uLightDir, FIXED_UI_LIGHT_DIR[0], FIXED_UI_LIGHT_DIR[1], FIXED_UI_LIGHT_DIR[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      ctx2d.clearRect(0, 0, w, h);
      ctx2d.drawImage(engine.canvas, 0, 0, w, h);
    };

    const ro = new ResizeObserver(() => draw(performance.now(), true));
    ro.observe(parent);

    const loop = (ts: number) => {
      if (disposed) return;
      draw(ts, false);
      rafId = requestAnimationFrame(loop);
    };
    draw(performance.now(), true);
    rafId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      releaseTilt();
    };
  }, [active, accent]);

  if (!active) return null;

  return React.createElement('canvas', {
    ref: canvasRef,
    'aria-hidden': true,
    className: 'absolute inset-0 w-full h-full pointer-events-none',
    style: { borderRadius: 'inherit', zIndex: 0 },
  });
};
