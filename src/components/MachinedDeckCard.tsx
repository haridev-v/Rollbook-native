import React, { useEffect, useRef, useState } from 'react';

interface MachinedDeckCardProps {
  paperHex: string;
  headerHex?: string;
  tiltReflections: boolean;
  lightweight?: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Directional pantograph-engraved ink style for primary camera/film titles and
 * mechanical exposure counter numerals: subtle upper-left micro-cavity shadow +
 * crisp bright cool-silver catchlight along the bottom-right rim of the carved groove.
 */
export const ENGRAVED_TITLE_STYLE: React.CSSProperties = {
  color: '#161A19',
  textShadow: '-0.35px -0.5px 0px rgba(10, 14, 16, 0.34), 0.55px 0.9px 0px rgba(244, 248, 252, 0.84)',
};

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Exact WebGL port of MachinedBody.kt: Authentic 1960s Kodak Retina Reflex III (Stuttgart-Wangen)
// heavy German electroplated satin-chrome body finish. Uses pure measured Chromium F0 reflectance,
// bead-blasted cool-silver pearl satin interior, and gleaming bright-turned chrome stepped bevel.
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform vec2 uBounds;
uniform float uPxPerDp;
uniform float uCornerRadiusDp;
uniform vec3 uPaperTint;
uniform vec3 uHeaderTint;
uniform vec2 uTilt;
uniform float uReflMoveAmt;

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

float sdRoundRect(vec2 p, vec2 halfSize, float r) {
  vec2 q = abs(p) - max(vec2(1.0), halfSize - vec2(r));
  return length(max(q, vec2(0.0))) + min(max(q.x, q.y), 0.0) - r;
}

// Exact complex-IOR conductor Fresnel (n + ik) for electroplated Chromium (Cr)
vec3 fresnelConductorNK(float cosTheta, vec3 n, vec3 k) {
  float c = clamp(cosTheta, 0.001, 1.0);
  float c2 = c * c;
  vec3 n2k2 = n * n + k * k;
  vec3 twoNC = 2.0 * n * c;
  vec3 rs = (n2k2 - twoNC + vec3(c2)) / max(vec3(0.0001), n2k2 + twoNC + vec3(c2));
  vec3 rp = (n2k2 * c2 - twoNC + vec3(1.0)) / max(vec3(0.0001), n2k2 * c2 + twoNC + vec3(1.0));
  return clamp(0.5 * (rs + rp), 0.0, 1.0);
}

// Isotropic GGX specular BRDF + analytical Turquin/Kulla-Conty multi-scattering compensation
float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float ndh = clamp(dot(N, H), 0.0, 1.0);
  float ndv = clamp(dot(N, V), 0.001, 1.0);
  float ndl = clamp(dot(N, L), 0.001, 1.0);
  float a = max(0.04, rough * rough);
  float a2 = a * a;
  float dDen = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / max(0.00005, PI * dDen * dDen);
  float k = (rough + 1.0) * (rough + 1.0) * 0.125;
  float G = (ndv / (ndv * (1.0 - k) + k)) * (ndl / (ndl * (1.0 - k) + k));
  return clamp((D * G) / max(0.001, 4.0 * ndv * ndl), 0.0, 3.2);
}

// Lightweight analytical directional albedo E(ndotv, rough) for GGX multi-scatter energy conservation
float ggxMultiScatterGain(float ndotv, float rough) {
  float a = clamp(rough, 0.05, 0.95);
  float ess = clamp(1.0 - a * (0.28 + 0.42 * (1.0 - ndotv)), 0.45, 0.99);
  return (1.0 - ess) / max(0.35, ess);
}

// Studio environment bounce for Kodak Retina Reflex III gleaming chrome bevel & cool satin pearl wrap
vec3 sampleChromeEnv(vec3 R, float rough) {
  float blur = 0.06 + rough * 0.45;
  // Crisp overhead + upper-left daylight softbox (cool-neutral German satin-chrome wrap)
  float keyBox = smoothstep(-1.15 - blur, -0.55 + blur, R.x + 0.25 * R.y)
      * smoothstep(0.35 + blur, -0.45 - blur, R.y);
  // Crisp dark camera-room horizon band (gives bright-turned chrome unmistakable metallic contrast)
  float horizonBand = exp(-((R.y - 0.12) * (R.y - 0.12)) / (0.045 + rough * 0.22));
  vec3 skyCol = vec3(1.00, 1.02, 1.05);
  vec3 midSilver = vec3(0.62, 0.64, 0.67);
  vec3 darkRoom = vec3(0.18, 0.20, 0.22);
  vec3 env = mix(midSilver, darkRoom, horizonBand * mix(0.74, 0.20, rough));
  env += skyCol * keyBox * mix(0.66, 0.22, rough);
  return env;
}

