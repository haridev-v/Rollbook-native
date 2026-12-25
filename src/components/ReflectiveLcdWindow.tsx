import React, { useEffect, useRef, useState } from 'react';
import { Lightbulb } from 'lucide-react';
import { tiltSensorHub } from '../lib/tiltSensorHub';
import type { CameraPlateShape } from './HardwareShutterButton';

export type LcdBacklightTone = 'amber' | 'green';

export interface ReflectiveLcdWindowProps {
  plateShape: CameraPlateShape;
  cameraName: string;
  outerRadiusClass: string;
  innerRadiusClass: string;
  children: React.ReactNode;
}

export function resolveLcdBacklightTone(
  plateShape: CameraPlateShape,
  cameraName: string,
): LcdBacklightTone {
  const n = cameraName.toLowerCase();
  if (
    plateShape === 'nikon_modern_slr' ||
    n.includes('nikon') ||
    n.includes('pentax') ||
    n.includes('fujifilm')
  ) {
    return 'green';
  }
  return 'amber';
}

/**
 * Draws a crisp 7-segment ghost digit (all 7 ITO electrode bars faintly visible when inactive)
 */
function drawGhostDigit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  t: number,
) {
  const halfH = h * 0.5;
  const g = t * 0.65;
  // Horizontal bars: top, middle, bottom
  ctx.fillRect(x + g, y, w - g * 2, t);
  ctx.fillRect(x + g, y + halfH - t * 0.5, w - g * 2, t);
  ctx.fillRect(x + g, y + h - t, w - g * 2, t);
  // Vertical bars: TL, TR, BL, BR
  ctx.fillRect(x, y + g, t, halfH - g * 1.4);
  ctx.fillRect(x + w - t, y + g, t, halfH - g * 1.4);
  ctx.fillRect(x, y + halfH + g * 0.4, t, halfH - g * 1.4);
  ctx.fillRect(x + w - t, y + halfH + g * 0.4, t, halfH - g * 1.4);
}

/**
 * Physically modeled Reflective Twisted-Nematic (TN) Top-Plate Camera LCD:
 * 1. Front polariser: orientation-dependent dichroic reflection & subtle birefringence
 * 2. Liquid crystal layer: readability-clamped viewing-angle contrast shift
 * 3. Reflective backing: ambient-light-dependent transflective brushed-foil brightness
 * 4. Protective cover glass: crisp Fresnel specular reflection band gliding with tilt
 * 5. Segment electrodes: faint inactive ITO segment ghosts catching grazing tilt angles
 * 6. Backlight: optional warm Canon amber or Nikon emerald-green EL illumination
 * 7. Layer separation: true parallax + cast drop shadow from LC plane onto lower reflector
 */
