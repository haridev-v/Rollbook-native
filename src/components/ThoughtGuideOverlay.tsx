import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DockTab } from '../types/rollbook';

export interface ThoughtGuideStep {
  anchorId: string;
  fallbackAnchorId?: string;
  visualCue?: string;
  title: string;
  body: string;
}

export interface ThoughtGuideDeck {
  tab: DockTab;
  storageKey: string;
  pageLabel: string;
  steps: ThoughtGuideStep[];
}

const STORAGE_PREFIX = 'rollbook_thought_guide_v2_';

export const THOUGHT_GUIDE_DECKS: Record<DockTab, ThoughtGuideDeck> = {
  today: {
    tab: 'today',
    storageKey: `${STORAGE_PREFIX}today`,
    pageLabel: 'Today',
    steps: [
      {
        anchorId: 'today_roll_deck',
        visualCue: '←   Film roll   →',
        title: 'Film carousel',
        body: 'Swipe left or right to flip through loaded and spare rolls.',
      },
      {
        anchorId: 'today_camera_deck',
        visualCue: '←   Camera body   →',
        title: 'Camera carousel',
        body: 'Swipe independently to browse your camera bodies.',
      },
      {
        anchorId: 'today_carousel_link',
        fallbackAnchorId: 'today_camera_deck',
        visualCue: 'Film   ⇄   Camera',
        title: 'How they link',
        body: 'Pick a camera and its loaded roll rises up top—swipe apart anytime to swap or load.',
      },
      {
        anchorId: 'today_counter',
        fallbackAnchorId: 'today_roll_deck',
        visualCue: '16   →   type count',
        title: 'Tap count to edit',
        body: 'Tap the current frame number directly to type a new count.',
      },
      {
        anchorId: 'today_shutter',
        fallbackAnchorId: 'today_camera_deck',
        visualCue: '◉   +1 frame',
        title: 'Sculpted shutter plate',
        body: 'Press the top-right shutter plate to advance a frame—or switch to that camera.',
      },
    ],
  },
  meter: {
    tab: 'meter',
    storageKey: `${STORAGE_PREFIX}meter`,
    pageLabel: 'Meter',
    steps: [
      {
        anchorId: 'workspace_main',
        title: 'Spot light meter & logging',
        body: 'Pick Av, Tv, or Manual mode, dial in exposure compensation, and log each metered frame straight to your loaded roll.',
      },
    ],
  },
  rolls: {
    tab: 'rolls',
    storageKey: `${STORAGE_PREFIX}rolls`,
    pageLabel: 'Rolls',
    steps: [
      {
        anchorId: 'header_subrail',
        fallbackAnchorId: 'header_quick_add',
        title: 'Shelf & roll archive',
        body: 'Switch between Unused spares and All rolls here, or tap + to add film stocks from the catalog.',
      },
      {
        anchorId: 'workspace_main',
        title: 'Load, standby & stock profiles',
        body: 'Load any spare roll into a compatible camera, check manufacturer storage guidance, or inspect stock notes.',
      },
    ],
  },
  lab: {
    tab: 'lab',
    storageKey: `${STORAGE_PREFIX}lab`,
    pageLabel: 'Lab',
    steps: [
      {
        anchorId: 'workspace_main',
        title: 'Lab shipments & home timers',
        body: 'Track finished rolls sent to labs, bundle multi-roll shipments, or follow verified B&W, C-41, E-6, and ECN-2 darkroom timers.',
      },
    ],
  },
  gallery: {
    tab: 'gallery',
    storageKey: `${STORAGE_PREFIX}gallery`,
    pageLabel: 'Gallery',
    steps: [
      {
        anchorId: 'header_subrail',
        fallbackAnchorId: 'workspace_main',
        title: 'Review & cull scans',
        body: 'Switch between Rolls, Selects, and Progress here to import lab scans and mark keepers locally.',
      },
    ],
  },
};

export function resetAllThoughtGuides(): void {
  try {
    Object.values(THOUGHT_GUIDE_DECKS).forEach((deck) => {
      window.localStorage.removeItem(deck.storageKey);
    });
  } catch {
    // ignore storage errors
  }
}

function isDeckSeen(deck: ThoughtGuideDeck): boolean {
  try {
    return window.localStorage.getItem(deck.storageKey) === '1';
  } catch {
    return false;
  }
}

function markDeckSeen(deck: ThoughtGuideDeck): void {
  try {
    window.localStorage.setItem(deck.storageKey, '1');
  } catch {
    // ignore storage errors
  }
}

function markAllDecksSeen(): void {
  try {
    Object.values(THOUGHT_GUIDE_DECKS).forEach((deck) => {
      window.localStorage.setItem(deck.storageKey, '1');
    });
  } catch {
    // ignore storage errors
  }
}

