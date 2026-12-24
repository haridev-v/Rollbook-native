/**
 * Process-wide TiltSensorHub & Fixed UI Scene Light Source for Rollbook Web.
 *
 * - Registers ONE deviceorientation + pointermove + visibilitychange listener for the
 *   entire application (auto-pausing in background tabs).
 * - Models lighting as a single fixed world-space directional light source for the
 *   entire UI (not owned by the bottom dock), driving:
 *     1) WebGL material shaders (DockGlass optical engine, HeaderGlass covering,
 *        MachinedDeckCard brushed metal decks) via zero-allocation draw-phase reads.
 *     2) Material UI controls (MachinedButton, DetentStepper, EngravedChip,
 *        .rb-machined-key, .rb-panel-btn, .rb-engraved-control) via epsilon-gated
 *        CSS custom properties — NEVER affecting background paper, menus, or text.
 */

export interface TiltSample {
  x: number;
  y: number;
}

/**
 * Single fixed world-space key light direction for all material UI elements.
 * Upper-left architectural light (normalized): x = -0.822, y = -0.441, z = 0.361.
 */
export const FIXED_UI_LIGHT_DIR: readonly [number, number, number] = [
  -0.822,
  -0.441,
  0.361,
];

/**
 * Overhead luxury hotel reception light source (~3 metres above the UI plane).
 * High z-component (0.965) models a 3 m ceiling height with gentle forward-left offset;
 * warm white (~3000K) linear RGB adds calm architectural hospitality radiance to all
 * material surfaces without illuminating background paper, menus, or text.
 */
export const OVERHEAD_RECEPTION_LIGHT_DIR: readonly [number, number, number] = [
  -0.14,
  -0.22,
  0.965,
];
export const OVERHEAD_RECEPTION_LIGHT_RGB: readonly [number, number, number] = [
  1.06,
  0.94,
  0.78,
];

class TiltSensorHub {
  private refCount = 0;
  private listening = false;
  private paused = false;

  private tx = 0;
  private ty = 0;
  private x = 0;
  private y = 0;
  private lastStepTs = 0;
  private lastCssX = 999;
  private lastCssY = 999;
  private lastCssEnabled: boolean | null = null;
  private lightRgbCss = '255, 250, 242';

  private refWorld: [number, number, number] | null = null;

  private readonly sample: TiltSample = { x: 0, y: 0 };

  private readonly onOrientation = (e: DeviceOrientationEvent) => {
    if (this.paused) return;
    if (typeof e.gamma === 'number' && typeof e.beta === 'number') {
      const deg = Math.PI / 180;
      const a = (typeof e.alpha === 'number' ? e.alpha : 0) * deg;
      const b = e.beta * deg;
      const g = e.gamma * deg;
      const cZ = Math.cos(a), sZ = Math.sin(a);
      const cX = Math.cos(b), sX = Math.sin(b);
      const cY = Math.cos(g), sY = Math.sin(g);

      // Singularity-free W3C Z-X'-Y'' 3D rotation matrix columns (device axes in world space)
      const x0 = cZ * cY - sZ * sX * sY;
      const x1 = sZ * cY + cZ * sX * sY;
      const x2 = -cX * sY;

      const y0 = -sZ * cX;
      const y1 = cZ * cX;
      const y2 = sX;

      const z0 = cZ * sY + sZ * sX * cY;
      const z1 = sZ * sY - cZ * sX * cY;
      const z2 = cX * cY;

      if (!this.refWorld) {
        this.refWorld = [z0, z1, z2];
      } else {
        // Gentle spherical nlerp adapts baseline posture smoothly with zero snaps
        const rx = this.refWorld[0] * 0.994 + z0 * 0.006;
        const ry = this.refWorld[1] * 0.994 + z1 * 0.006;
        const rz = this.refWorld[2] * 0.994 + z2 * 0.006;
        const rLen = Math.hypot(rx, ry, rz) || 1;
        this.refWorld[0] = rx / rLen;
        this.refWorld[1] = ry / rLen;
        this.refWorld[2] = rz / rLen;
      }

      // Project world baseline normal into current device frame (continuous across all 3D orientations)
      const [rwX, rwY, rwZ] = this.refWorld;
      const dx = x0 * rwX + x1 * rwY + x2 * rwZ;
      const dy = y0 * rwX + y1 * rwY + y2 * rwZ;
      this.tx = Math.tanh(-dx * 1.75);
      this.ty = Math.tanh(dy * 1.75);
    }
  };