export const ReflectiveLcdWindow: React.FC<ReflectiveLcdWindowProps> = ({
  plateShape,
  cameraName,
  outerRadiusClass,
  innerRadiusClass,
  children,
}) => {
  const tone = resolveLcdBacklightTone(plateShape, cameraName);
  const [backlightOn, setBacklightOn] = useState(false);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const bgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glassCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lcLayerRef = useRef<HTMLDivElement | null>(null);
  const lcShadowRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    const bgCanvas = bgCanvasRef.current;
    const glassCanvas = glassCanvasRef.current;
    if (!container || !bgCanvas || !glassCanvas) return;

    const bgCtx = bgCanvas.getContext('2d');
    const glCtx = glassCanvas.getContext('2d');
    if (!bgCtx || !glCtx) return;

    const releaseTilt = tiltSensorHub.acquire();
    let disposed = false;
    let rafId = 0;
    let lastTx = 99;
    let lastTy = 99;
    let lastW = 0;
    let lastH = 0;

    // World-fixed oblique room light matching MachinedDeckCard
    const BASE_LX = -0.66;
    const BASE_LY = -0.58;

    const renderFrame = (ts: number, force: boolean) => {
      if (disposed) return;
      const rect = container.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
      const w = Math.max(32, Math.round(rect.width * dpr));
      const h = Math.max(24, Math.round(rect.height * dpr));

      const tilt = tiltSensorHub.read(ts, true);
      const tx = Math.max(-1, Math.min(1, tilt.x));
      const ty = Math.max(-1, Math.min(1, tilt.y));

      const moved =
        Math.abs(tx - lastTx) > 0.004 ||
        Math.abs(ty - lastTy) > 0.004 ||
        w !== lastW ||
        h !== lastH;
      if (!force && !moved) return;

      lastTx = tx;
      lastTy = ty;
      lastW = w;
      lastH = h;

      if (bgCanvas.width !== w || bgCanvas.height !== h) {
        bgCanvas.width = w;
        bgCanvas.height = h;
      }
      if (glassCanvas.width !== w || glassCanvas.height !== h) {
        glassCanvas.width = w;
        glassCanvas.height = h;
      }

      // Tilt-transformed oblique room light direction
      const lx = BASE_LX + tx * 0.42;
      const ly = BASE_LY + ty * 0.36;
      const tiltMag = Math.min(1, Math.hypot(tx, ty));

      // --- 1. REFLECTIVE BACKING (ambient-light-dependent transflective silver diffuser + optional EL backlight) ---
      const ambientLift = Math.max(-0.08, Math.min(0.10, -(tx * 0.065 + ty * 0.085)));
      const sheenX = w * (0.34 - tx * 0.24);
      const sheenY = h * (0.28 - ty * 0.22);

      const backGrad = bgCtx.createRadialGradient(
        sheenX,
        sheenY,
        w * 0.06,
        w * 0.5,
        h * 0.5,
        Math.max(w, h) * 0.92,
      );

      if (backlightOn) {
        if (tone === 'amber') {
          // Authentic Canon EOS warm amber EL top-plate illumination
          backGrad.addColorStop(0, '#F8B95B');
          backGrad.addColorStop(0.55, '#E79A39');
          backGrad.addColorStop(1, '#CC7C22');
        } else {
          // Authentic Nikon/Minolta emerald-green EL top-plate illumination
          backGrad.addColorStop(0, '#A5F0A8');
          backGrad.addColorStop(0.55, '#7AD886');
          backGrad.addColorStop(1, '#58B968');
        }
      } else {
        // Reflective sage-silver metallic foil backing modulated by ambient orientation
        const c0 = Math.round(202 + ambientLift * 28);
        const c1 = Math.round(189 + ambientLift * 26);
        const c2 = Math.round(172 + ambientLift * 24);
        backGrad.addColorStop(0, `rgb(${c0 - 5}, ${c0 + 5}, ${c0 - 7})`);
        backGrad.addColorStop(0.55, `rgb(${c1 - 6}, ${c1 + 4}, ${c1 - 8})`);
        backGrad.addColorStop(1, `rgb(${c2 - 6}, ${c2 + 3}, ${c2 - 8})`);
      }

      bgCtx.clearRect(0, 0, w, h);
      bgCtx.fillStyle = backGrad;
      bgCtx.fillRect(0, 0, w, h);

      // Anisotropic micro-brushed diffuser grain on the reflective backing
      const bandPos = 0.5 + (tx * 0.32 + ty * 0.18);
      const diffSheen = bgCtx.createLinearGradient(0, 0, w, h * 0.65);
      const s0 = Math.max(0.05, Math.min(0.85, bandPos - 0.24));
      const s1 = Math.max(0.10, Math.min(0.90, bandPos));
      const s2 = Math.max(0.15, Math.min(0.95, bandPos + 0.24));
      diffSheen.addColorStop(0, 'rgba(255, 255, 255, 0.0)');
      diffSheen.addColorStop(s0, 'rgba(255, 255, 255, 0.0)');
      diffSheen.addColorStop(s1, backlightOn ? 'rgba(255, 248, 224, 0.14)' : 'rgba(246, 252, 244, 0.18)');
      diffSheen.addColorStop(s2, 'rgba(255, 255, 255, 0.0)');
      diffSheen.addColorStop(1, 'rgba(255, 255, 255, 0.0)');
      bgCtx.fillStyle = diffSheen;
      bgCtx.fillRect(0, 0, w, h);

      // Edge-lit EL diffuser vignette when backlight is active
      if (backlightOn) {
        const elGlow = bgCtx.createLinearGradient(0, 0, w, 0);
        const edgeCol = tone === 'amber' ? 'rgba(255, 224, 152, 0.24)' : 'rgba(212, 255, 214, 0.24)';
        elGlow.addColorStop(0, edgeCol);
        elGlow.addColorStop(0.16, 'rgba(255, 255, 255, 0.0)');
        elGlow.addColorStop(0.84, 'rgba(255, 255, 255, 0.0)');
        elGlow.addColorStop(1, edgeCol);
        bgCtx.fillStyle = elGlow;
        bgCtx.fillRect(0, 0, w, h);
      }

      // --- 2. FAINT INACTIVE ITO SEGMENT ELECTRODES (subtle visibility shifting with viewing angle) ---
      // Inactive electrodes become slightly more visible at grazing viewing angles (real ITO dielectric step)
      const ghostAlpha = (backlightOn ? 0.045 : 0.052) + tiltMag * 0.028;
      bgCtx.save();
      bgCtx.fillStyle = backlightOn
        ? tone === 'amber'
          ? `rgba(74, 38, 6, ${ghostAlpha.toFixed(3)})`
          : `rgba(12, 56, 22, ${ghostAlpha.toFixed(3)})`
        : `rgba(26, 36, 30, ${ghostAlpha.toFixed(3)})`;
      bgCtx.strokeStyle = bgCtx.fillStyle;
      bgCtx.lineWidth = Math.max(0.8, 0.9 * dpr);

      // Shift electrode plane slightly opposite tilt for realistic cell depth
      const elecShiftX = -tx * 0.9 * dpr;
      const elecShiftY = -ty * 0.7 * dpr;
      bgCtx.translate(elecShiftX, elecShiftY);

      // Top-right ghost exposure scale & shutter/aperture 7-segment electrodes
      const segH = Math.max(10 * dpr, h * 0.14);
      const segW = segH * 0.56;
      const segT = Math.max(1.1 * dpr, segH * 0.14);
      const startX = w * 0.50;
      const topY = h * 0.11;
      for (let i = 0; i < 4; i++) {
        drawGhostDigit(bgCtx, startX + i * (segW + 2.5 * dpr), topY, segW, segH, segT);
      }
      // Subtle inactive exposure-compensation scale ticks along bottom edge of glass
      const scaleY = h - 7.5 * dpr;
      const scaleX0 = w * 0.10;
      const scaleStep = Math.max(6 * dpr, (w * 0.42) / 10);
      for (let i = 0; i <= 10; i++) {
        const tickH = i % 5 === 0 ? 3.8 * dpr : 2.1 * dpr;
        bgCtx.fillRect(scaleX0 + i * scaleStep, scaleY - tickH, 1.1 * dpr, tickH);
      }
      // Faint inactive metering mode brackets & battery outline in top-left/mid-right
      bgCtx.strokeRect(w * 0.85, topY + 1 * dpr, 9.5 * dpr, 5.5 * dpr);
      bgCtx.fillRect(w * 0.85 + 9.5 * dpr, topY + 2.4 * dpr, 1.4 * dpr, 2.7 * dpr);
      bgCtx.restore();

      // --- 3. LAYER SEPARATION (PARALLAX + CAST LCD DROP SHADOW ONTO REFLECTOR) & TN VIEWING-ANGLE CONTRAST ---
      // Real reflective LCD: characters sit ~0.8mm above the silvered reflector, casting a crisp subtle offset shadow!
      const parallaxX = tx * 1.35;
      const parallaxY = ty * 1.05;
      const shadowX = -lx * 1.45 - tx * 0.75;
      const shadowY = -ly * 1.35 - ty * 0.65;

      // Liquid-crystal viewing-angle contrast modulation (STRICTLY clamped within [0.87, 1.0] for full readability!)
      // TN LC axis has optimal contrast slightly forward-tilted (ty ~ 0.15) and softens gently at steep angles
      const offAxisPenalty = Math.max(0, Math.hypot(tx * 0.85, (ty - 0.12) * 0.95) - 0.15);
      const lcOpacity = Math.max(0.87, Math.min(1.0, 0.99 - offAxisPenalty * 0.12));

      if (lcLayerRef.current) {
        lcLayerRef.current.style.transform = `translate3d(${parallaxX.toFixed(2)}px, ${parallaxY.toFixed(2)}px, 0)`;
        lcLayerRef.current.style.opacity = lcOpacity.toFixed(3);
      }
      if (lcShadowRef.current) {
        lcShadowRef.current.style.transform = `translate3d(${(parallaxX + shadowX).toFixed(2)}px, ${(parallaxY + shadowY).toFixed(2)}px, 0)`;
        lcShadowRef.current.style.opacity = (backlightOn ? 0.15 : 0.22).toFixed(2);
      }

      // --- 4. FRONT POLARISER (orientation-dependent dichroic reflection) + PROTECTIVE COVER GLASS SPECULAR ---
      glCtx.clearRect(0, 0, w, h);

      // A. Orientation-dependent front polariser reflection (45° crossed polariser axis modulation)
      const tiltAngle = Math.atan2(ty, tx);
      // Polariser axis at 45° (PI/4): intensity varies smoothly with orientation relative to polariser axis
      const polAlign = 0.5 + 0.5 * Math.cos(2 * (tiltAngle - Math.PI * 0.25));
      const polStrength = (0.04 + 0.10 * polAlign * (0.35 + 0.65 * tiltMag)) * (backlightOn ? 0.65 : 1.0);
      const polGrad = glCtx.createLinearGradient(
        w * (0.05 + tx * 0.20),
        0,
        w * (0.95 + tx * 0.20),
        h,
      );
      // Subtle dichroic cool-teal / violet-silver interference tint typical of iodine-PVA front polarisers
      polGrad.addColorStop(0, `rgba(218, 240, 236, ${(polStrength * 0.95).toFixed(3)})`);
      polGrad.addColorStop(0.45, `rgba(196, 212, 228, ${(polStrength * 0.42).toFixed(3)})`);
      polGrad.addColorStop(1, `rgba(224, 218, 234, ${(polStrength * 0.72).toFixed(3)})`);
      glCtx.fillStyle = polGrad;
      glCtx.fillRect(0, 0, w, h);

      // B. Protective mineral cover glass subtle crisp specular reflection band gliding with tilt
      const specCenter = 0.26 - tx * 0.26 - ty * 0.18;
      const gSpec = glCtx.createLinearGradient(0, 0, w * 0.85, h);
      const p0 = Math.max(0.0, Math.min(0.88, specCenter - 0.16));
      const p1 = Math.max(0.02, Math.min(0.92, specCenter));
      const p2 = Math.max(0.06, Math.min(0.98, specCenter + 0.14));
      gSpec.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
      gSpec.addColorStop(p0, 'rgba(255, 255, 255, 0.06)');
      gSpec.addColorStop(p1, `rgba(255, 255, 255, ${(0.24 + 0.12 * tiltMag).toFixed(3)})`);
      gSpec.addColorStop(p2, 'rgba(255, 255, 255, 0.0)');
      gSpec.addColorStop(0.82, 'rgba(255, 255, 255, 0.0)');
      gSpec.addColorStop(1, 'rgba(255, 255, 255, 0.10)');
      glCtx.fillStyle = gSpec;
      glCtx.fillRect(0, 0, w, h);
    };

    const loop = (ts: number) => {
      if (disposed) return;
      renderFrame(ts, false);
      rafId = requestAnimationFrame(loop);
    };

    renderFrame(performance.now(), true);
    rafId = requestAnimationFrame(loop);

    const ro = new ResizeObserver(() => renderFrame(performance.now(), true));
    ro.observe(container);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro.disconnect();
      releaseTilt();
    };
  }, [backlightOn, tone]);

  return (
    <div
      className={`flex-1 min-w-0 p-[2.5px] ${outerRadiusClass}`}
      style={{
        background:
          'linear-gradient(155deg, rgba(16, 20, 20, 0.92) 0%, rgba(42, 47, 46, 0.84) 55%, rgba(14, 18, 18, 0.94) 100%)',
        boxShadow:
          'inset 0 2px 3.5px rgba(8, 10, 12, 0.56), 0 1px 0 rgba(255, 255, 255, 0.72), 0 -0.5px 0 rgba(16, 20, 22, 0.34)',
      }}
    >
      <div
        ref={containerRef}
        className={`relative w-full h-full overflow-hidden px-3 py-2 ${innerRadiusClass}`}
        style={{
          boxShadow: backlightOn
            ? tone === 'amber'
              ? 'inset 0 2.5px 6px rgba(90, 44, 6, 0.42), inset 0 0 10px rgba(255, 198, 96, 0.36)'
              : 'inset 0 2.5px 6px rgba(10, 56, 22, 0.42), inset 0 0 10px rgba(140, 245, 152, 0.36)'
            : 'inset 0 3px 5.5px rgba(14, 20, 16, 0.44), inset 1.5px 0 3.5px rgba(14, 20, 16, 0.24), inset 0 -1px 2px rgba(255, 255, 255, 0.34)',
        }}
      >
        {/* Layers 1 & 2: Ambient-responsive reflective backing + faint inactive ITO segment electrodes */}
        <canvas
          ref={bgCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-0"
        />

        {/* Layer 3a: Physical LC-to-reflector cast shadow (layer separation depth cue) */}
        <div
          ref={lcShadowRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 px-3 py-2 z-[5] select-none"
          style={{
            filter: 'brightness(0) blur(0.45px)',
            opacity: 0.2,
            willChange: 'transform',
          }}
        >
          {children}
        </div>

        {/* Layer 3b: Active Twisted-Nematic liquid crystal character & graphic plane (parallax + clamped contrast) */}
        <div
          ref={lcLayerRef}
          className="relative z-10 w-full h-full"
          style={{ willChange: 'transform, opacity' }}
        >
          {children}
        </div>

        {/* Layers 4 & 5: Front polariser dichroic reflection + protective mineral cover-glass specular */}
        <canvas
          ref={glassCanvasRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full z-20"
        />

        {/* Subtle recessed inner cover-glass rim edge highlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[21]"
          style={{
            boxShadow:
              'inset 0 0.75px 0 rgba(255, 255, 255, 0.62), inset 0 -0.5px 0 rgba(16, 22, 18, 0.22)',
          }}
        />

        {/* Optional top-plate EL backlight lamp micro-switch (amber / green) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setBacklightOn((prev) => !prev);
          }}
          aria-pressed={backlightOn}
          aria-label={backlightOn ? 'Turn off LCD backlight' : 'Turn on LCD backlight'}
          title={backlightOn ? 'LCD backlight on' : 'Toggle LCD backlight'}
          className="absolute top-1.5 right-1.5 z-30 p-1 rounded-md transition-colors cursor-pointer hover:bg-black/10"
          style={{
            color: backlightOn
              ? tone === 'amber'
                ? '#4A2404'
                : '#0C3B16'
              : 'rgba(26, 36, 30, 0.56)',
          }}
        >
          <Lightbulb className="w-3 h-3" strokeWidth={2.2} />
        </button>
      </div>
    </div>
  );
};
