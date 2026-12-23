import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Camera as CameraIcon,
  CheckCircle2,
  Compass,
  Film,
  Gauge,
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

interface TodayWorkspaceProps {
  mode: 'analog' | 'digital';
  cameras: Camera[];
  rolls: Roll[];
  catalog: CatalogBundle;
  photoNeed: PhotoNeed | null;
  onSnoozeNeed: (kind: string) => void;
  onStepFrame: (rollId: string, delta: number) => void;
  onUnloadRoll: (rollId: string, count: number) => void;
  onFinishRoll: (rollId: string, count: number) => void;
  onOpenLoadModal: (camera: Camera) => void;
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
  onSnoozeNeed,
  onStepFrame,
  onUnloadRoll,
  onFinishRoll,
  onOpenLoadModal,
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

  const visibleCameras = useMemo(
    () => cameras.filter((c) => (mode === 'digital' ? c.digital : !c.digital)),
    [cameras, mode],
  );

  const labReadyCount = useMemo(
    () => rolls.filter((r) => r.stage === Stage.FINISHED || r.stage === Stage.AT_LAB).length,
    [rolls],
  );

  const currentWalk = catalog.walks.length > 0 ? catalog.walks[walkIndex % catalog.walks.length] : null;
  const featuredGuides = useMemo(() => catalog.guide.slice(0, 4), [catalog.guide]);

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

