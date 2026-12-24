import React, { useEffect, useRef, useState } from 'react';

interface MachinedDeckCardProps {
  paperHex: string;
  tiltReflections: boolean;
  className?: string;
  children: React.ReactNode;
}

/**
 * Directional pantograph-engraved ink style for primary camera/film titles and
 * mechanical exposure counter numerals (lit from upper-left -> crisp bright catchlight
 * along the bottom-right rim of the carved groove). Small secondary metadata stays flat
 * and crisp so readability never suffers.
 */
export const ENGRAVED_TITLE_STYLE: React.CSSProperties = {
  color: '#181C1B',
  textShadow: '0.5px 0.85px 0px rgba(253, 251, 246, 0.80)',
};

const VERTEX_SHADER_SRC = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Exact WebGL port of MachinedBody.kt: Authentic 1950s-60s German satin-chrome over brass
// camera top-plate finish (Kodak Retina Reflex III, Voigtlander Vitessa/Bessamatic, Leica M3).
// Features bead-blasted velvety satin-chrome pearl interior, warm nickel-brass grazing undertone,
// and gleaming lower-roughness turned chrome stepped bevel under the unified upper-left daylight.
const FRAGMENT_SHADER_SRC = `
precision highp float;

varying vec2 vUv;

uniform vec2 uBounds;
uniform float uPxPerDp;
uniform float uCornerRadiusDp;
uniform vec3 uPaperTint;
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

vec3 fresnelSchlickConductor(float cosTheta, vec3 F0) {
  float x = clamp(1.0 - cosTheta, 0.0, 1.0);
  float x2 = x * x;
  return F0 + (vec3(1.0) - F0) * (x2 * x2 * x);
}

// Isotropic GGX specular BRDF for bead-blasted satin-chrome pearl & bright-turned chrome bevel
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

// Studio environment bounce for the gleaming bright-chrome perimeter bevel & satin pearl wrap
vec3 sampleChromeEnv(vec3 R, float rough) {
  float blur = 0.06 + rough * 0.45;
  // Soft overhead + upper-left daylight softbox (gives authentic German silver-chrome wrap)
  float keyBox = smoothstep(-1.15 - blur, -0.55 + blur, R.x + 0.25 * R.y)
      * smoothstep(0.35 + blur, -0.45 - blur, R.y);
  // Subtle dark camera-room horizon band (what makes chrome look metallic instead of white paper!)
  float horizonBand = exp(-((R.y - 0.12) * (R.y - 0.12)) / (0.045 + rough * 0.22));
  vec3 skyCol = vec3(1.12, 1.07, 0.99);
  vec3 midSilver = vec3(0.76, 0.75, 0.72);
  vec3 darkRoom = vec3(0.28, 0.27, 0.26);
  vec3 env = mix(midSilver, darkRoom, horizonBand * mix(0.68, 0.16, rough));
  env += skyCol * keyBox * mix(0.62, 0.20, rough);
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

  // --- 3. ELECTROPLATED SATIN SILVER-CHROME OVER BRASS (TWO-LOBE CONDUCTOR BRDF) ---
  // Cool-warm platinum-nickel satin chrome base (Leica/Retina tone: slightly warmer & creamier than raw aluminum)
  vec3 chromeAlloySrgb = mix(vec3(0.858, 0.852, 0.832), clamp(uPaperTint * 0.92, 0.0, 1.0), 0.14);
  // Subtle champagne-nickel brass underplate whisper at grazing bevel angles & micro-pearl variation
  float pearlVar = (beadFine - 0.5) * 0.022 + (beadMed - 0.5) * 0.014;
  vec3 F0_chrome = toLinear(clamp(chromeAlloySrgb * (1.0 + pearlVar * satinMask), vec3(0.05), vec3(0.97)));
  vec3 brassWhisper = toLinear(vec3(0.90, 0.84, 0.72));
  vec3 F0 = mix(F0_chrome, brassWhisper, (1.0 - ndotv) * 0.18 + inBevel * 0.08);
  vec3 F_view = fresnelSchlickConductor(ndotv, F0);

  // Signature German camera contrast: gleaming bright-chrome bevel (rough 0.16) vs velvety satin-pearl deck (rough 0.42)
  float surfRough = mix(0.42, 0.16, inBevel);
  float ndotlSide = clamp(dot(N, Lside), 0.0, 1.0);
  float ndotlKey = clamp(dot(N, Lkey), 0.0, 1.0);
  float ndotlBounce = clamp(dot(N, Lbounce), 0.0, 1.0);

  // Micro-pearl satin shimmer (tiny isotropic chrome-plated glass-bead micro-glints, restrained for effortless reading)
  vec2 beadCell = floor(dpXy * 1.45);
  vec3 bh = hash32(beadCell);
  vec3 nBead = normalize(vec3((bh.x - 0.5) * 0.85, (bh.y - 0.5) * 0.85, 1.0));
  vec3 H_key = normalize(Lkey + V);
  float beadAlign = clamp(dot(nBead, H_key), 0.0, 1.0);
  float pearlGlint = pow(max(0.0001, beadAlign), 18.0) * smoothstep(0.55, 0.96, bh.z) * satinMask * 0.045;

  // Soft silky studio metallic reflection wrap
  vec3 R = reflect(-V, N);
  vec3 envChrome = sampleChromeEnv(R, surfRough);

  // Broad velvety satin-chrome specular + tight bright-chrome bevel highlight
  float specSide = ggxSpec(N, V, Lside, surfRough);
  float specKey = ggxSpec(N, V, Lkey, mix(0.46, 0.20, inBevel));

  // Crisp machined step-groove occlusion (dark micro-shadow inside the recessed channel, bright catchlight on its lit wall)
  float stepShadow = 1.0 - stepGroove * 0.11;
  float bevelContrast = 1.0 + inBevel * (0.14 * sideLit - 0.28 * sideOpp - 0.04 * tBevel);

  vec3 warmDaylight = vec3(1.10, 1.04, 0.94);
  vec3 studioFill = vec3(0.97, 0.96, 0.95);
  vec3 paperBounce = toLinear(clamp(uPaperTint, vec3(0.2), vec3(0.98)));

  // Calm, velvety pearl interior luminance (dark engraved ink stays > 10:1 readable across every pixel)
  vec3 velvetBase = F0 * (
    warmDaylight * (0.18 + 0.22 * ndotlSide)
    + studioFill * (0.34 + 0.16 * ndotlKey)
    + envChrome * mix(0.32, 0.52, inBevel)
    + paperBounce * (0.06 * inBevel * ndotlBounce * smoothstep(0.2, 0.9, n2.y))
  ) * bevelContrast * stepShadow;

  vec3 chromeSpec = F_view * (
    warmDaylight * specSide * (0.032 + 0.42 * inBevel * sideLit)
    + studioFill * specKey * (0.040 + 0.14 * inBevel)
    + warmDaylight * pearlGlint
  );

  // Razor-crisp bright-chrome outer arris highlight (upper-left) & deep machined undercut (lower-right)
  float outerRim = smoothstep(0.80, 0.04, eDp);
  vec3 rimHighlight = F_view * warmDaylight * outerRim * pow(max(0.0001, sideLit), 1.30) * 0.36;
  float outerUndercut = 1.0 - outerRim * sideOpp * 0.30;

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
  tiltReflections,
  className = '',
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [webglReady, setWebglReady] = useState(true);

  const paperRef = useRef(paperHex);
  const tiltEnabledRef = useRef(tiltReflections);
  paperRef.current = paperHex;
  tiltEnabledRef.current = tiltReflections;

  const tiltRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });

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
      gl.viewport(0, 0, targetW, targetH);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uLoc.bounds, targetW, targetH);
      gl.uniform1f(uLoc.pxPerDp, dpr);
      gl.uniform1f(uLoc.cornerRadiusDp, 22.0);
      gl.uniform3f(uLoc.paperTint, pr, pg, pb);
      gl.uniform2f(uLoc.tilt, tiltRef.current.x, tiltRef.current.y);
      gl.uniform1f(uLoc.reflMoveAmt, tiltEnabledRef.current ? 1.0 : 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    // Draw on resize and whenever tilt coupling is active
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
    window.addEventListener('pointermove', onPointerMove, { passive: true });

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
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [paperHex, tiltReflections]);

  return (
    <div
      ref={containerRef}
      className={`relative rounded-[22px] overflow-hidden ${className}`}
      style={{
        boxShadow:
          '0 6px 18px -10px rgba(24, 18, 16, 0.24), 0 1px 4px -1px rgba(24, 18, 16, 0.12)',
        background: webglReady
          ? 'transparent'
          : 'linear-gradient(135deg, #EAE8E1 0%, #DFDCD4 52%, #D4D1C8 100%)',
      }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none rounded-[22px]"
      />
      <div className="relative z-10 h-full">{children}</div>
    </div>
  );
};