void main() {
  vec2 xy = vec2(vUv.x * uBounds.x, (1.0 - vUv.y) * uBounds.y);
  float pxScale = max(0.5, uPxPerDp);
  vec2 dpXy = xy / pxScale;
  vec2 halfSize = uBounds * 0.5;
  vec2 p = xy - halfSize;
  float cornerR = clamp(uCornerRadiusDp * pxScale, 2.0, min(halfSize.x, halfSize.y));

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

  // --- 1. TWO-TIER MACHINED GERMAN TOP-PLATE PROFILE (RETINA REFLEX III / VOIGTLANDER / LEICA M3) ---
  // Outer bright-turned chrome bevel (0 -> 2.4dp) -> recessed hair-fine CNC parting step (2.85dp) -> velvety satin-chrome deck
  float bevelDp = 2.45;
  float inBevel = smoothstep(bevelDp + 0.42, bevelDp - 0.38, eDp);
  float tBevel = clamp(1.0 - eDp / bevelDp, 0.0, 1.0);
  // Crisp stepped bevel slope (gleaming turned chrome chamfer framing the flat bead-blasted deck)
  float chamferSlope = inBevel * mix(0.42, 0.92, pow(max(0.0001, tBevel), 1.20));

  // Fine recessed parting groove right inside the chrome chamfer (signature milled top-plate step)
  float stepCenter = bevelDp + 0.65;
  float stepDelta = eDp - stepCenter;
  float stepGroove = exp(-(stepDelta * stepDelta) / 0.14);
  float stepSlope = -stepDelta * stepGroove * 0.95;

  // Authentic glass-bead-blasted satin-chrome micro-peening (isotropic velvet pearl, zero scratchy aluminum lines!)
  float beadFine = valueNoise(dpXy * 1.95 + vec2(3.1, 7.7));
  float beadFineX = valueNoise((dpXy + vec2(0.45, 0.0)) * 1.95 + vec2(3.1, 7.7));
  float beadFineY = valueNoise((dpXy + vec2(0.0, 0.45)) * 1.95 + vec2(3.1, 7.7));
  float beadMed = valueNoise(dpXy * 0.58 + vec2(11.4, 2.3));
  // Subtle micro-peened normal perturbation on the satin deck (smoother on the bright-turned outer bevel!)
  float satinMask = 1.0 - inBevel * 0.72;
  vec2 beadNormal = vec2(beadFineX - beadFine, beadFineY - beadFine) * 0.24 * satinMask;

  // Classic gentle pressed-brass top-plate macro-crown (barely perceptible curvature that catches studio wrap light)
  vec3 N = normalize(vec3(
    n2.x * (chamferSlope + stepSlope) + (u - 0.5) * 0.042 + beadNormal.x,
    n2.y * (chamferSlope + stepSlope) + (v - 0.5) * 0.052 + beadNormal.y,
    1.0
  ));
  vec3 V = normalize(vec3((u - 0.5) * 0.16, (v - 0.5) * 0.11, 1.0));
  float ndotv = clamp(dot(N, V), 0.001, 1.0);

  // --- 2. UNIFIED PHYSICAL LIGHTING (UPPER-LEFT ~19 DEG WARM DAYLIGHT + STUDIO WRAP) ---
  vec3 Lside = normalize(vec3(-0.88 + uTilt.x * 0.24 * uReflMoveAmt, -0.34 + uTilt.y * 0.20 * uReflMoveAmt, 0.33));
  vec3 Lkey = normalize(vec3(-0.42 + uTilt.x * 0.18 * uReflMoveAmt, -0.52 + uTilt.y * 0.14 * uReflMoveAmt, 0.74));
  vec3 Lbounce = normalize(vec3(0.14, 0.90, 0.40));
  vec2 sideDir2 = normalize(Lside.xy);
  float sideLit = clamp(dot(n2, sideDir2), 0.0, 1.0);
  float sideOpp = clamp(-dot(n2, sideDir2), 0.0, 1.0);

  // --- 3. KODAK RETINA REFLEX III ELECTROPLATED SATIN CHROMIUM (EXACT COMPLEX-IOR n + ik) ---
  // Measured Chromium optical constants (Palik / Johnson & Christy at C=656nm, d=588nm, F=486nm):
  // n_Cr = (3.11, 3.21, 2.55), k_Cr = (4.35, 4.46, 4.18) -> authentic cool German satin-silver chrome.
  vec3 nCr = vec3(3.11, 3.21, 2.55);
  vec3 kCr = vec3(4.35, 4.46, 4.18);
  float pearlVar = (beadFine - 0.5) * 0.024 + (beadMed - 0.5) * 0.015;
  vec3 F0_cr = fresnelConductorNK(1.0, nCr, kCr) * (1.0 + pearlVar * satinMask);
  vec3 F_view = fresnelConductorNK(ndotv, nCr, kCr) * (1.0 + pearlVar * satinMask);
  vec3 F0 = mix(F0_cr, F0_cr * 1.04, inBevel * 0.45);

  // Signature Retina Reflex III contrast: gleaming bright-chrome bevel (rough 0.15) vs velvety satin-pearl deck (rough 0.42)
  float surfRough = mix(0.42, 0.15, inBevel);
  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlKey = clamp(dot(N, Lkey), 0.0, 1.0);
  float ndotlBounce = clamp(dot(N, Lbounce), 0.0, 1.0);

  // Micro-pearl satin shimmer (tiny isotropic chrome-plated glass-bead micro-glints, restrained for effortless reading)
  vec2 beadCell = floor(dpXy * 1.45);
  vec3 bh = hash32(beadCell);
  vec3 nBead = normalize(vec3((bh.x - 0.5) * 0.85, (bh.y - 0.5) * 0.85, 1.0));
  vec3 H_key = normalize(Lkey + V);
  float beadAlign = clamp(dot(nBead, H_key), 0.0, 1.0);
  float pearlGlint = pow(max(0.0001, beadAlign), 18.0) * smoothstep(0.55, 0.96, bh.z) * satinMask * 0.048;

  // Crisp studio metallic reflection wrap + subtle theme inter-reflection along top/bottom bevel rims
  vec3 R = reflect(-V, N);
  vec3 envChrome = sampleChromeEnv(R, surfRough);

  // Broad velvety satin-chrome specular + Kulla-Conty multi-scatter energy recovery for rough satin metal
  float specSide = ggxSpec(N, V, Lside, surfRough);
  float specKey = ggxSpec(N, V, Lkey, mix(0.46, 0.19, inBevel));
  float msGain = ggxMultiScatterGain(ndotv, surfRough);
  vec3 msComp = vec3(1.0) + F0 * msGain * mix(0.32, 0.12, inBevel);

  // True engraved cavity occlusion inside the milled parting groove + directional catchlight on its light-facing wall
  float grooveAo = 1.0 - stepGroove * (0.20 + 0.08 * sideOpp);
  float grooveLitWall = stepGroove * clamp(-stepDelta * 2.4, 0.0, 1.0) * sideLit;
  float bevelContrast = 1.0 + inBevel * (0.18 * sideLit - 0.34 * sideOpp - 0.05 * tBevel);

  vec3 keyDaylight = vec3(1.03, 1.02, 1.00);
  vec3 studioFill = vec3(0.94, 0.96, 1.00);
  vec3 paperBounce = toLinear(clamp(uPaperTint, vec3(0.2), vec3(0.98)));
  vec3 headerBounce = toLinear(clamp(uHeaderTint, vec3(0.08), vec3(0.98)));

  // Authentic Retina Reflex III satin-chrome body luminance (~#C6CACE-#CFD3D7): unmistakably cool German metal, >10:1 ink legibility
  vec3 velvetBase = F0 * msComp * (
    keyDaylight * (0.13 + 0.19 * ndotlSide)
    + studioFill * (0.25 + 0.15 * ndotlKey)
    + envChrome * mix(0.40, 0.62, inBevel)
    + paperBounce * (0.045 * inBevel * ndotlBounce * smoothstep(0.2, 0.9, n2.y))
    + headerBounce * (0.045 * inBevel * smoothstep(0.2, 0.9, -n2.y))
  ) * bevelContrast * grooveAo;

  vec3 chromeSpec = F_view * msComp * (
    keyDaylight * specSide * (0.032 + 0.44 * inBevel * sideLit)
    + studioFill * specKey * (0.040 + 0.15 * inBevel)
    + keyDaylight * (pearlGlint + grooveLitWall * 0.22)
  );

  // Razor-crisp bright-chrome outer arris highlight (upper-left) & deep machined undercut (lower-right)
  float outerRim = smoothstep(0.80, 0.04, eDp);
  vec3 rimHighlight = F_view * keyDaylight * outerRim * pow(max(0.0001, sideLit), 1.30) * 0.40;
  float outerUndercut = 1.0 - outerRim * sideOpp * 0.34;

  vec3 totalLin = max(vec3(0.0), (velvetBase + chromeSpec + rimHighlight) * outerUndercut);
  // Smooth satin highlight roll-off so highlights never bleach behind text
  vec3 hi = vec3(1.0) - exp(-max(vec3(0.0), totalLin - vec3(0.80)) * 1.15);
  vec3 mapped = mix(totalLin, vec3(0.80) + hi * 0.20, step(vec3(0.80), totalLin));
  vec3 finalSrgb = clamp(toSrgb(mapped), 0.0, 1.0);

  gl_FragColor = vec4(finalSrgb, outerAlpha);
}
`;

function hexToRgb01(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.97, 0.96, 0.95];
  const n = parseInt(clean, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export const MachinedDeckCard: React.FC<MachinedDeckCardProps> = ({
  paperHex,
  headerHex = '#C8CCD0',
  tiltReflections,
  lightweight = false,
  className = '',
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(!lightweight);

  const paperRef = useRef(paperHex);
  const headerRef = useRef(headerHex);
  const tiltEnabledRef = useRef(tiltReflections);
  paperRef.current = paperHex;
  headerRef.current = headerHex;
  tiltEnabledRef.current = tiltReflections;

  const tiltRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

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
      cornerRadiusDp: gl.getUniformLocation(prog, 'uCornerRadiusDp'),
      paperTint: gl.getUniformLocation(prog, 'uPaperTint'),
      headerTint: gl.getUniformLocation(prog, 'uHeaderTint'),
      tilt: gl.getUniformLocation(prog, 'uTilt'),
      reflMoveAmt: gl.getUniformLocation(prog, 'uReflMoveAmt'),
    };

    let disposed = false;
    const drawFrame = () => {
      if (disposed) return;
      const rect = container.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.0);
      const targetW = Math.max(2, Math.round(rect.width * dpr));
      const targetH = Math.max(2, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      const [pr, pg, pb] = hexToRgb01(paperRef.current);
      const [hr, hg, hb] = hexToRgb01(headerRef.current);
      gl.viewport(0, 0, targetW, targetH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uLoc.bounds, targetW, targetH);
      gl.uniform1f(uLoc.pxPerDp, dpr);
      gl.uniform1f(uLoc.cornerRadiusDp, 22.0);
      gl.uniform3f(uLoc.paperTint, pr, pg, pb);
      gl.uniform3f(uLoc.headerTint, hr, hg, hb);
      gl.uniform2f(uLoc.tilt, tiltRef.current.x, tiltRef.current.y);
      gl.uniform1f(uLoc.reflMoveAmt, tiltEnabledRef.current ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const ro = new ResizeObserver(() => drawFrame());
    ro.observe(container);

    let rafId = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (!tiltEnabledRef.current) return;
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      tiltRef.current.tx = ((e.clientX / w) - 0.5) * 1.4;
      tiltRef.current.ty = ((e.clientY / h) - 0.5) * 1.1;
    };
    let refAlpha: number | null = null;
    let refBeta: number | null = null;
    let refGamma: number | null = null;
    const onOrientation = (e: DeviceOrientationEvent) => {
      if (!tiltEnabledRef.current) return;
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
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('deviceorientation', onOrientation, { passive: true });

    const loop = () => {
      if (disposed) return;
      if (tiltEnabledRef.current) {
        const t = tiltRef.current;
        t.x += (t.tx - t.x) * 0.14;
        t.y += (t.ty - t.y) * 0.14;
        drawFrame();
      }
      rafId = requestAnimationFrame(loop);
    };
    drawFrame();
    rafId = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('deviceorientation', onOrientation);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [paperHex, headerHex, tiltReflections, lightweight]);

  return (
    <div
      ref={containerRef}
      className={`relative rounded-[22px] overflow-hidden ${className}`}
      style={{
        border: lightweight ? '1px solid rgba(90, 96, 102, 0.28)' : undefined,
        boxShadow: lightweight
          ? '0 2px 6px rgba(18, 22, 26, 0.10)'
          : '0 1px 2px rgba(18, 16, 14, 0.22), 3px 6px 14px -6px rgba(20, 18, 16, 0.28)',
        background: webglReady && !lightweight
          ? 'transparent'
          : 'linear-gradient(135deg, #D5D9DD 0%, #C7CBCF 52%, #B8BDC3 100%)',
      }}
    >
      {!lightweight && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none rounded-[22px]"
        />
      )}
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