interface AnchorRect {
  left: number;
  top: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

/**
 * Finds the most visible DOM element matching [data-guide-anchor="..."] inside the viewport.
 * Handles cloned slides in infinite carousels by selecting the on-screen copy.
 */
function findBestAnchorRect(anchorId: string): AnchorRect | null {
  const nodes = Array.from(
    document.querySelectorAll<HTMLElement>(`[data-guide-anchor="${anchorId}"]`),
  );
  if (nodes.length === 0) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  let best: { rect: DOMRect; score: number } | null = null;

  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    const visW = Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0));
    const visH = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
    const visArea = visW * visH;
    if (visArea <= 0) continue;
    const cx = (r.left + r.right) * 0.5;
    const centerDist = Math.abs(cx - vw * 0.5);
    const score = visArea / (1 + centerDist * 0.02);
    if (!best || score > best.score) {
      best = { rect: r, score };
    }
  }

  if (!best) return null;
  const r = best.rect;
  return {
    left: r.left,
    top: r.top,
    width: r.width,
    height: r.height,
    right: r.right,
    bottom: r.bottom,
  };
}

interface ThoughtGuideOverlayProps {
  activeTab: DockTab;
  blocked: boolean;
  revision: number;
}

export const ThoughtGuideOverlay: React.FC<ThoughtGuideOverlayProps> = ({
  activeTab,
  blocked,
  revision,
}) => {
  const [activeDeck, setActiveDeck] = useState<ThoughtGuideDeck | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<AnchorRect | null>(null);
  const bubbleRef = useRef<HTMLDivElement | null>(null);
  const [bubbleHeight, setBubbleHeight] = useState(148);

  useEffect(() => {
    if (blocked) {
      setActiveDeck(null);
      return;
    }
    const deck = THOUGHT_GUIDE_DECKS[activeTab];
    if (!deck || isDeckSeen(deck)) {
      setActiveDeck(null);
      return;
    }
    const timer = window.setTimeout(() => {
      if (!isDeckSeen(deck)) {
        setActiveDeck(deck);
        setStepIndex(0);
      }
    }, 360);
    return () => window.clearTimeout(timer);
  }, [activeTab, blocked, revision]);

  const currentStep = activeDeck ? activeDeck.steps[stepIndex] ?? null : null;

  const measureAnchor = useCallback(() => {
    if (!currentStep) {
      setTargetRect(null);
      return;
    }
    const primary = findBestAnchorRect(currentStep.anchorId);
    if (primary) {
      setTargetRect(primary);
      return;
    }
    if (currentStep.fallbackAnchorId) {
      const fb = findBestAnchorRect(currentStep.fallbackAnchorId);
      if (fb) {
        setTargetRect(fb);
        return;
      }
    }
    setTargetRect(null);
  }, [currentStep]);

  useLayoutEffect(() => {
    measureAnchor();
    const raf = requestAnimationFrame(measureAnchor);
    const onRelayout = () => measureAnchor();
    window.addEventListener('scroll', onRelayout, true);
    window.addEventListener('resize', onRelayout);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onRelayout, true);
      window.removeEventListener('resize', onRelayout);
    };
  }, [measureAnchor, activeTab, stepIndex]);

  useLayoutEffect(() => {
    if (bubbleRef.current) {
      const h = bubbleRef.current.getBoundingClientRect().height;
      if (h > 20) setBubbleHeight(h);
    }
  }, [activeDeck, stepIndex, targetRect]);

  if (!activeDeck || !currentStep || blocked) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 390;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const margin = 14;
  const bubbleWidth = Math.min(312, vw - margin * 2);
  const tailSpace = 22;

  const targetCx = targetRect ? targetRect.left + targetRect.width * 0.5 : vw * 0.5;
  const bubbleLeft = Math.max(
    margin,
    Math.min(vw - bubbleWidth - margin, targetCx - bubbleWidth * 0.5),
  );

  // Prefer placing the thought box directly ABOVE the UI element; flip below only if clipped at top
  let placeBelow = false;
  let bubbleTop = 88;
  if (targetRect) {
    const aboveTop = targetRect.top - bubbleHeight - tailSpace - 6;
    if (aboveTop >= 12) {
      bubbleTop = aboveTop;
      placeBelow = false;
    } else {
      placeBelow = true;
      bubbleTop = Math.min(
        vh - bubbleHeight - 96,
        Math.max(12, targetRect.bottom + tailSpace + 6),
      );
    }
  } else {
    bubbleTop = Math.max(84, Math.min(vh - bubbleHeight - 110, vh * 0.24));
  }

  // Horizontal offset of the thought-bubble trail dots relative to the bubble left edge
  const tailRelX = Math.max(24, Math.min(bubbleWidth - 24, targetCx - bubbleLeft));
  const isLast = stepIndex >= activeDeck.steps.length - 1;

  const dismissDeck = () => {
    markDeckSeen(activeDeck);
    setActiveDeck(null);
  };

  const dismissAll = () => {
    markAllDecksSeen();
    setActiveDeck(null);
  };

  return (
    <div
      className="fixed inset-0 z-40 pointer-events-none"
      aria-live="polite"
      role="dialog"
      aria-label={`${activeDeck.pageLabel} guide`}
    >
      {/* Subtle non-blocking highlight frame around the anchored UI element */}
      {targetRect && (
        <div
          className="fixed rounded-2xl transition-all duration-200 pointer-events-none"
          style={{
            left: targetRect.left - 5,
            top: targetRect.top - 5,
            width: targetRect.width + 10,
            height: targetRect.height + 10,
            border: '1.5px dashed var(--rb-accent)',
            boxShadow: '0 0 0 4px color-mix(in srgb, var(--rb-accent) 14%, transparent)',
          }}
        />
      )}

      {/* Floating Thought Box */}
      <div
        ref={bubbleRef}
        className="fixed pointer-events-auto transition-all duration-200 ease-out"
        style={{
          left: bubbleLeft,
          top: bubbleTop,
          width: bubbleWidth,
        }}
      >
        {/* Ascending thought-bubble puffs when flipped below a top-edge element */}
        {targetRect && placeBelow && (
          <div
            className="absolute -top-[21px] pointer-events-none"
            style={{ left: tailRelX }}
            aria-hidden="true"
          >
            <span
              className="block absolute -translate-x-1/2 rounded-full border shadow-sm"
              style={{
                top: 0,
                width: 6,
                height: 6,
                backgroundColor: 'var(--rb-surface)',
                borderColor: 'var(--rb-border-strong)',
              }}
            />
            <span
              className="block absolute -translate-x-1/2 rounded-full border shadow-sm"
              style={{
                top: 7,
                width: 10,
                height: 10,
                backgroundColor: 'var(--rb-surface)',
                borderColor: 'var(--rb-border-strong)',
              }}
            />
          </div>
        )}

        <div
          className="rounded-[24px] border px-4 py-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.20)]"
          style={{
            backgroundColor: 'var(--rb-surface)',
            borderColor: 'var(--rb-border-strong)',
            color: 'var(--rb-ink)',
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-1">
            <span
              className="text-[11px] font-semibold tabular-nums"
              style={{ color: 'var(--rb-accent)' }}
            >
              {activeDeck.pageLabel} · {stepIndex + 1} of {activeDeck.steps.length}
            </span>
            <button
              type="button"
              onClick={dismissAll}
              className="text-[11px] hover:underline cursor-pointer"
              style={{ color: 'var(--rb-ink-muted)' }}
            >
              Skip all
            </button>
          </div>

          <h4 className="text-[13.5px] font-semibold leading-snug">{currentStep.title}</h4>
          <p
            className="text-[12px] leading-relaxed mt-1"
            style={{ color: 'var(--rb-ink-muted)' }}
          >
            {currentStep.body}
          </p>

          <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t" style={{ borderColor: 'var(--rb-border)' }}>
            <button
              type="button"
              onClick={dismissDeck}
              className="text-[11.5px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--rb-ink-muted)' }}
            >
              Dismiss
            </button>

            <div className="flex items-center gap-2">
              {stepIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                  className="text-[11.5px] font-semibold px-2 py-1 rounded-lg hover:bg-black/5 cursor-pointer"
                  style={{ color: 'var(--rb-accent)' }}
                >
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (isLast) dismissDeck();
                  else setStepIndex((i) => i + 1);
                }}
                className="px-3.5 py-1.5 rounded-full text-[11.5px] font-bold text-white cursor-pointer hover:opacity-90 transition-opacity"
                style={{ backgroundColor: 'var(--rb-accent)' }}
              >
                {isLast ? 'Got it' : 'Next'}
              </button>
            </div>
          </div>
        </div>

        {/* Descending thought-bubble puffs pointing down toward the UI element below */}
        {targetRect && !placeBelow && (
          <div
            className="absolute -bottom-[22px] pointer-events-none"
            style={{ left: tailRelX }}
            aria-hidden="true"
          >
            <span
              className="block absolute -translate-x-1/2 rounded-full border shadow-sm"
              style={{
                top: 3,
                width: 11,
                height: 11,
                backgroundColor: 'var(--rb-surface)',
                borderColor: 'var(--rb-border-strong)',
              }}
            />
            <span
              className="block absolute -translate-x-1/2 rounded-full border shadow-sm"
              style={{
                top: 15,
                width: 6.5,
                height: 6.5,
                backgroundColor: 'var(--rb-surface)',
                borderColor: 'var(--rb-border-strong)',
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
};
