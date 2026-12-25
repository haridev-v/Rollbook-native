import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Camera as CameraIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Film,
  Gauge,
  Link2,
  Plus,
  RefreshCw,
  Snowflake,
  Thermometer,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  Camera,
  CatalogBundle,
  GuideArticle,
  Roll,
  Stage,
  ThemeSpec,
} from '../types/rollbook';
import { findCameraArt, findFilmArt, findFilmProfile } from '../lib/catalog';
import { getFilmStorageGuidance } from '../lib/filmStorage';
import { resolveThemeOptics } from '../lib/theme';
import {
  TactileTuning,
  runSpringAnimation,
  triggerTactileFeedback,
} from '../lib/tactileEngine';
import { filmInCamera, isCompatible, isRollAvailable, PhotoNeed } from '../lib/shelfStore';
import { CameraMaterialComposition } from '../lib/materialLibrary';
import { ENGRAVED_TITLE_STYLE, MachinedDeckCard } from './MachinedDeckCard';
import { ButtonKnurlLayer } from '../lib/buttonMaterialGl';
import {
  CameraPlateShape,
  HardwareShutterButton,
  ShutterButtonModel,
  cameraHasTopLcdDisplay,
  resolveCameraPlateShape,
  resolveShutterButtonModel,
} from './HardwareShutterButton';

interface TodayWorkspaceProps {
  mode: 'analog' | 'digital';
  cameras: Camera[];
  rolls: Roll[];
  catalog: CatalogBundle;
  photoNeed: PhotoNeed | null;
  theme: ThemeSpec;
  materialComposition?: CameraMaterialComposition;
  paperHex: string;
  headerHex: string;
  tiltReflections: boolean;
  lightweight: boolean;
  onSnoozeNeed: (kind: string) => void;
  onStepFrame: (rollId: string, delta: number) => void;
  onSetFrameCount: (rollId: string, count: number) => void;
  onUnloadRoll: (rollId: string, count: number) => void;
  onFinishRoll: (rollId: string, count: number) => void;
  onOpenLoadModal: (camera: Camera) => void;
  onOpenAddRoll: () => void;
  onOpenAddCamera: (digital: boolean) => void;
  onDeleteCamera: (cameraId: string) => void;
  onUpdateFieldNotes: (rollId: string, notes: string) => void;
  onOpenMeter: (camera?: Camera, roll?: Roll) => void;
  onImportPhotos: (ownerId: string, ownerLabel: string) => void;
  onOpenArticle: (article: GuideArticle) => void;
  onGoLab: () => void;
  onGoGallery: () => void;
  activeThemeCameraId?: string | null;
  equipmentAutoTheme?: boolean;
  onUseCameraTheme?: (camera: Camera) => void;
  tactileTuning: TactileTuning;
  hapticsEnabled: boolean;
  mechanicalSoundEnabled: boolean;
}

const CAROUSEL_GAP_PX = 12;

/**
 * Clean rounded-rectangular milled recessed carousel channel bed.
 * Leaves the sculptural Kodak Retina taper & hand-grip silhouette exclusively to the camera cards
 * gliding smoothly inside with zero mid-scroll corner clipping.
 */
const ContouredCarouselBed: React.FC<{
  children: React.ReactNode;
}> = ({ children }) => (
  <div
    className="relative p-1.5 rounded-[22px] overflow-hidden"
    style={{
      background:
        'linear-gradient(180deg, color-mix(in srgb, var(--rb-carousel-bed) 93%, black 7%) 0%, var(--rb-carousel-bed) 56%, color-mix(in srgb, var(--rb-carousel-bed) 92%, white 8%) 100%)',
      boxShadow:
        'inset 0 2.5px 5.5px rgba(16, 18, 20, 0.18), inset 0 -1px 0 rgba(255, 255, 255, 0.56)',
      border: '1px solid var(--rb-border)',
    }}
  >
    <div className="relative z-10">{children}</div>
  </div>
);

interface InfiniteMachinedCarouselProps {
  slides: Array<{
    key: string;
    content: React.ReactNode;
    gripModel?: 'flat_deck' | ShutterButtonModel;
    plateShape?: CameraPlateShape;
    shutterPressed?: boolean;
  }>;
  activeIndex: number;
  onActiveIndexChange: (index: number) => void;
  jumpToken?: { index: number; seq: number } | null;
  theme: ThemeSpec;
  materialComposition?: CameraMaterialComposition;
  paperHex: string;
  headerHex: string;
  tiltReflections: boolean;
  lightweight: boolean;
  continuousParallax: boolean;
  minHeightClass: string;
  ariaLabelPrefix: string;
  leftMeta?: React.ReactNode;
  animateReorder?: boolean;
  tactileTuning: TactileTuning;
  hapticsEnabled: boolean;
  mechanicalSoundEnabled: boolean;
}

/**
 * Distinct-card machined carousel with:
 * 1. Visible 12px card separation inside a recessed channel bed (.rb-carousel-bed)
 * 2. Bi-directional infinite wrap-around scrolling (swipe, wheel, desktop drag, & never-disabled chevrons)
 * 3. Seamless continuous underlying material parallax across distinct cards (or per-card locked texture on segmented themes)
 * 4. Strict WebGL context budgeting (only the visible card & immediate +/-1 neighbors run live WebGL shaders)
 */
