import React, { useMemo, useRef, useState } from 'react';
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
  Minus,
  Plus,
  RefreshCw,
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
} from '../types/rollbook';
import { findCameraArt, findFilmArt, findFilmProfile } from '../lib/catalog';
import { filmInCamera, isCompatible, isRollAvailable, PhotoNeed } from '../lib/shelfStore';
import { ENGRAVED_TITLE_STYLE, MachinedDeckCard } from './MachinedDeckCard';

interface TodayWorkspaceProps {
  mode: 'analog' | 'digital';
  cameras: Camera[];
  rolls: Roll[];
  catalog: CatalogBundle;
  photoNeed: PhotoNeed | null;
  paperHex: string;
  headerHex: string;
  tiltReflections: boolean;
  lightweight: boolean;
  onSnoozeNeed: (kind: string) => void;
  onStepFrame: (rollId: string, delta: number) => void;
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
}

export const TodayWorkspace: React.FC<TodayWorkspaceProps> = ({
  mode,
  cameras,
  rolls,
  catalog,
  photoNeed,
  paperHex,
  headerHex,
  tiltReflections,
  lightweight,
  onSnoozeNeed,
  onStepFrame,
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
}) => {
  const [walkIndex, setWalkIndex] = useState(0);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [rollSlide, setRollSlide] = useState(0);
  const [cameraSlide, setCameraSlide] = useState(0);
  const rollRailRef = useRef<HTMLDivElement | null>(null);
  const cameraRailRef = useRef<HTMLDivElement | null>(null);

  const visibleCameras = useMemo(
    () => cameras.filter((c) => (mode === 'digital' ? c.digital : !c.digital)),
    [cameras, mode],
  );

  const activeRolls = useMemo(
    () =>
      rolls.filter(
        (r) =>
          r.stage === Stage.LOADED ||
          r.stage === Stage.PARTLY_REWOUND ||
          r.stage === Stage.UNUSED ||
          r.stage === Stage.STANDBY,
      ),
    [rolls],
  );

  const labReadyCount = useMemo(
    () => rolls.filter((r) => r.stage === Stage.FINISHED || r.stage === Stage.AT_LAB).length,
    [rolls],
  );

  const currentWalk = catalog.walks.length > 0 ? catalog.walks[walkIndex % catalog.walks.length] : null;
  const featuredGuides = useMemo(() => catalog.guide.slice(0, 4), [catalog.guide]);

  const scrollRailTo = (
    ref: React.RefObject<HTMLDivElement | null>,
    index: number,
    setIndex: (i: number) => void,
    total: number,
  ) => {
    const clamped = Math.max(0, Math.min(total - 1, index));
    setIndex(clamped);
    const el = ref.current;
    if (!el) return;
    const card = el.children[clamped] as HTMLElement | undefined;
    if (card) {
      el.scrollTo({ left: card.offsetLeft, behavior: 'smooth' });
    }
  };

  const syncRailIndex = (
    ref: React.RefObject<HTMLDivElement | null>,
    setIndex: (i: number) => void,
    total: number,
  ) => {
    const el = ref.current;
    if (!el || total <= 1) return;
    const width = Math.max(1, el.clientWidth);
    const idx = Math.round(el.scrollLeft / width);
    setIndex(Math.max(0, Math.min(total - 1, idx)));
  };

  const activeRoll = activeRolls[rollSlide] ?? null;
  const activeCamera = visibleCameras[cameraSlide] ?? null;
  const isPairMatched =
    mode === 'analog' &&
    activeRoll !== null &&
    activeCamera !== null &&
    activeRoll.stage === Stage.LOADED &&
    activeRoll.cameraId === activeCamera.id;

  const totalRollSlides = activeRolls.length + 1;
  const totalCameraSlides = visibleCameras.length + 1;

  return (
    <div className="space-y-6 pb-8">
      {/* Contextual recommendation card (RecommendationEngine.kt) */}
      {mode === 'analog' && photoNeed && (
        <div
          className="rb-card rounded-2xl p-4 sm:p-5 border-l-4"
          style={{ borderLeftColor: 'var(--rb-highlight)' }}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <div
                className="text-xs font-bold uppercase tracking-wider"
                style={{ color: 'var(--rb-highlight)' }}
              >
                {photoNeed.title}
              </div>
              <p className="text-sm font-medium leading-relaxed">{photoNeed.advice}</p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--rb-ink-muted)' }}>
                {photoNeed.nonPurchaseAlternative}
              </p>
              <p className="text-[11px] opacity-75" style={{ color: 'var(--rb-ink-muted)' }}>
                {photoNeed.evidence}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSnoozeNeed(photoNeed.kind)}
              className="p-1.5 rounded-lg hover:bg-black/5 transition-colors cursor-pointer"
              aria-label="Dismiss reminder"
              title="Snooze reminder"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Your Shooting Setup Header */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h2 className="rb-section-heading text-xl tracking-tight">
            {mode === 'analog' ? 'Your shooting setup' : 'Digital cameras'}
          </h2>
          <p className="rb-meta text-[11px] mt-0.5">
            {mode === 'analog'
              ? 'Swipe your film and camera decks, step frame counts, and jump straight to the light meter.'
              : 'Manage digital bodies, lenses, and imported selects.'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {mode === 'analog' && (
            <button
              type="button"
              onClick={onOpenAddRoll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors hover:bg-black/5 cursor-pointer"
              style={{ borderColor: 'var(--rb-border)', color: 'var(--rb-accent)' }}
            >
              <Plus className="w-3.5 h-3.5" />
              Add roll
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenAddCamera(mode === 'digital')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-90 cursor-pointer"
            style={{ backgroundColor: 'var(--rb-accent)' }}
          >
            <Plus className="w-3.5 h-3.5" />
            Add camera
          </button>
        </div>
      </div>

      {/* Film Roll Machined Carousel (Analog Mode) */}
      {mode === 'analog' && (
        <section className="space-y-2">
          <div className="relative">
            <div
              ref={rollRailRef}
              onScroll={() => syncRailIndex(rollRailRef, setRollSlide, totalRollSlides)}
              className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {activeRolls.map((roll) => {
                const filmArt = findFilmArt(roll.stock, catalog.films);
                const profile = findFilmProfile(roll.stock, catalog.profiles);
                const loadedCamera = cameras.find((c) => c.id === roll.cameraId);
                const progressPct = Math.min(
                  100,
                  Math.round((roll.count / Math.max(1, roll.total)) * 100),
                );
                const isLoaded = roll.stage === Stage.LOADED;

                return (
                  <div key={roll.id} className="w-full shrink-0 snap-center">
                    <MachinedDeckCard
                      paperHex={paperHex}
                      headerHex={headerHex}
                      tiltReflections={tiltReflections}
                      lightweight={lightweight}
                      className="min-h-[168px]"
                    >
                      <div className="p-4 sm:p-5 flex flex-col justify-between gap-3 h-full">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="text-[11px] font-normal tracking-normal text-[#2B3130] truncate tabular-nums">
                              F{String(roll.serial).padStart(3, '0')} · {roll.format} ·{' '}
                              {isLoaded ? 'Loaded' : roll.stage === Stage.PARTLY_REWOUND ? 'Partly rewound' : 'On shelf'}
                            </div>
                            <h3
                              className="rb-item-name text-lg leading-snug truncate"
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
                                <span
                                  className="font-medium"
                                  style={{ color: 'var(--rb-highlight)' }}
                                >
                                  ({roll.ei > roll.iso ? 'Push' : 'Pull'})
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="w-14 h-16 shrink-0 flex items-center justify-center">
                            {filmArt ? (
                              <img
                                src={filmArt}
                                alt={roll.stock}
                                className="w-full h-full object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.22)]"
                              />
                            ) : (
                              <Film className="w-8 h-8 text-[#3A413F] opacity-60" />
                            )}
                          </div>
                        </div>

                        {/* Exposure Counter & Mechanical Film Strip */}
                        <div className="space-y-2">
                          {isLoaded ? (
                            <div className="flex items-center justify-between gap-3">
                              <button
                                type="button"
                                onClick={() => onStepFrame(roll.id, -1)}
                                disabled={roll.count <= 0}
                                className="w-11 h-8 rounded-xl flex items-center justify-center bg-black/[0.07] hover:bg-black/[0.12] text-[#181C1B] disabled:opacity-30 transition-colors cursor-pointer"
                                aria-label="Previous frame"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <div className="flex items-baseline gap-1 tabular-nums">
                                <span
                                  className="text-2xl font-medium tracking-tight tabular-nums"
                                  style={ENGRAVED_TITLE_STYLE}
                                >
                                  {roll.count}
                                </span>
                                <span
                                  className="text-lg font-light opacity-80 tabular-nums"
                                  style={ENGRAVED_TITLE_STYLE}
                                >
                                  / {roll.total}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onStepFrame(roll.id, 1)}
                                disabled={roll.count >= roll.total}
                                className="w-11 h-8 rounded-xl flex items-center justify-center text-white disabled:opacity-30 transition-opacity hover:opacity-90 cursor-pointer"
                                style={{ backgroundColor: 'var(--rb-accent)' }}
                                aria-label="Next frame"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between rounded-xl px-3 py-1.5 bg-white/45 border border-black/10 text-xs">
                              <span className="inline-flex items-center gap-1.5 text-[#3B4240] font-medium">
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{ backgroundColor: 'var(--rb-accent)' }}
                                />
                                Ready to load
                              </span>
                              <span className="font-bold text-[#181C1B] tabular-nums">
                                {roll.total} frames
                              </span>
                            </div>
                          )}

                          {/* Continuous exposure frame bar */}
                          <div className="h-1.5 rounded-full bg-black/15 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${progressPct}%`,
                                backgroundColor:
                                  roll.count >= roll.total
                                    ? 'var(--rb-highlight)'
                                    : 'var(--rb-accent)',
                              }}
                            />
                          </div>

                          {/* Optional field notes / tip row */}
                          <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px]">
                            <span className="font-normal text-[#2D3332] truncate">
                              {roll.fieldNotes || (profile ? `Tip: ${profile.tip}` : 'Swipe to browse rolls')}
                            </span>
                            {isLoaded && (
                              <div className="flex items-center gap-2 shrink-0">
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
                                className="w-full rounded-lg border border-black/15 bg-white/85 px-2.5 py-1.5 text-xs text-[#181C1B] focus:outline-none"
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
                    </MachinedDeckCard>
                  </div>
                );
              })}

              {/* Engraved Add Film Card */}
              <div className="w-full shrink-0 snap-center">
                <MachinedDeckCard
                  paperHex={paperHex}
                  headerHex={headerHex}
                  tiltReflections={tiltReflections}
                  lightweight={lightweight}
                  className="min-h-[168px]"
                >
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
                </MachinedDeckCard>
              </div>
            </div>
          </div>

          {/* Roll Carousel Controls & Link Indicator */}
          <div className="flex items-center justify-between px-1 h-6">
            <div className="w-16 flex items-center">
              {isPairMatched && (
                <span
                  className="inline-flex items-center gap-1 text-[11px] font-bold"
                  style={{ color: 'var(--rb-accent)' }}
                  title="Loaded roll matches active camera below"
                >
                  <Link2 className="w-3.5 h-3.5" /> Linked
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollRailTo(rollRailRef, rollSlide - 1, setRollSlide, totalRollSlides)}
                disabled={rollSlide <= 0}
                className="p-0.5 rounded hover:bg-black/5 disabled:opacity-25 cursor-pointer"
                aria-label="Previous film roll"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: totalRollSlides }).map((_, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => scrollRailTo(rollRailRef, i, setRollSlide, totalRollSlides)}
                    className="h-1.5 rounded-full transition-all cursor-pointer"
                    style={{
                      width: i === rollSlide ? 16 : 6,
                      backgroundColor:
                        i === rollSlide ? 'var(--rb-accent)' : 'rgba(24, 28, 27, 0.25)',
                    }}
                    aria-label={`Film slide ${i + 1}`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => scrollRailTo(rollRailRef, rollSlide + 1, setRollSlide, totalRollSlides)}
                disabled={rollSlide >= totalRollSlides - 1}
                className="p-0.5 rounded hover:bg-black/5 disabled:opacity-25 cursor-pointer"
                aria-label="Next film roll"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="w-16 text-right text-[11px] tabular-nums" style={{ color: 'var(--rb-ink-muted)' }}>
              {rollSlide + 1} / {totalRollSlides}
            </div>
          </div>
        </section>
      )}

      {/* Camera Machined Body Carousel */}
      <section className="space-y-2">
        <div
          ref={cameraRailRef}
          onScroll={() => syncRailIndex(cameraRailRef, setCameraSlide, totalCameraSlides)}
          className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {visibleCameras.map((camera) => {
            const loadedRoll = filmInCamera(rolls, camera.id);
            const camArt = camera.art || findCameraArt(camera.name, catalog.cameras);
            const compatibleAvailableCount = rolls.filter(
              (r) => isRollAvailable(r) && isCompatible(r, camera),
            ).length;

            return (
              <div key={camera.id} className="w-full shrink-0 snap-center">
                <MachinedDeckCard
                  paperHex={paperHex}
                  headerHex={headerHex}
                  tiltReflections={tiltReflections}
                  lightweight={lightweight}
                  className="min-h-[164px]"
                >
                  <div className="p-4 sm:p-5 flex flex-col justify-between gap-3 h-full">
                    <div className="flex items-center justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-1">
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
                        <p
                          className="text-[11px] font-normal text-[#2B3130] truncate"
                        >
                          {camera.lens || 'Body only'}
                        </p>

                        <div className="flex items-center gap-2 pt-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => onOpenMeter(camera, loadedRoll)}
                            className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full bg-white/55 hover:bg-white/80 border border-black/10 transition-colors cursor-pointer"
                            style={{ color: 'var(--rb-accent)' }}
                          >
                            <Gauge className="w-3.5 h-3.5" /> Meter
                          </button>

                          {!camera.digital ? (
                            loadedRoll ? (
                              <button
                                type="button"
                                onClick={() => onFinishRoll(loadedRoll.id, loadedRoll.count)}
                                className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-full bg-black/[0.06] hover:bg-black/[0.11] transition-colors cursor-pointer"
                                style={{ color: 'var(--rb-highlight)' }}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> Finish roll
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onOpenLoadModal(camera)}
                                className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-full text-white transition-opacity hover:opacity-90 cursor-pointer"
                                style={{ backgroundColor: 'var(--rb-accent)' }}
                              >
                                <Film className="w-3.5 h-3.5" /> Load film
                              </button>
                            )
                          ) : (
                            <button
                              type="button"
                              onClick={() => onImportPhotos(camera.id, camera.name)}
                              className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1.5 rounded-full text-white transition-opacity hover:opacity-90 cursor-pointer"
                              style={{ backgroundColor: 'var(--rb-accent)' }}
                            >
                              <Upload className="w-3.5 h-3.5" /> Import
                            </button>
                          )}

                          {!loadedRoll && (
                            <button
                              type="button"
                              onClick={() => onDeleteCamera(camera.id)}
                              className="p-1.5 rounded-lg hover:bg-black/10 text-[#424947] transition-colors cursor-pointer"
                              aria-label={`Remove ${camera.name}`}
                              title="Remove camera"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="w-24 h-20 sm:w-28 sm:h-22 shrink-0 flex items-center justify-center">
                        {camArt ? (
                          <img
                            src={camArt}
                            alt={camera.name}
                            className="w-full h-full object-contain drop-shadow-[0_3px_6px_rgba(0,0,0,0.22)]"
                          />
                        ) : (
                          <CameraIcon className="w-10 h-10 text-[#3A413F] opacity-55" />
                        )}
                      </div>
                    </div>

                    {/* Loaded film summary bar */}
                    {!camera.digital && (
                      <div className="pt-1 border-t border-black/10 flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-normal text-[#2B3130] truncate tabular-nums">
                          {loadedRoll
                            ? `${loadedRoll.stock} · EI ${loadedRoll.ei} · ${loadedRoll.count}/${loadedRoll.total}`
                            : `No film loaded · ${compatibleAvailableCount} compatible spare${compatibleAvailableCount === 1 ? '' : 's'}`}
                        </span>
                        {loadedRoll && (
                          <button
                            type="button"
                            onClick={() => {
                              const idx = activeRolls.findIndex((r) => r.id === loadedRoll.id);
                              if (idx >= 0) {
                                scrollRailTo(rollRailRef, idx, setRollSlide, totalRollSlides);
                              }
                            }}
                            className="text-[11px] font-bold shrink-0 hover:underline cursor-pointer"
                            style={{ color: 'var(--rb-accent)' }}
                          >
                            Show roll
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </MachinedDeckCard>
              </div>
            );
          })}

          {/* Engraved Add Camera Card */}
          <div className="w-full shrink-0 snap-center">
            <MachinedDeckCard
              paperHex={paperHex}
              headerHex={headerHex}
              tiltReflections={tiltReflections}
              lightweight={lightweight}
              className="min-h-[164px]"
            >
              <button
                type="button"
                onClick={() => onOpenAddCamera(mode === 'digital')}
                className="w-full h-full min-h-[164px] flex flex-col items-center justify-center gap-1.5 hover:bg-black/[0.03] transition-colors cursor-pointer"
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
            </MachinedDeckCard>
          </div>
        </div>

        {/* Camera Carousel Controls */}
        <div className="flex items-center justify-between px-1 h-6">
          <div className="w-16" />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                scrollRailTo(cameraRailRef, cameraSlide - 1, setCameraSlide, totalCameraSlides)
              }
              disabled={cameraSlide <= 0}
              className="p-0.5 rounded hover:bg-black/5 disabled:opacity-25 cursor-pointer"
              aria-label="Previous camera"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5">
              {Array.from({ length: totalCameraSlides }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() =>
                    scrollRailTo(cameraRailRef, i, setCameraSlide, totalCameraSlides)
                  }
                  className="h-1.5 rounded-full transition-all cursor-pointer"
                  style={{
                    width: i === cameraSlide ? 16 : 6,
                    backgroundColor:
                      i === cameraSlide ? 'var(--rb-accent)' : 'rgba(24, 28, 27, 0.25)',
                  }}
                  aria-label={`Camera slide ${i + 1}`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                scrollRailTo(cameraRailRef, cameraSlide + 1, setCameraSlide, totalCameraSlides)
              }
              disabled={cameraSlide >= totalCameraSlides - 1}
              className="p-0.5 rounded hover:bg-black/5 disabled:opacity-25 cursor-pointer"
              aria-label="Next camera"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <div className="w-16 text-right text-[11px] tabular-nums" style={{ color: 'var(--rb-ink-muted)' }}>
            {cameraSlide + 1} / {totalCameraSlides}
          </div>
        </div>
      </section>

      {/* Photo Walk & Quick Jumps */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {currentWalk && (
          <div className="rb-card rounded-2xl p-4 sm:p-5 md:col-span-2 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
                style={{ color: 'var(--rb-accent)' }}
              >
                <Compass className="w-3.5 h-3.5" /> Photo walk prompt
              </div>
              <button
                type="button"
                onClick={() => setWalkIndex((i) => i + 1)}
                className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg hover:bg-black/5 cursor-pointer"
                style={{ color: 'var(--rb-ink-muted)' }}
              >
                <RefreshCw className="w-3 h-3" /> Next prompt
              </button>
            </div>
            <div>
              <h3 className="rb-section-heading text-base">{currentWalk[0]}</h3>
              <p className="rb-meta text-xs mt-1 leading-relaxed">
                {currentWalk[1]}
              </p>
            </div>
          </div>
        )}

        <div className="rb-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div
            className="rb-section-heading text-xs uppercase tracking-wider"
            style={{ color: 'var(--rb-ink-muted)' }}
          >
            Workflow shortcuts
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={onGoLab}
              className="w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between hover:bg-black/[0.03] transition-colors cursor-pointer"
              style={{ borderColor: 'var(--rb-border)' }}
            >
              <span className="text-xs font-medium">Lab & Darkroom Queue</span>
              <span
                className="text-xs font-medium tabular-nums px-2 py-0.5 rounded-md text-white"
                style={{ backgroundColor: 'var(--rb-highlight)' }}
              >
                {labReadyCount}
              </span>
            </button>
            <button
              type="button"
              onClick={onGoGallery}
              className="w-full text-left px-3 py-2.5 rounded-xl border flex items-center justify-between hover:bg-black/[0.03] transition-colors cursor-pointer"
              style={{ borderColor: 'var(--rb-border)' }}
            >
              <span className="text-xs font-medium">Open Roll Gallery</span>
              <span className="text-xs" style={{ color: 'var(--rb-accent)' }}>
                View →
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Field Guide Quick Access */}
      {featuredGuides.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="rb-section-heading text-lg flex items-center gap-2">
              <BookOpen className="w-4 h-4" style={{ color: 'var(--rb-accent)' }} />
              Field guide essentials
            </h3>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {featuredGuides.map((article) => (
              <button
                key={article.id}
                type="button"
                onClick={() => onOpenArticle(article)}
                className="rb-card rounded-xl p-3.5 text-left hover:shadow-md transition-shadow flex flex-col justify-between gap-2 cursor-pointer"
              >
                <span className="rb-section-heading text-sm leading-snug">
                  {article.title}
                </span>
                <span
                  className="text-[11px] line-clamp-2"
                  style={{ color: 'var(--rb-ink-muted)' }}
                >
                  {article.lines[0]?.replace(/^[>#!]+/, '')}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