  private readonly onPointerMove = (e: PointerEvent) => {
    if (this.paused) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    this.tx = Math.max(-1, Math.min(1, (e.clientX / w - 0.5) * 1.4));
    this.ty = Math.max(-1, Math.min(1, (e.clientY / h - 0.5) * 1.1));
  };

  private readonly onVisibilityChange = () => {
    this.paused = typeof document !== 'undefined' && document.hidden;
    if (this.paused) {
      this.tx = 0;
      this.ty = 0;
      this.refWorld = null;
    }
  };

  /** Syncs the fixed scene light's subtle color temperature (from active camera studio lighting). */
  setSceneLightColor(rgb: readonly [number, number, number]): void {
    const r = Math.round(Math.max(0.75, Math.min(1, rgb[0])) * 255);
    const g = Math.round(Math.max(0.75, Math.min(1, rgb[1])) * 255);
    const b = Math.round(Math.max(0.75, Math.min(1, rgb[2])) * 255);
    const next = `${r}, ${g}, ${b}`;
    if (next !== this.lightRgbCss) {
      this.lightRgbCss = next;
      if (typeof document !== 'undefined') {
        document.documentElement.style.setProperty('--rb-light-rgb', next);
      }
    }
  }

  acquire(): () => void {
    this.refCount += 1;
    if (this.refCount === 1) {
      this.attach();
    }
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.refCount = Math.max(0, this.refCount - 1);
      if (this.refCount === 0) {
        this.detach();
      }
    };
  }

  /** Optional subtle view nudge from pointer interaction without detaching the global light source */
  nudge(nx: number, ny: number): void {
    if (this.paused) return;
    this.tx = Math.max(-1, Math.min(1, nx));
    this.ty = Math.max(-1, Math.min(1, ny));
  }

  resetTarget(): void {
    this.tx = 0;
    this.ty = 0;
  }

  /**
   * Draw-phase read: advances smoothing at most once per frame timestamp, always publishes
   * unified scene lighting CSS variables for machined controls (epsilon-gated), and returns
   * a reusable mutable TiltSample (zeroed only when a specific caller like the bottom dock
   * disables tilt reflections).
   */
  read(ts: number, enabled: boolean): TiltSample {
    if (ts !== this.lastStepTs) {
      const dt = this.lastStepTs > 0 ? Math.min(0.05, Math.max(0.001, (ts - this.lastStepTs) / 1000)) : 0.016;
      this.lastStepTs = ts;
      const alpha = 1 - Math.exp(-dt * 11);
      if (!this.paused) {
        this.x += (this.tx - this.x) * alpha;
        this.y += (this.ty - this.y) * alpha;
      } else {
        this.x += (0 - this.x) * alpha;
        this.y += (0 - this.y) * alpha;
      }
      // Machined buttons always respond to tilt + fixed & 3 m overhead lighting
      this.syncMaterialLightCss(this.x, this.y, true);
    }
    this.sample.x = enabled ? this.x : 0;
    this.sample.y = enabled ? this.y : 0;
    return this.sample;
  }

  private syncMaterialLightCss(sx: number, sy: number, enabled: boolean): void {
    if (typeof document === 'undefined') return;
    if (
      this.lastCssEnabled === enabled &&
      Math.abs(sx - this.lastCssX) < 0.004 &&
      Math.abs(sy - this.lastCssY) < 0.004
    ) {
      return;
    }
    this.lastCssX = sx;
    this.lastCssY = sy;
    this.lastCssEnabled = enabled;

    // Effective incident light vector from the single fixed UI light source
    const lx = FIXED_UI_LIGHT_DIR[0] + sx * 0.26;
    const ly = FIXED_UI_LIGHT_DIR[1] + sy * 0.22;
    const len = Math.hypot(lx, ly, FIXED_UI_LIGHT_DIR[2]) || 1;
    const nx = lx / len;
    const ny = ly / len;

    // CSS linear-gradient angle pointing away from the fixed light (lit side -> shadow side)
    const angleDeg = (Math.atan2(-nx, ny) * 180) / Math.PI + 180;
    // Specular catchlight focal point on machined controls (clamped inside control face)
    const specX = Math.max(12, Math.min(88, 50 + nx * 62));
    const specY = Math.max(6, Math.min(72, 46 + ny * 54));
    // Directional bevel rim highlight (towards light) & cast shadow (away from light)
    const bevelX = (-nx * 1.15).toFixed(2);
    const bevelY = (-ny * 1.25).toFixed(2);
    const underX = (nx * 1.15).toFixed(2);
    const underY = (ny * 1.35).toFixed(2);
    const castX = (-nx * 1.85).toFixed(2);
    const castY = (-ny * 2.15).toFixed(2);

    // 3 m overhead warm-white reception downlight focal coordinates (subtle tilt parallax)
    const ovx = OVERHEAD_RECEPTION_LIGHT_DIR[0] + sx * 0.28;
    const ovy = OVERHEAD_RECEPTION_LIGHT_DIR[1] + sy * 0.26;
    const ovLen = Math.hypot(ovx, ovy, OVERHEAD_RECEPTION_LIGHT_DIR[2]) || 1;
    const ovSpecX = Math.max(20, Math.min(80, 50 + (ovx / ovLen) * 58));
    const ovSpecY = Math.max(8, Math.min(62, 34 + (ovy / ovLen) * 58));

    const root = document.documentElement.style;
    root.setProperty('--rb-light-angle', `${angleDeg.toFixed(1)}deg`);
    root.setProperty('--rb-spec-x', `${specX.toFixed(1)}%`);
    root.setProperty('--rb-spec-y', `${specY.toFixed(1)}%`);
    root.setProperty('--rb-overhead-x', `${ovSpecX.toFixed(1)}%`);
    root.setProperty('--rb-overhead-y', `${ovSpecY.toFixed(1)}%`);
    root.setProperty('--rb-bevel-x', `${bevelX}px`);
    root.setProperty('--rb-bevel-y', `${bevelY}px`);
    root.setProperty('--rb-undercut-x', `${underX}px`);
    root.setProperty('--rb-undercut-y', `${underY}px`);
    root.setProperty('--rb-cast-x', `${castX}px`);
    root.setProperty('--rb-cast-y', `${castY}px`);
    root.setProperty('--rb-light-rgb', this.lightRgbCss);
  }

  private attach(): void {
    if (this.listening || typeof window === 'undefined') return;
    this.listening = true;
    this.paused = typeof document !== 'undefined' && document.hidden;
    this.syncMaterialLightCss(0, 0, true);
    window.addEventListener('deviceorientation', this.onOrientation, { passive: true });
    window.addEventListener('pointermove', this.onPointerMove, { passive: true });
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
  }

  private detach(): void {
    if (!this.listening || typeof window === 'undefined') return;
    this.listening = false;
    window.removeEventListener('deviceorientation', this.onOrientation);
    window.removeEventListener('pointermove', this.onPointerMove);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.tx = 0;
    this.ty = 0;
    this.x = 0;
    this.y = 0;
    this.refWorld = null;
  }
}

export const tiltSensorHub = new TiltSensorHub();