const InfiniteMachinedCarousel: React.FC<InfiniteMachinedCarouselProps> = ({
  slides,
  activeIndex,
  onActiveIndexChange,
  jumpToken,
  theme,
  materialComposition,
  paperHex,
  headerHex,
  tiltReflections,
  lightweight,
  continuousParallax,
  minHeightClass,
  ariaLabelPrefix,
  leftMeta,
  animateReorder = false,
  tactileTuning,
  hapticsEnabled,
  mechanicalSoundEnabled,
}) => {
  const total = slides.length;
  const loopEnabled = total > 1;
  const copies = loopEnabled ? 3 : 1;

  const railRef = useRef<HTMLDivElement | null>(null);
  const [stridePx, setStridePx] = useState(420);
  const [railScrollLeft, setRailScrollLeft] = useState(0);
  const [cumulativeScrollPx, setCumulativeScrollPx] = useState(0);
  const [scrollParallax, setScrollParallax] = useState(0);
  const [centerSlot, setCenterSlot] = useState(loopEnabled ? total + activeIndex : 0);

  const lastScrollLeftRef = useRef(0);
  const cumulativeRef = useRef(0);
  const isRecenteringRef = useRef(false);
  const cancelSpringRef = useRef<(() => void) | null>(null);
  const [springActive, setSpringActive] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);
  const scrollIdleTimerRef = useRef<number | null>(null);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startScroll: number;
    lastX: number;
    lastTime: number;
    velocityPxPerSec: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startScroll: 0,
    lastX: 0,
    lastTime: 0,
    velocityPxPerSec: 0,
    moved: false,
  });

  // Spatial FLIP reorder state when roll ordering changes on camera switch
  const [reorderAnim, setReorderAnim] = useState<{
    phase: 'prepare' | 'play';
    slots: Record<number, { startX: number; zIndex: number; departing: boolean }>;
  } | null>(null);
  const prevKeysRef = useRef<string[]>(slides.map((s) => s.key));
  const prevActiveIndexRef = useRef<number>(activeIndex);
  const reorderTimersRef = useRef<{ raf1?: number; raf2?: number; timeout?: number }>({});

  const getSlotOffsetLeft = useCallback(
    (slotIdx: number): number => {
      const el = railRef.current;
      if (!el) return slotIdx * stridePx;
      const clamped = Math.max(0, Math.min(el.children.length - 1, slotIdx));
      const first = el.children[0] as HTMLElement | undefined;
      const child = el.children[clamped] as HTMLElement | undefined;
      if (first && child) return child.offsetLeft - first.offsetLeft;
      return slotIdx * stridePx;
    },
    [stridePx],
  );

  // Track exact fractional card stride directly from rendered flex children (eliminates cumulative subpixel drift across 25+ slides)
  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const measure = () => {
      const first = el.children[0] as HTMLElement | undefined;
      const second = el.children[1] as HTMLElement | undefined;
      if (first && second) {
        const delta = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
        if (delta > 100) {
          setStridePx(delta);
          return;
        }
      }
      const w = Math.max(200, el.getBoundingClientRect().width);
      setStridePx(w + CAROUSEL_GAP_PX);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [total]);

  // Position scroll rail dead-center onto the exact middle loop copy child when initialized or resized
  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const targetIdx = Math.max(0, Math.min(total - 1, activeIndex));
    const slot = loopEnabled ? total + targetIdx : targetIdx;
    const targetLeft = getSlotOffsetLeft(slot);
    isRecenteringRef.current = true;
    el.scrollLeft = targetLeft;
    lastScrollLeftRef.current = targetLeft;
    setRailScrollLeft(targetLeft);
    setCenterSlot(slot);
    requestAnimationFrame(() => {
      isRecenteringRef.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, loopEnabled, stridePx]);

  // Keep latest active index accessible before layout reorder calculations
  useEffect(() => {
    prevActiveIndexRef.current = activeIndex;
  }, [activeIndex]);

  // Animate card reordering spatially (FLIP glide) when camera switch reorders rolls
  const orderSignature = useMemo(() => slides.map((s) => s.key).join('|'), [slides]);
  useLayoutEffect(() => {
    const currentKeys = slides.map((s) => s.key);
    const prevKeys = prevKeysRef.current;
    prevKeysRef.current = currentKeys;

    if (!animateReorder || total <= 1 || prevKeys.length <= 1) return;

    const orderChanged =
      prevKeys.length === currentKeys.length &&
      prevKeys.some((k, idx) => currentKeys[idx] !== k);
    if (!orderChanged) return;

    const el = railRef.current;
    const prevCenterIdx = Math.max(0, Math.min(prevKeys.length - 1, prevActiveIndexRef.current));
    const prevFocusedKey = prevKeys[prevCenterIdx];
    const targetSlot = loopEnabled ? total : 0;

    // Synchronously anchor rail to slot 0 (newly prioritized roll) before browser paint
    if (el) {
      const targetLeft = getSlotOffsetLeft(targetSlot);
      isRecenteringRef.current = true;
      el.scrollLeft = targetLeft;
      lastScrollLeftRef.current = targetLeft;
      setRailScrollLeft(targetLeft);
      setCenterSlot(targetSlot);
      requestAnimationFrame(() => {
        isRecenteringRef.current = false;
      });
    }
    if (activeIndex !== 0) {
      onActiveIndexChange(0);
    }
    prevActiveIndexRef.current = 0;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    // Cancel any in-flight reorder animation timers
    const timers = reorderTimersRef.current;
    if (timers.raf1) cancelAnimationFrame(timers.raf1);
    if (timers.raf2) cancelAnimationFrame(timers.raf2);
    if (timers.timeout) window.clearTimeout(timers.timeout);

    // Compute exact FLIP starting offsets for the middle copy (and immediate neighbors)
    const middleCopy = loopEnabled ? 1 : 0;
    const slotMap: Record<number, { startX: number; zIndex: number; departing: boolean }> = {};
    for (let i = 0; i < total; i++) {
      const key = currentKeys[i];
      const oldIdx = prevKeys.indexOf(key);
      if (oldIdx === -1) continue;
      const slotIdx = middleCopy * total + i;

      if (key === prevFocusedKey && i !== 0) {
        // Departing card: start dead-center (pixel-identical to prior frame) and glide to new slot i
        slotMap[slotIdx] = {
          startX: -i * stridePx,
          zIndex: 1,
          departing: true,
        };
      } else if (i === 0 && key !== prevFocusedKey) {
        // Incoming newly prioritized card: glide in from the deck side where it previously lived
        const dir = oldIdx >= prevCenterIdx ? 1 : -1;
        slotMap[slotIdx] = {
          startX: dir * stridePx * 1.04,
          zIndex: 3,
          departing: false,
        };
      } else if (oldIdx !== i) {
        // Other reordered neighbor cards glide smoothly from their prior relative slot
        const relDelta = Math.max(-2, Math.min(2, oldIdx - prevCenterIdx - i));
        if (relDelta !== 0) {
          slotMap[slotIdx] = {
            startX: relDelta * stridePx,
            zIndex: 2,
            departing: false,
          };
        }
      }
    }

    if (Object.keys(slotMap).length === 0) return;

    setReorderAnim({ phase: 'prepare', slots: slotMap });
    timers.raf1 = requestAnimationFrame(() => {
      timers.raf2 = requestAnimationFrame(() => {
        setReorderAnim((curr) => (curr ? { ...curr, phase: 'play' } : null));
        timers.timeout = window.setTimeout(() => {
          setReorderAnim(null);
        }, tactileTuning.glideDurationMs + 30);
      });
    });

    return () => {
      if (timers.raf1) cancelAnimationFrame(timers.raf1);
      if (timers.raf2) cancelAnimationFrame(timers.raf2);
      if (timers.timeout) window.clearTimeout(timers.timeout);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderSignature, animateReorder, total, loopEnabled, stridePx]);

  // Calibrated damped-harmonic-oscillator spring scroll driven by active camera tactile engine
  const springToSlot = useCallback(
    (targetSlot: number, initialVelocityPxPerSec = 0) => {
      const el = railRef.current;
      if (!el || total <= 1 || stridePx <= 0) return;
      cancelSpringRef.current?.();
      setSpringActive(true);
      const targetLeft = getSlotOffsetLeft(targetSlot);
      cancelSpringRef.current = runSpringAnimation({
        from: el.scrollLeft,
        to: targetLeft,
        initialVelocity: initialVelocityPxPerSec,
        tuning: tactileTuning,
        onUpdate: (x) => {
          if (railRef.current) {
            railRef.current.scrollLeft = x;
          }
        },
        onComplete: () => {
          cancelSpringRef.current = null;
          if (railRef.current) {
            railRef.current.scrollLeft = getSlotOffsetLeft(targetSlot);
          }
          setSpringActive(false);
          triggerTactileFeedback(tactileTuning, 'carousel_settle', {
            hapticsEnabled,
            soundEnabled: mechanicalSoundEnabled,
          });
        },
      });
    },
    [total, stridePx, getSlotOffsetLeft, tactileTuning, hapticsEnabled, mechanicalSoundEnabled],
  );

  useEffect(() => () => cancelSpringRef.current?.(), []);

  // Support explicit programmatic jumps (e.g. "Show roll" or camera switch when order is unchanged)
  useEffect(() => {
    if (!jumpToken) return;
    if (total === 0) return;
    const clamped = ((jumpToken.index % total) + total) % total;
    onActiveIndexChange(clamped);
    const slot = loopEnabled ? total + clamped : clamped;
    springToSlot(slot, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpToken?.seq]);

  const handleScroll = useCallback(() => {
    const el = railRef.current;
    if (!el || total <= 1 || stridePx <= 0) return;
    if (isRecenteringRef.current) return;

    let current = el.scrollLeft;
    const delta = current - lastScrollLeftRef.current;
    cumulativeRef.current += delta;

    // Seamless infinite re-centering when crossing into outer clone bands (using exact DOM loop span)
    const firstEl = el.children[0] as HTMLElement | undefined;
    const midEl = el.children[total] as HTMLElement | undefined;
    const loopSpan =
      firstEl && midEl && midEl.offsetLeft > firstEl.offsetLeft
        ? midEl.offsetLeft - firstEl.offsetLeft
        : total * stridePx;
    if (current < loopSpan * 0.5) {
      isRecenteringRef.current = true;
      current += loopSpan;
      el.scrollLeft = current;
      requestAnimationFrame(() => {
        isRecenteringRef.current = false;
      });
    } else if (current >= loopSpan * 1.5) {
      isRecenteringRef.current = true;
      current -= loopSpan;
      el.scrollLeft = current;
      requestAnimationFrame(() => {
        isRecenteringRef.current = false;
      });
    }

    lastScrollLeftRef.current = current;
    const rawSlot = Math.round(current / Math.max(1, loopSpan / total));
    const wrappedIdx = ((rawSlot % total) + total) % total;

    setRailScrollLeft(current);
    setCumulativeScrollPx(cumulativeRef.current);
    setCenterSlot(rawSlot);
    setScrollParallax(Math.sin((cumulativeRef.current / Math.max(1, stridePx)) * 0.9) * 0.75);
    setIsScrolling(true);
    if (scrollIdleTimerRef.current) window.clearTimeout(scrollIdleTimerRef.current);
    scrollIdleTimerRef.current = window.setTimeout(() => {
      setIsScrolling(false);
    }, 220);
    if (wrappedIdx !== activeIndex) {
      onActiveIndexChange(wrappedIdx);
    }
  }, [total, stridePx, activeIndex, onActiveIndexChange]);

  useEffect(
    () => () => {
      if (scrollIdleTimerRef.current) window.clearTimeout(scrollIdleTimerRef.current);
    },
    [],
  );

  const stepBy = (delta: number) => {
    const el = railRef.current;
    if (!el || total <= 1) return;
    const currentSlot = Math.round(el.scrollLeft / Math.max(1, stridePx));
    const nextSlot = currentSlot + delta;
    const wrapped = ((nextSlot % total) + total) % total;
    onActiveIndexChange(wrapped);
    triggerTactileFeedback(tactileTuning, 'detent', {
      hapticsEnabled,
      soundEnabled: mechanicalSoundEnabled,
    });
    springToSlot(nextSlot, delta * 240);
  };

  const jumpToDot = (idx: number) => {
    const el = railRef.current;
    if (!el || total <= 1) return;
    onActiveIndexChange(idx);
    const targetSlot = loopEnabled ? total + idx : idx;
    triggerTactileFeedback(tactileTuning, 'detent', {
      hapticsEnabled,
      soundEnabled: mechanicalSoundEnabled,
    });
    springToSlot(targetSlot, 0);
  };

  // Desktop mouse drag-to-scroll with calibrated mechanical drag resistance & spring-back
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || e.button !== 0 || total <= 1) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, input, textarea, select')) return;
    const el = railRef.current;
    if (!el) return;
    cancelSpringRef.current?.();
    cancelSpringRef.current = null;
    setSpringActive(false);
    const now = performance.now();
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startScroll: el.scrollLeft,
      lastX: e.clientX,
      lastTime: now,
      velocityPxPerSec: 0,
      moved: false,
    };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragStateRef.current;
    if (!d.active) return;
    const dx = e.clientX - d.startX;
    if (!d.moved && Math.abs(dx) > 6) {
      d.moved = true;
      railRef.current?.setPointerCapture?.(d.pointerId);
    }
    if (d.moved && railRef.current) {
      const now = performance.now();
      const dtSec = Math.max(0.004, (now - d.lastTime) / 1000);
      const instVel = ((e.clientX - d.lastX) * tactileTuning.dragResistance) / dtSec;
      d.velocityPxPerSec = d.velocityPxPerSec * 0.55 + instVel * 0.45;
      d.lastX = e.clientX;
      d.lastTime = now;
      railRef.current.scrollLeft = d.startScroll - dx * tactileTuning.dragResistance;
    }
  };

  const endPointerDrag = () => {
    const d = dragStateRef.current;
    if (!d.active) return;
    if (d.moved && railRef.current) {
      railRef.current.releasePointerCapture?.(d.pointerId);
      const startSlot = Math.round(d.startScroll / Math.max(1, stridePx));
      const projectedScroll =
        railRef.current.scrollLeft - d.velocityPxPerSec * tactileTuning.velocityLookahead;
      const rawTargetSlot = Math.round(projectedScroll / Math.max(1, stridePx));
      const clampedSlot = Math.max(startSlot - 1, Math.min(startSlot + 1, rawTargetSlot));
      springToSlot(clampedSlot, -d.velocityPxPerSec);
    }
    d.active = false;
    d.moved = false;
  };

  const renderedSlots = useMemo(() => {
    const out: Array<{
      slotIdx: number;
      copy: number;
      slideIdx: number;
      key: string;
      content: React.ReactNode;
      gripModel?: 'flat_deck' | ShutterButtonModel;
      plateShape?: CameraPlateShape;
      shutterPressed?: boolean;
    }> = [];
    let slotIdx = 0;
    for (let copy = 0; copy < copies; copy++) {
      for (let i = 0; i < total; i++) {
        out.push({
          slotIdx,
          copy,
          slideIdx: i,
          key: `${copy}_${slides[i].key}`,
          content: slides[i].content,
          gripModel: slides[i].gripModel,
          plateShape: slides[i].plateShape,
          shutterPressed: slides[i].shutterPressed,
        });
        slotIdx++;
      }
    }
    return out;
  }, [copies, slides, total]);

  return (
    <div className="space-y-2">
      {/* Clean rounded-rectangular milled recessed channel bed */}
      <ContouredCarouselBed>
        <div
          ref={railRef}
          onScroll={handleScroll}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endPointerDrag}
          onPointerCancel={endPointerDrag}
          className={`flex gap-3 overflow-x-auto ${springActive ? 'snap-none' : 'snap-x snap-mandatory'} select-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden cursor-grab active:cursor-grabbing`}
        >
          {renderedSlots.map((slot) => {
            const flipInfo = reorderAnim?.slots[slot.slotIdx];
            const isNearActive =
              slot.slotIdx === centerSlot ||
              ((isScrolling || springActive) && Math.abs(slot.slotIdx - centerSlot) <= 1) ||
              Boolean(flipInfo?.departing);
            const continuousCardOffset =
              slot.slotIdx * stridePx - railScrollLeft + cumulativeScrollPx;

            const flipStyle: React.CSSProperties | undefined = flipInfo
              ? reorderAnim?.phase === 'prepare'
                ? {
                    transform: `translate3d(${flipInfo.startX}px, 0, 0) scale(1)`,
                    transition: 'none',
                    position: 'relative',
                    zIndex: flipInfo.zIndex,
                    willChange: 'transform, opacity',
                  }
                : {
                    transform: flipInfo.departing
                      ? 'translate3d(0px, 0, 0) scale(0.96)'
                      : 'translate3d(0px, 0, 0) scale(1)',
                    opacity: flipInfo.departing ? 0.72 : 1,
                    transition: `transform ${tactileTuning.glideDurationMs}ms ${tactileTuning.glideCurve}, opacity ${Math.round(tactileTuning.glideDurationMs * 0.9)}ms ease-out`,
                    position: 'relative',
                    zIndex: flipInfo.zIndex,
                    willChange: 'transform, opacity',
                  }
              : undefined;

            return (
              <div key={slot.key} className="w-full shrink-0 snap-center" style={flipStyle}>
                <MachinedDeckCard
                  theme={theme}
                  materialComposition={materialComposition}
                  paperHex={paperHex}
                  headerHex={headerHex}
                  tiltReflections={tiltReflections}
                  lightweight={lightweight || !isNearActive}
                  continuousParallax={continuousParallax}
                  gripModel={slot.gripModel}
                  plateShape={slot.plateShape}
                  shutterPressed={Boolean(slot.shutterPressed)}
                  cardOffsetPx={continuousCardOffset}
                  scrollPx={cumulativeScrollPx}
                  scrollParallax={scrollParallax}
                  className={minHeightClass}
                >
                  {slot.content}
                </MachinedDeckCard>
              </div>
            );
          })}
        </div>
      </ContouredCarouselBed>

      {/* Carousel Controls — wrap-around from both sides whenever total > 1 */}
      <div className="flex items-center justify-between px-1 h-6">
        <div className="min-w-[68px] flex items-center">{leftMeta}</div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => stepBy(-1)}
            disabled={total <= 1}
            className="p-1 rounded-lg hover:bg-black/5 disabled:opacity-25 cursor-pointer transition-colors"
            aria-label={`Previous ${ariaLabelPrefix}`}
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-1.5">
            {slides.map((s, i) => (
              <button
                key={s.key}
                type="button"
                onClick={() => jumpToDot(i)}
                className="h-1.5 rounded-full transition-all cursor-pointer"
                style={{
                  width: i === activeIndex ? 16 : 6,
                  backgroundColor:
                    i === activeIndex ? 'var(--rb-accent)' : 'var(--rb-border-strong)',
                }}
                aria-label={`${ariaLabelPrefix} slide ${i + 1}`}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() => stepBy(1)}
            disabled={total <= 1}
            className="p-1 rounded-lg hover:bg-black/5 disabled:opacity-25 cursor-pointer transition-colors"
            aria-label={`Next ${ariaLabelPrefix}`}
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        <div
          className="min-w-[68px] text-right text-[11px] tabular-nums"
          style={{ color: 'var(--rb-ink-muted)' }}
        >
          {activeIndex + 1} / {total}
        </div>
      </div>
    </div>
  );
};