      {/* Camera Shelf Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-rollbook text-2xl tracking-tight">
            {mode === 'analog' ? 'Cameras in hand' : 'Digital cameras'}
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
            {mode === 'analog'
              ? 'Track loaded rolls, advance frame counts, and jump straight to the light meter.'
              : 'Manage digital bodies, lenses, and imported selects.'}
          </p>
        </div>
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

      {/* Camera Cards Grid */}
      {visibleCameras.length === 0 ? (
        <div className="rb-card rounded-2xl p-8 text-center space-y-3">
          <img
            src="/textures/empty_camera.png"
            alt="No cameras"
            className="w-24 h-24 mx-auto object-contain opacity-75"
          />
          <h3 className="font-serif-rollbook text-lg">
            No {mode === 'digital' ? 'digital' : 'film'} cameras on your shelf yet
          </h3>
          <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--rb-ink-muted)' }}>
            Add a body from the 223-camera Rollbook catalog or enter your own camera and lens kit.
          </p>
          <button
            type="button"
            onClick={() => onOpenAddCamera(mode === 'digital')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
            style={{ backgroundColor: 'var(--rb-accent)' }}
          >
            <Plus className="w-4 h-4" /> Add your first camera
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {visibleCameras.map((camera) => {
            const loadedRoll = filmInCamera(rolls, camera.id);
            const camArt = camera.art || findCameraArt(camera.name, catalog.cameras);
            const filmArt = loadedRoll ? findFilmArt(loadedRoll.stock, catalog.films) : null;
            const profile = loadedRoll ? findFilmProfile(loadedRoll.stock, catalog.profiles) : undefined;
            const compatibleAvailableCount = rolls.filter(
              (r) => isRollAvailable(r) && isCompatible(r, camera),
            ).length;
            const progressPct = loadedRoll
              ? Math.min(100, Math.round((loadedRoll.count / Math.max(1, loadedRoll.total)) * 100))
              : 0;

            return (
              <div
                key={camera.id}
                className="rb-card rounded-2xl overflow-hidden flex flex-col justify-between"
              >
                <div className="p-4 sm:p-5 space-y-4">
                  {/* Camera top row */}
                  <div className="flex items-start gap-4">
                    <div
                      className="w-20 h-20 rounded-xl flex items-center justify-center shrink-0 p-2 border"
                      style={{
                        backgroundColor: 'var(--rb-paper)',
                        borderColor: 'var(--rb-border)',
                      }}
                    >
                      {camArt ? (
                        <img
                          src={camArt}
                          alt={camera.name}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <CameraIcon className="w-8 h-8 opacity-40" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="font-serif-rollbook text-lg leading-snug truncate">
                            {camera.name}
                          </h3>
                          <p className="text-xs truncate" style={{ color: 'var(--rb-ink-muted)' }}>
                            {camera.lens || 'Body only'}
                          </p>
                        </div>
                        <span
                          className="text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0"
                          style={{
                            backgroundColor: 'var(--rb-paper)',
                            borderColor: 'var(--rb-border)',
                            color: 'var(--rb-accent)',
                          }}
                        >
                          {camera.format}
                        </span>
                      </div>

                      {camera.lensKit.length > 1 && (
                        <p className="text-[11px] mt-1.5" style={{ color: 'var(--rb-ink-muted)' }}>
                          Kit: {camera.lensKit.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Loaded Film Section (Analog) */}
                  {!camera.digital ? (
                    loadedRoll ? (
                      <div
                        className="rounded-xl p-3.5 border space-y-3"
                        style={{
                          backgroundColor: 'var(--rb-paper)',
                          borderColor: 'var(--rb-border)',
                        }}
                      >
                        <div className="flex items-center gap-3">
                          {filmArt ? (
                            <img
                              src={filmArt}
                              alt={loadedRoll.stock}
                              className="w-10 h-10 object-contain shrink-0"
                            />
                          ) : (
                            <Film className="w-7 h-7 opacity-40 shrink-0" />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[11px] font-bold opacity-60 tabular-nums">
                                #{String(loadedRoll.serial).padStart(3, '0')}
                              </span>
                              <span className="text-sm font-bold truncate">{loadedRoll.stock}</span>
                            </div>
                            <div
                              className="text-xs flex items-center flex-wrap gap-x-2"
                              style={{ color: 'var(--rb-ink-muted)' }}
                            >
                              <span>{loadedRoll.process}</span>
                              <span>·</span>
                              <span className="tabular-nums">
                                Box {loadedRoll.iso} / Rated EI {loadedRoll.ei}
                              </span>
                              {loadedRoll.ei !== loadedRoll.iso && (
                                <span
                                  className="font-bold"
                                  style={{ color: 'var(--rb-highlight)' }}
                                >
                                  ({loadedRoll.ei > loadedRoll.iso ? 'Push' : 'Pull'})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Frame Counter */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className="text-[11px] uppercase tracking-wider font-bold"
                              style={{ color: 'var(--rb-ink-muted)' }}
                            >
                              Frame Counter
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => onStepFrame(loadedRoll.id, -1)}
                                disabled={loadedRoll.count <= 0}
                                className="w-8 h-8 rounded-lg border flex items-center justify-center bg-white hover:bg-black/5 disabled:opacity-30 cursor-pointer"
                                style={{ borderColor: 'var(--rb-border)' }}
                                aria-label="Previous frame"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="text-base font-bold tabular-nums min-w-[68px] text-center">
                                {loadedRoll.count} / {loadedRoll.total}
                              </span>
                              <button
                                type="button"
                                onClick={() => onStepFrame(loadedRoll.id, 1)}
                                disabled={loadedRoll.count >= loadedRoll.total}
                                className="w-8 h-8 rounded-lg flex items-center justify-center text-white disabled:opacity-30 cursor-pointer"
                                style={{ backgroundColor: 'var(--rb-accent)' }}
                                aria-label="Next frame"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="h-1.5 rounded-full bg-black/10 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${progressPct}%`,
                                backgroundColor:
                                  loadedRoll.count >= loadedRoll.total
                                    ? 'var(--rb-highlight)'
                                    : 'var(--rb-accent)',
                              }}
                            />
                          </div>
                        </div>

                        {/* Profile tip */}
                        {profile && (
                          <p
                            className="text-[11px] leading-relaxed italic"
                            style={{ color: 'var(--rb-ink-muted)' }}
                          >
                            Tip: {profile.tip}
                          </p>
                        )}

                        {/* Field notes */}
                        {editingNoteId === loadedRoll.id ? (
                          <div className="space-y-2">
                            <textarea
                              value={noteDraft}
                              onChange={(e) => setNoteDraft(e.target.value)}
                              rows={2}
                              placeholder="Location, filter, push/pull notes..."
                              className="w-full rounded-lg border bg-white px-2.5 py-1.5 text-xs focus:outline-none"
                              style={{ borderColor: 'var(--rb-border)' }}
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
                                  onUpdateFieldNotes(loadedRoll.id, noteDraft);
                                  setEditingNoteId(null);
                                }}
                                className="text-xs px-2.5 py-1 rounded-md text-white font-bold cursor-pointer"
                                style={{ backgroundColor: 'var(--rb-accent)' }}
                              >
                                Save note
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start justify-between gap-2 text-xs">
                            <span style={{ color: 'var(--rb-ink-muted)' }}>
                              {loadedRoll.fieldNotes || 'No field notes recorded yet.'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingNoteId(loadedRoll.id);
                                setNoteDraft(loadedRoll.fieldNotes);
                              }}
                              className="text-[11px] font-bold shrink-0 hover:underline cursor-pointer"
                              style={{ color: 'var(--rb-accent)' }}
                            >
                              {loadedRoll.fieldNotes ? 'Edit note' : 'Add note'}
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div
                        className="rounded-xl p-4 border border-dashed text-center space-y-2"
                        style={{ borderColor: 'var(--rb-border)' }}
                      >
                        <p className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                          No roll loaded · {compatibleAvailableCount} compatible spare
                          {compatibleAvailableCount === 1 ? '' : 's'} on shelf
                        </p>
                        <button
                          type="button"
                          onClick={() => onOpenLoadModal(camera)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer"
                          style={{ backgroundColor: 'var(--rb-accent)' }}
                        >
                          <Film className="w-3.5 h-3.5" /> Load film
                        </button>
                      </div>
                    )
                  ) : (
                    <div
                      className="rounded-xl p-3.5 border flex items-center justify-between gap-3"
                      style={{
                        backgroundColor: 'var(--rb-paper)',
                        borderColor: 'var(--rb-border)',
                      }}
                    >
                      <div className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                        Import frames directly into your Rollbook Gallery & Selects.
                      </div>
                      <button
                        type="button"
                        onClick={() => onImportPhotos(camera.id, camera.name)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white shrink-0 cursor-pointer"
                        style={{ backgroundColor: 'var(--rb-accent)' }}
                      >
                        <Upload className="w-3.5 h-3.5" /> Import
                      </button>
                    </div>
                  )}
                </div>

                {/* Card footer actions */}
                <div
                  className="px-4 py-2.5 border-t flex items-center justify-between gap-2 text-xs"
                  style={{
                    borderColor: 'var(--rb-border)',
                    backgroundColor: 'color-mix(in srgb, var(--rb-paper) 60%, transparent)',
                  }}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => onOpenMeter(camera, loadedRoll)}
                      className="inline-flex items-center gap-1 font-bold px-2.5 py-1 rounded-lg hover:bg-black/5 cursor-pointer"
                      style={{ color: 'var(--rb-accent)' }}
                    >
                      <Gauge className="w-3.5 h-3.5" /> Meter
                    </button>

                    {loadedRoll && (
                      <>
                        <button
                          type="button"
                          onClick={() => onFinishRoll(loadedRoll.id, loadedRoll.count)}
                          className="inline-flex items-center gap-1 font-bold px-2.5 py-1 rounded-lg hover:bg-black/5 cursor-pointer"
                          style={{ color: 'var(--rb-highlight)' }}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Finish roll
                        </button>
                        <button
                          type="button"
                          onClick={() => onUnloadRoll(loadedRoll.id, loadedRoll.count)}
                          className="px-2 py-1 rounded-lg hover:bg-black/5 cursor-pointer"
                          style={{ color: 'var(--rb-ink-muted)' }}
                        >
                          Unload
                        </button>
                      </>
                    )}
                  </div>

                  {!loadedRoll && (
                    <button
                      type="button"
                      onClick={() => onDeleteCamera(camera.id)}
                      className="p-1.5 rounded-lg hover:bg-black/5 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label={`Remove ${camera.name}`}
                      title="Remove camera"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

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
              <h3 className="font-serif-rollbook text-lg">{currentWalk[0]}</h3>
              <p className="text-sm mt-1 leading-relaxed" style={{ color: 'var(--rb-ink-muted)' }}>
                {currentWalk[1]}
              </p>
            </div>
          </div>
        )}

        <div className="rb-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div
            className="text-xs font-bold uppercase tracking-wider"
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
              <span className="text-xs font-bold">Lab & Darkroom Queue</span>
              <span
                className="text-xs font-bold tabular-nums px-2 py-0.5 rounded-md text-white"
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
              <span className="text-xs font-bold">Open Roll Gallery</span>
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
            <h3 className="font-serif-rollbook text-xl flex items-center gap-2">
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
                <span className="font-serif-rollbook text-sm font-medium leading-snug">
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