export const TodayWorkspace: React.FC<TodayWorkspaceProps> = ({
  mode,
  cameras,
  rolls,
  catalog,
  photoNeed,
  theme,
  materialComposition,
  paperHex,
  headerHex,
  tiltReflections,
  lightweight,
  onSnoozeNeed,
  onStepFrame,
  onSetFrameCount,
  onUnloadRoll,
  onFinishRoll,
  onOpenLoadModal,
  onOpenAddRoll,
  onOpenAddCamera,
  onDeleteCamera,
  onUpdateFieldNotes,
  onOpenMeter,
  onImportPhotos,
  onOpenArticle,
  onGoLab,
  onGoGallery,
  activeThemeCameraId,
  equipmentAutoTheme,
  onUseCameraTheme,
  tactileTuning,
  hapticsEnabled,
  mechanicalSoundEnabled,
}) => {
  const optics = useMemo(() => resolveThemeOptics(theme), [theme]);
  const isContinuousCarousel = optics.carouselSurface === 'continuous';

  const [walkIndex, setWalkIndex] = useState(0);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [editingCountRollId, setEditingCountRollId] = useState<string | null>(null);
  const [countDraft, setCountDraft] = useState('');
  const [rollSlide, setRollSlide] = useState(0);
  const [rollJumpToken, setRollJumpToken] = useState<{ index: number; seq: number } | null>(null);
  const [switchPromptCamera, setSwitchPromptCamera] = useState<Camera | null>(null);
  const [pressedShutterCamId, setPressedShutterCamId] = useState<string | null>(null);

  const visibleCameras = useMemo(
    () => cameras.filter((c) => (mode === 'digital' ? c.digital : !c.digital)),
    [cameras, mode],
  );

  const initialCameraIndex = useMemo(() => {
    const idx = visibleCameras.findIndex((c) => Boolean(filmInCamera(rolls, c.id)));
    return idx >= 0 ? idx : 0;
  }, [visibleCameras, rolls]);

  const [cameraSlide, setCameraSlide] = useState(initialCameraIndex);

  useEffect(() => {
    setCameraSlide((prev) => {
      if (prev >= visibleCameras.length) return Math.max(0, visibleCameras.length - 1);
      return prev;
    });
  }, [visibleCameras.length, mode]);

  const activeCamera = visibleCameras[cameraSlide] ?? visibleCameras[0] ?? null;
  const activeCameraId = activeCamera?.id ?? null;

  /**
   * Ordered relative to the currently viewed camera:
   * 1. Roll LOADED in the current camera
   * 2. All STANDBY rolls
   * 3. Rolls LOADED in other cameras
   * 4. Shelf rolls (PARTLY_REWOUND, then UNUSED)
   */
  const activeRolls = useMemo(() => {
    const rank = (r: Roll): number => {
      if (r.stage === Stage.LOADED) {
        return activeCameraId && r.cameraId === activeCameraId ? 0 : 2;
      }
      if (r.stage === Stage.STANDBY) return 1;
      if (r.stage === Stage.PARTLY_REWOUND) return 3;
      return 4;
    };
    return rolls
      .filter(
        (r) =>
          r.stage === Stage.LOADED ||
          r.stage === Stage.STANDBY ||
          r.stage === Stage.PARTLY_REWOUND ||
          r.stage === Stage.UNUSED,
      )
      .sort((a, b) => {
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
        return b.serial - a.serial;
      });
  }, [rolls, activeCameraId]);

  // When switching cameras, let InfiniteMachinedCarousel animate any roll reordering;
  // only issue a programmatic smooth scroll if the order stayed identical while scrolled away from slot 0.
  const rollOrderKey = useMemo(() => activeRolls.map((r) => r.id).join('|'), [activeRolls]);
  const prevCameraIdRef = useRef<string | null>(activeCameraId);
  const prevRollOrderKeyRef = useRef<string>(rollOrderKey);
  useEffect(() => {
    const camChanged = prevCameraIdRef.current !== activeCameraId;
    const orderChanged = prevRollOrderKeyRef.current !== rollOrderKey;
    prevCameraIdRef.current = activeCameraId;
    prevRollOrderKeyRef.current = rollOrderKey;
    if (camChanged) {
      setRollSlide(0);
      if (!orderChanged) {
        setRollJumpToken((prev) => ({ index: 0, seq: (prev?.seq ?? 0) + 1 }));
      }
    }
  }, [activeCameraId, rollOrderKey]);

  const labReadyCount = useMemo(
    () => rolls.filter((r) => r.stage === Stage.FINISHED || r.stage === Stage.AT_LAB).length,
    [rolls],
  );

  const currentWalk = catalog.walks.length > 0 ? catalog.walks[walkIndex % catalog.walks.length] : null;
  const featuredGuides = useMemo(() => catalog.guide.slice(0, 4), [catalog.guide]);

  const activeRoll = activeRolls[rollSlide] ?? null;
  const isPairMatched =
    mode === 'analog' &&
    activeRoll !== null &&
    activeCamera !== null &&
    activeRoll.stage === Stage.LOADED &&
    activeRoll.cameraId === activeCamera.id;

  // Unified, rock-steady control layout across all themes (materials & color shift; geometry never mutates)
  const renderRollSlideBody = (roll: Roll) => {
    const filmArt = findFilmArt(roll.stock, catalog.films);
    const profile = findFilmProfile(roll.stock, catalog.profiles);
    const loadedCamera = cameras.find((c) => c.id === roll.cameraId);
    const progressPct = Math.min(
      100,
      Math.round((roll.count / Math.max(1, roll.total)) * 100),
    );
    const isLoaded = roll.stage === Stage.LOADED;
    const onShelf = !isLoaded && isRollAvailable(roll);
    const shelfStorage = onShelf
      ? getFilmStorageGuidance(roll.stock, roll.process, roll.iso)
      : null;
    const shelfStorageLine = onShelf
      ? roll.storageGuidance || shelfStorage?.summary || ''
      : '';

    const stageLabel = isLoaded
      ? activeCameraId && roll.cameraId === activeCameraId
        ? 'Loaded · Current camera'
        : 'Loaded · Other camera'
      : roll.stage === Stage.STANDBY
        ? 'Standby'
        : roll.stage === Stage.PARTLY_REWOUND
          ? 'Partly rewound'
          : 'On shelf';

    return (
      <div className="px-5 py-3.5 sm:px-6 sm:py-4 flex flex-col justify-between gap-2 h-full min-h-[168px]">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="text-[11px] font-normal tracking-normal text-[#2B3130] truncate tabular-nums">
              F{String(roll.serial).padStart(3, '0')} · {roll.format} · {stageLabel}
            </div>
            <h3
              className="rb-item-name text-base sm:text-[17px] leading-snug truncate"
              style={ENGRAVED_TITLE_STYLE}
            >
              {roll.stock}
            </h3>
            <div className="text-[11px] font-normal text-[#2B3130] flex items-center flex-wrap gap-x-1.5">
              {loadedCamera && <span className="font-semibold text-[#1C2120]">{loadedCamera.name}</span>}
              {loadedCamera && <span>·</span>}
              <span>{roll.process}</span>
              <span>·</span>
              <span className="tabular-nums">EI {roll.ei}</span>
              {roll.ei !== roll.iso && (
                <span className="font-medium" style={{ color: 'var(--rb-highlight)' }}>
                  ({roll.ei > roll.iso ? 'Push' : 'Pull'})
                </span>
              )}
            </div>
          </div>

          <div className="w-12 h-14 shrink-0 flex items-center justify-center">
            {filmArt ? (
              <img
                src={filmArt}
                alt={roll.stock}
                className="w-full h-full object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.22)]"
              />
            ) : (
              <Film className="w-7 h-7 text-[#3A413F] opacity-60" />
            )}
          </div>
        </div>

        {/* Continuous, Stable Inline Exposure Counter (tap number directly to edit) */}
        <div className="space-y-1.5">
          {isLoaded ? (
            <div className="flex items-center justify-center min-h-[30px]">
              {editingCountRollId === roll.id ? (
                <form
                  className="flex items-center gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = parseInt(countDraft, 10);
                    if (!Number.isNaN(parsed)) {
                      onSetFrameCount(roll.id, parsed);
                    }
                    setEditingCountRollId(null);
                  }}
                >
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={roll.total}
                    autoFocus
                    value={countDraft}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => setCountDraft(e.target.value)}
                    onBlur={() => {
                      const parsed = parseInt(countDraft, 10);
                      if (!Number.isNaN(parsed)) {
                        onSetFrameCount(roll.id, parsed);
                      }
                      setEditingCountRollId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setEditingCountRollId(null);
                      }
                    }}
                    aria-label="Edit exposure count"
                    className="rb-input w-16 px-2 py-0.5 rounded-lg text-center text-lg font-semibold tabular-nums"
                  />
                  <span
                    className="text-base font-light opacity-75 tabular-nums"
                    style={ENGRAVED_TITLE_STYLE}
                  >
                    / {roll.total}
                  </span>
                </form>
              ) : (
                <button
                  type="button"
                  key={`${roll.id}_${roll.count}`}
                  data-guide-anchor="today_counter"
                  onClick={() => {
                    setEditingCountRollId(roll.id);
                    setCountDraft(String(roll.count));
                  }}
                  className="rb-detent-tick flex items-baseline gap-1 tabular-nums px-3 py-0.5 rounded-lg hover:bg-black/[0.06] transition-colors cursor-pointer"
                  title="Tap number to edit frame count"
                  aria-label={`Exposure ${roll.count} of ${roll.total}. Tap to edit.`}
                >
                  <span
                    className="text-2xl font-medium tracking-tight tabular-nums border-b border-dashed border-black/25"
                    style={ENGRAVED_TITLE_STYLE}
                  >
                    {roll.count}
                  </span>
                  <span
                    className="text-base font-light opacity-75 tabular-nums"
                    style={ENGRAVED_TITLE_STYLE}
                  >
                    / {roll.total}
                  </span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <div className="rb-machined-well flex items-center justify-between rounded-xl px-3 py-1.5 bg-white/45 border border-black/15 text-xs">
                <span className="text-[#3B4240] font-medium">
                  {roll.stage === Stage.PARTLY_REWOUND
                    ? `Partly rewound (${roll.count}/${roll.total})`
                    : roll.stage === Stage.STANDBY
                      ? 'On standby'
                      : 'Ready to load'}
                </span>
                <span className="font-semibold text-[#181C1B] tabular-nums">
                  {roll.total - roll.count} frames left
                </span>
              </div>
              {onShelf && shelfStorage && (
                <div
                  className="flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 bg-black/[0.05] border border-black/10 text-[11px] leading-snug text-[#232827]"
                  title={shelfStorage.detail}
                >
                  {shelfStorage.tier === 'cool_dry' ? (
                    <Thermometer className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#343C3A]" />
                  ) : (
                    <Snowflake className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#343C3A]" />
                  )}
                  <span className="line-clamp-2">
                    <strong className="font-semibold">{shelfStorage.manufacturer}:</strong>{' '}
                    {shelfStorageLine}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Recessed machined exposure frame bar */}
          <div className="rb-machined-well h-1.5 rounded-full bg-black/18 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{
                width: `${progressPct}%`,
                backgroundColor:
                  roll.count >= roll.total ? 'var(--rb-highlight)' : 'var(--rb-accent)',
              }}
            />
          </div>

          {/* Field notes / quick actions row */}
          <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
            <span className="font-normal text-[#2D3332] truncate">
              {roll.fieldNotes || (profile ? `Tip: ${profile.tip}` : 'Swipe either side to browse rolls')}
            </span>
            {isLoaded && (
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setEditingNoteId(editingNoteId === roll.id ? null : roll.id);
                    setNoteDraft(roll.fieldNotes);
                  }}
                  className="font-bold hover:underline cursor-pointer"
                  style={{ color: 'var(--rb-accent)' }}
                >
                  {roll.fieldNotes ? 'Edit note' : 'Add note'}
                </button>
                <button
                  type="button"
                  onClick={() => onFinishRoll(roll.id, roll.count)}
                  className="font-bold hover:underline cursor-pointer"
                  style={{ color: 'var(--rb-highlight)' }}
                >
                  Finish
                </button>
                <button
                  type="button"
                  onClick={() => onUnloadRoll(roll.id, roll.count)}
                  className="text-[#424947] hover:underline cursor-pointer"
                >
                  Unload
                </button>
              </div>
            )}
          </div>

          {editingNoteId === roll.id && (
            <div className="space-y-2 pt-1">
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                rows={2}
                placeholder="Location, filter, push/pull notes..."
                className="rb-input w-full rounded-lg px-2.5 py-1.5 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingNoteId(null)}
                  className="text-xs px-2.5 py-1 rounded-md hover:bg-black/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateFieldNotes(roll.id, noteDraft);
                    setEditingNoteId(null);
                  }}
                  className="text-xs px-2.5 py-1 rounded-md text-white font-bold cursor-pointer"
                  style={{ backgroundColor: 'var(--rb-accent)' }}
                >
                  Save note
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  };

  const renderAddRollBody = () => (
    <button
      type="button"
      onClick={onOpenAddRoll}
      className="w-full h-full min-h-[168px] flex flex-col items-center justify-center gap-1.5 hover:bg-black/[0.03] transition-colors cursor-pointer"
    >
      <span
        className="text-3xl font-light leading-none"
        style={{
          color: 'var(--rb-accent)',
          textShadow: '0.6px 0.9px 0px rgba(253,251,246,0.85)',
        }}
      >
        +
      </span>
      <span
        className="text-xs font-bold tracking-wide"
        style={{
          color: 'var(--rb-accent)',
          textShadow: '0.5px 0.8px 0px rgba(253,251,246,0.8)',
        }}
      >
        Add film
      </span>
    </button>
  );

  const renderCameraSlideBody = (camera: Camera) => {
    const loadedRoll = filmInCamera(rolls, camera.id);
    const camArt = camera.art || findCameraArt(camera.name, catalog.cameras);
    const gripModel = resolveShutterButtonModel(camera.name, camera.digital);
    const plateShape = resolveCameraPlateShape(camera.name, camera.digital);
    const hasGrip = gripModel !== 'leica_vintage';
    const showSlrGlassDisplay = cameraHasTopLcdDisplay(camera.name, camera.digital);
    const hasLeftPrismStep =
      plateShape === 'canon_eos_50e' ||
      plateShape === 'canon_eos_pro' ||
      plateShape === 'nikon_modern_slr';
    const compatibleAvailableCount = rolls.filter(
      (r) => isRollAvailable(r) && isCompatible(r, camera),
    ).length;

    return (
      <div className={`relative px-6 sm:px-7 ${hasGrip ? (hasLeftPrismStep ? 'pt-[22px] pb-[18px] min-h-[182px]' : 'pt-4 pb-[18px] min-h-[180px]') : 'py-4 min-h-[168px]'} flex flex-col justify-between gap-2 h-full`}>
        {/* Modern cameras: monolithic billet grip arch milled inside MachinedDeckCard + compact hit-target overlay;
            Vintage cameras: photorealistic mirror-chrome shutter button & adjacent live exposure dial */}
        <HardwareShutterButton
          cameraName={camera.name}
          isDigital={camera.digital}
          frameCount={!camera.digital ? loadedRoll?.count : undefined}
          guideAnchorId="today_shutter"
          widthPx={110}
          heightPx={46}
          onPressChange={(isDown) =>
            setPressedShutterCamId((prev) => (isDown ? camera.id : prev === camera.id ? null : prev))
          }
          className={hasGrip ? 'absolute top-0 right-0 z-20' : 'absolute top-[12px] right-[16px] z-20'}
          onClick={() => {
            const isCurrentCamera =
              !onUseCameraTheme || (equipmentAutoTheme && activeThemeCameraId === camera.id);
            if (!isCurrentCamera) {
              setSwitchPromptCamera(camera);
              return;
            }
            triggerTactileFeedback(tactileTuning, 'advance', {
              hapticsEnabled,
              soundEnabled: mechanicalSoundEnabled,
            });
            if (!camera.digital && loadedRoll && loadedRoll.count < loadedRoll.total) {
              onStepFrame(loadedRoll.id, 1);
            }
          }}
          ariaLabel={
            camera.digital
              ? `Shutter release on ${camera.name}`
              : loadedRoll
                ? `Release shutter on ${camera.name} (frame ${loadedRoll.count + 1} of ${loadedRoll.total})`
                : `Release shutter on ${camera.name}`
          }
          title={
            camera.digital
              ? `${camera.name} shutter release`
              : loadedRoll
                ? loadedRoll.count >= loadedRoll.total
                  ? 'Shutter release (roll complete)'
                  : 'Release shutter (+1 frame)'
                : `${camera.name} shutter release`
          }
        />

        <div className="flex items-stretch justify-between gap-2">
          <div className="min-w-0 flex-1 flex flex-col justify-between gap-2">
            <div className={`space-y-0.5 min-w-0 pt-0.5 ${hasGrip ? 'pr-7 sm:pr-8' : 'pr-1'}`}>
              <div className="text-[11px] font-normal text-[#2B3130] tabular-nums">
                {camera.format}
                {camera.lensKit.length > 1 ? ` · ${camera.lensKit.length} lenses` : ''}
              </div>
              <h3
                className="rb-item-name text-lg leading-snug truncate"
                style={ENGRAVED_TITLE_STYLE}
              >
                {camera.name}
              </h3>
              <p className="text-[11px] font-normal text-[#2B3130] truncate">
                {camera.lens || 'Body only'}
              </p>
            </div>

            {/* Continuous, unified action button geometry across all themes */}
            <div className="flex items-center gap-1.5 sm:gap-2 pt-1 flex-wrap">

              <button
                type="button"
                onClick={() => onOpenMeter(camera, loadedRoll)}
                className="relative overflow-hidden rb-machined-key inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-xl cursor-pointer whitespace-nowrap"
              >
                <ButtonKnurlLayer accent={false} />
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <Gauge className="w-3.5 h-3.5" /> Meter
                </span>
              </button>

              {!camera.digital ? (
                loadedRoll ? (
                  <button
                    type="button"
                    onClick={() => onFinishRoll(loadedRoll.id, loadedRoll.count)}
                    className="relative overflow-hidden rb-machined-key inline-flex items-center gap-1 text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-xl cursor-pointer whitespace-nowrap"
                  >
                    <ButtonKnurlLayer accent={false} />
                    <span className="relative z-10 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Finish roll
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenLoadModal(camera)}
                    className="relative overflow-hidden rb-machined-key-accent inline-flex items-center gap-1 text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-xl text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                    style={{ backgroundColor: 'var(--rb-accent)' }}
                  >
                    <ButtonKnurlLayer accent={true} />
                    <span className="relative z-10 inline-flex items-center gap-1">
                      <Film className="w-3.5 h-3.5" /> Load film
                    </span>
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={() => onImportPhotos(camera.id, camera.name)}
                  className="relative overflow-hidden rb-machined-key-accent inline-flex items-center gap-1 text-xs font-semibold px-2.5 sm:px-3 py-1.5 rounded-xl text-white hover:opacity-90 cursor-pointer whitespace-nowrap"
                  style={{ backgroundColor: 'var(--rb-accent)' }}
                >
                  <ButtonKnurlLayer accent={true} />
                  <span className="relative z-10 inline-flex items-center gap-1">
                    <Upload className="w-3.5 h-3.5" /> Import
                  </span>
                </button>
              )}

              {!loadedRoll && (
                <button
                  type="button"
                  onClick={() => onDeleteCamera(camera.id)}
                  className="p-1.5 rounded-xl hover:bg-black/10 text-[#424947] transition-colors cursor-pointer"
                  aria-label={`Remove ${camera.name}`}
                  title="Remove camera"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Right focal showcase: for SLRs with top-plate LCDs, housed inside an authentic CNC-recessed mineral glass LCD display window
              centered cleanly inside the flat silver bay well clear of the grip seam, concave fillet, right cheek, and bottom silhouette */}
          <div className={`shrink-0 flex flex-col items-end justify-end ${hasGrip ? 'pt-[70px] pr-[26px] sm:pr-[30px]' : 'w-[86px] sm:w-[98px] pt-[46px] pr-1'}`}>
            {showSlrGlassDisplay ? (
              <div
                className={`${
                  plateShape === 'canon_eos_50e'
                    ? 'w-[54px] h-[42px] sm:w-[60px] sm:h-[46px] rounded-[7px] p-[2.5px]'
                    : hasGrip
                      ? 'w-[60px] h-[38px] sm:w-[66px] sm:h-[42px] p-[2.5px]'
                      : 'w-[72px] h-[42px] sm:w-[80px] sm:h-[46px] p-[2.5px]'
                } ${
                  plateShape === 'canon_eos_50e'
                    ? ''
                    : plateShape === 'canon_eos_pro'
                      ? 'rounded-[8px]'
                      : plateShape === 'nikon_modern_slr'
                        ? 'rounded-[5.5px]'
                        : 'rounded-[6.5px]'
                }`}
                style={{
                  background:
                    'linear-gradient(155deg, rgba(16, 20, 20, 0.92) 0%, rgba(42, 47, 46, 0.84) 55%, rgba(14, 18, 18, 0.94) 100%)',
                  boxShadow:
                    'inset 0 2px 3.5px rgba(8, 10, 12, 0.56), 0 1px 0 rgba(255, 255, 255, 0.72), 0 -0.5px 0 rgba(16, 20, 22, 0.34)',
                }}
              >
                <div
                  className={`relative w-full h-full overflow-hidden flex items-center justify-center px-1.5 py-1 ${
                    plateShape === 'canon_eos_50e'
                      ? 'rounded-[5.5px]'
                      : plateShape === 'canon_eos_pro'
                        ? 'rounded-[6.5px]'
                        : plateShape === 'nikon_modern_slr'
                          ? 'rounded-[4px]'
                          : 'rounded-[5px]'
                  }`}
                  style={{
                    background:
                      'linear-gradient(158deg, #AEB8AC 0%, #C4CEC2 48%, #B4BEB2 100%)',
                    boxShadow:
                      'inset 0 3px 5.5px rgba(14, 20, 16, 0.44), inset 1.5px 0 3.5px rgba(14, 20, 16, 0.24), inset 0 -1px 2px rgba(255, 255, 255, 0.34)',
                  }}
                >
                  {camArt ? (
                    <img
                      src={camArt}
                      alt={camera.name}
                      className="relative z-10 w-full h-full object-contain drop-shadow-[0_1.5px_2.5px_rgba(14,20,16,0.28)]"
                    />
                  ) : (
                    <CameraIcon className="relative z-10 w-6 h-6 text-[#2B332E] opacity-65" />
                  )}
                  {/* Mineral cover-glass specular reflection glint layered over the recessed illustration */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-20"
                    style={{
                      background:
                        'linear-gradient(128deg, rgba(255, 255, 255, 0.50) 0%, rgba(255, 255, 255, 0.16) 28%, rgba(255, 255, 255, 0.0) 46%, rgba(255, 255, 255, 0.0) 76%, rgba(255, 255, 255, 0.14) 100%)',
                      boxShadow:
                        'inset 0 0.75px 0 rgba(255, 255, 255, 0.65), inset 0 -0.5px 0 rgba(16, 22, 18, 0.22)',
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className={`${hasGrip ? 'w-[70px] h-[38px] sm:w-[78px] sm:h-[42px]' : 'w-[72px] h-[40px] sm:w-[82px] sm:h-[44px]'} flex items-end justify-center`}>
                {camArt ? (
                  <img
                    src={camArt}
                    alt={camera.name}
                    className="w-full h-full object-contain object-bottom drop-shadow-[0_3px_6px_rgba(0,0,0,0.22)]"
                  />
                ) : (
                  <CameraIcon className="w-8 h-8 text-[#3A413F] opacity-55" />
                )}
              </div>
            )}
          </div>
        </div>

        {/* Full-width loaded film summary & explicit "Use this" / "Show roll" links with safe clearance from rear silhouette and grip cheek seam */}
        <div className={`pt-1.5 pb-0.5 flex items-center justify-between gap-2 text-[11px] ${hasGrip ? 'pr-[26px] sm:pr-[30px]' : 'border-t border-black/10'}`}>
          <span className="font-normal text-[#2B3130] truncate tabular-nums">
            {!camera.digital
              ? loadedRoll
                ? `${loadedRoll.stock} · EI ${loadedRoll.ei} · ${loadedRoll.count}/${loadedRoll.total}`
                : `No film loaded · ${compatibleAvailableCount} compatible spare${compatibleAvailableCount === 1 ? '' : 's'}`
              : camera.lens || 'Digital body'}
          </span>
          <div className="flex items-center gap-3 shrink-0">
            {onUseCameraTheme &&
              !(equipmentAutoTheme && activeThemeCameraId === camera.id) && (
                <button
                  type="button"
                  onClick={() => onUseCameraTheme(camera)}
                  className="text-[11px] font-bold hover:underline cursor-pointer whitespace-nowrap"
                  style={{ color: 'var(--rb-highlight)' }}
                >
                  Use this
                </button>
              )}
            {!camera.digital && loadedRoll && (
              <button
                type="button"
                onClick={() => {
                  const idx = activeRolls.findIndex((r) => r.id === loadedRoll.id);
                  if (idx >= 0) {
                    setRollJumpToken((prev) => ({ index: idx, seq: (prev?.seq ?? 0) + 1 }));
                  }
                }}
                className="text-[11px] font-bold hover:underline cursor-pointer whitespace-nowrap"
                style={{ color: 'var(--rb-accent)' }}
              >
                Show roll
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderAddCameraBody = () => (
    <button
      type="button"
      onClick={() => onOpenAddCamera(mode === 'digital')}
      className="w-full h-full min-h-[168px] flex flex-col items-center justify-center gap-1.5 hover:bg-black/[0.03] transition-colors cursor-pointer"
    >
      <span
        className="text-3xl font-light leading-none"
        style={{
          color: 'var(--rb-accent)',
          textShadow: '0.6px 0.9px 0px rgba(253,251,246,0.85)',
        }}
      >
        +
      </span>
      <span
        className="text-xs font-bold tracking-wide"
        style={{
          color: 'var(--rb-accent)',
          textShadow: '0.5px 0.8px 0px rgba(253,251,246,0.8)',
        }}
      >
        Add {mode === 'digital' ? 'digital ' : ''}camera
      </span>
    </button>
  );

  const rollSlides = useMemo(
    () => [
      ...activeRolls.map((roll) => ({
        key: roll.id,
        content: renderRollSlideBody(roll),
        gripModel: 'flat_deck' as const,
        plateShape: 'flat_deck' as const,
      })),
      {
        key: 'add_roll',
        content: renderAddRollBody(),
        gripModel: 'flat_deck' as const,
        plateShape: 'flat_deck' as const,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      activeRolls,
      cameras,
      catalog,
      editingNoteId,
      noteDraft,
      editingCountRollId,
      countDraft,
      activeCameraId,
    ],
  );

  const cameraSlides = useMemo(
    () => [
      ...visibleCameras.map((cam) => ({
        key: cam.id,
        content: renderCameraSlideBody(cam),
        gripModel: resolveShutterButtonModel(cam.name, cam.digital),
        plateShape: resolveCameraPlateShape(cam.name, cam.digital),
        shutterPressed: pressedShutterCamId === cam.id,
      })),
      {
        key: 'add_camera',
        content: renderAddCameraBody(),
        gripModel: 'flat_deck' as const,
        plateShape: 'flat_deck' as const,
        shutterPressed: false,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      visibleCameras,
      rolls,
      catalog,
      mode,
      equipmentAutoTheme,
      activeThemeCameraId,
      activeRolls,
      pressedShutterCamId,
      tactileTuning,
      hapticsEnabled,
      mechanicalSoundEnabled,
    ],
  );

  return (
    <div className="space-y-6 pb-8">
      {/* Contextual recommendation notice (hairline framed, tinted surface — no border-l-4 cliché) */}
      {mode === 'analog' && photoNeed && (
        <div
          className="rounded-2xl p-4 sm:p-5 border"
          style={{
            backgroundColor: 'var(--rb-highlight-soft)',
            borderColor: 'var(--rb-border-strong)',
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div
                className="text-xs font-semibold tracking-wide"
                style={{ color: 'var(--rb-highlight)' }}
              >
                {photoNeed.title}
              </div>
              <p className="text-sm font-medium leading-relaxed">{photoNeed.advice}</p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--rb-ink-muted)' }}>
                {photoNeed.nonPurchaseAlternative}
              </p>
              <p className="text-[11px] opacity-80" style={{ color: 'var(--rb-ink-muted)' }}>
                {photoNeed.evidence}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSnoozeNeed(photoNeed.kind)}
              className="p-1.5 rounded-lg hover:bg-black/5 transition-colors cursor-pointer shrink-0"
              aria-label="Dismiss reminder"
              title="Snooze reminder"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Workbench Header */}
      <div className="flex items-end justify-between gap-3 flex-wrap">
        <div>
          <h2 className="rb-section-heading text-xl sm:text-2xl tracking-tight">
            {mode === 'analog' ? 'Your shooting setup' : 'Digital cameras'}
          </h2>
          <p className="rb-meta text-xs mt-0.5">
            {mode === 'analog'
              ? `${theme.name} · Loaded, standby, and shelf rolls aligned to your active body.`
              : `${theme.name} · Manage digital bodies, lenses, and imported selects.`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {mode === 'analog' && (
            <button
              type="button"
              onClick={onOpenAddRoll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors hover:bg-black/5 cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor: 'var(--rb-surface)',
                borderColor: 'var(--rb-border)',
                color: 'var(--rb-accent)',
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              Add roll
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenAddCamera(mode === 'digital')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-90 cursor-pointer whitespace-nowrap"
            style={{ backgroundColor: 'var(--rb-accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add camera
          </button>
        </div>
      </div>

      {/* Paired Machined Workbench Decks (2-col on desktop for true camera-plate proportions; stacked on mobile) */}
      <div
        className={
          mode === 'analog'
            ? 'grid grid-cols-1 lg:grid-cols-2 gap-5 items-start'
            : 'max-w-2xl'
        }
      >
        {mode === 'analog' && (
          <section className="space-y-1.5" data-guide-anchor="today_roll_deck">
            <div className="flex items-center justify-between px-1">
              <span className="rb-meta text-xs font-medium">Film deck</span>
              <span className="rb-meta text-[11px]">Loaded · Standby · Shelf</span>
            </div>
            <InfiniteMachinedCarousel
              slides={rollSlides}
              activeIndex={Math.min(rollSlide, Math.max(0, rollSlides.length - 1))}
              onActiveIndexChange={setRollSlide}
              jumpToken={rollJumpToken}
              theme={theme}
              materialComposition={materialComposition}
              paperHex={paperHex}
              headerHex={headerHex}
              tiltReflections={tiltReflections}
              lightweight={lightweight}
              continuousParallax={isContinuousCarousel}
              minHeightClass="min-h-[168px]"
              ariaLabelPrefix="film roll"
              animateReorder={true}
              tactileTuning={tactileTuning}
              hapticsEnabled={hapticsEnabled}
              mechanicalSoundEnabled={mechanicalSoundEnabled}
              leftMeta={
                <span
                  data-guide-anchor="today_carousel_link"
                  className="inline-flex items-center gap-1 text-[11px] font-bold"
                  style={{ color: isPairMatched ? 'var(--rb-accent)' : 'var(--rb-ink-muted)' }}
                  title={
                    isPairMatched
                      ? 'Loaded roll matches active camera'
                      : 'Swipe either deck independently to pair or swap'
                  }
                >
                  <Link2 className="w-3.5 h-3.5" /> {isPairMatched ? 'Linked' : 'Unlinked'}
                </span>
              }
            />
          </section>
        )}

        <section className="space-y-1.5" data-guide-anchor="today_camera_deck">
          <div className="flex items-center justify-between px-1">
            <span className="rb-meta text-xs font-medium">
              {mode === 'analog' ? 'Camera body' : 'Digital body'}
            </span>
            {activeCamera && (
              <span className="rb-meta text-[11px] truncate max-w-[65%]">
                {equipmentAutoTheme && activeThemeCameraId === activeCamera.id
                  ? 'Active theme source'
                  : 'Select “Use this” to match theme'}
              </span>
            )}
          </div>
          <InfiniteMachinedCarousel
            slides={cameraSlides}
            activeIndex={Math.min(cameraSlide, Math.max(0, cameraSlides.length - 1))}
            onActiveIndexChange={setCameraSlide}
            theme={theme}
            materialComposition={materialComposition}
            paperHex={paperHex}
            headerHex={headerHex}
            tiltReflections={tiltReflections}
            lightweight={lightweight}
            continuousParallax={isContinuousCarousel}
            minHeightClass="min-h-[168px]"
            ariaLabelPrefix="camera"
            tactileTuning={tactileTuning}
            hapticsEnabled={hapticsEnabled}
            mechanicalSoundEnabled={mechanicalSoundEnabled}
          />
        </section>
      </div>

      {/* Editorial Lower Band: Photo Walk & Workflow Shortcuts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        {currentWalk && (
          <div className="rb-card rounded-2xl p-5 lg:col-span-2 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-semibold"
                style={{ color: 'var(--rb-accent)' }}
              >
                <Compass className="w-3.5 h-3.5" /> Photo walk prompt
              </div>
              <button
                type="button"
                onClick={() => setWalkIndex((i) => i + 1)}
                className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg hover:bg-black/5 cursor-pointer"
                style={{ color: 'var(--rb-ink-muted)' }}
              >
                <RefreshCw className="w-3 h-3" /> Next prompt
              </button>
            </div>
            <div>
              <h3 className="rb-section-heading text-base">{currentWalk[0]}</h3>
              <p className="rb-meta text-xs mt-1.5 leading-relaxed max-w-2xl">
                {currentWalk[1]}
              </p>
            </div>
          </div>
        )}

        <div className="rb-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="rb-meta text-xs font-semibold">Workflow shortcuts</div>
          <div className="divide-y" style={{ borderColor: 'var(--rb-border)' }}>
            <button
              type="button"
              onClick={onGoLab}
              className="w-full text-left py-2.5 flex items-center justify-between hover:opacity-80 transition-opacity cursor-pointer"
            >
              <span className="text-xs font-medium">Lab & Darkroom Queue</span>
              <span
                className="text-xs font-semibold tabular-nums"
                style={{ color: 'var(--rb-highlight)' }}
              >
                {labReadyCount} ready →
              </span>
            </button>
            <button
              type="button"
              onClick={onGoGallery}
              className="w-full text-left py-2.5 flex items-center justify-between hover:opacity-80 transition-opacity cursor-pointer"
            >
              <span className="text-xs font-medium">Roll Contact Sheets</span>
              <span className="text-xs font-semibold" style={{ color: 'var(--rb-accent)' }}>
                Open →
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Field Guide Quick Access */}
      {featuredGuides.length > 0 && (
        <div className="space-y-3 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="rb-section-heading text-lg flex items-center gap-2">
              <BookOpen className="w-4 h-4" style={{ color: 'var(--rb-accent)' }} />
              Field guide essentials
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {featuredGuides.map((article, idx) => (
              <button
                key={article.id}
                type="button"
                onClick={() => onOpenArticle(article)}
                className="rb-card rounded-xl p-4 text-left hover:shadow-md transition-shadow flex flex-col justify-between gap-2 cursor-pointer"
              >
                <div className="space-y-1">
                  <span
                    className="text-[11px] font-semibold tabular-nums"
                    style={{ color: 'var(--rb-accent)' }}
                  >
                    {String(idx + 1).padStart(2, '0')}.
                  </span>
                  <div className="rb-section-heading text-sm leading-snug">
                    {article.title}
                  </div>
                </div>
                <span
                  className="text-[11px] line-clamp-2 leading-relaxed"
                  style={{ color: 'var(--rb-ink-muted)' }}
                >
                  {article.lines[0]?.replace(/^[>#!]+/, '')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Confirmation modal when pressing shutter on a camera that isn't currently active */}
      {switchPromptCamera && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-[2px]"
          onClick={() => setSwitchPromptCamera(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl p-5 border shadow-2xl space-y-4"
            style={{
              backgroundColor: 'var(--rb-surface)',
              borderColor: 'var(--rb-border-strong)',
              color: 'var(--rb-ink)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h3 className="rb-section-heading text-base font-semibold">
                Use {switchPromptCamera.name}?
              </h3>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--rb-ink-muted)' }}>
                {!switchPromptCamera.digital && filmInCamera(rolls, switchPromptCamera.id)
                  ? `Switch your active camera to ${switchPromptCamera.name} and register this shutter press immediately?`
                  : `Switch your active camera to ${switchPromptCamera.name} and fire the shutter?`}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setSwitchPromptCamera(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold hover:bg-black/5 transition-colors cursor-pointer"
                style={{ color: 'var(--rb-ink-muted)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetCam = switchPromptCamera;
                  const targetRoll = !targetCam.digital
                    ? filmInCamera(rolls, targetCam.id)
                    : undefined;
                  setSwitchPromptCamera(null);
                  onUseCameraTheme?.(targetCam);
                  triggerTactileFeedback(tactileTuning, 'advance', {
                    hapticsEnabled,
                    soundEnabled: mechanicalSoundEnabled,
                  });
                  if (targetRoll && targetRoll.count < targetRoll.total) {
                    onStepFrame(targetRoll.id, 1);
                  }
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-90 transition-opacity cursor-pointer"
                style={{ backgroundColor: 'var(--rb-accent)' }}
              >
                Yes, use &amp; shoot
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
