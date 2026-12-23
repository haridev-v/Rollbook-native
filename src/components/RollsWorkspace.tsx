import React, { useMemo, useState } from 'react';
import {
  Camera as CameraIcon,
  CheckCircle2,
  Film,
  FlaskConical,
  Info,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import {
  Camera,
  CatalogBundle,
  Roll,
  STAGE_LABELS,
  Stage,
} from '../types/rollbook';
import { findFilmArt, findFilmProfile } from '../lib/catalog';
import { isCompatible, isRollAvailable } from '../lib/shelfStore';

interface RollsWorkspaceProps {
  subTab: 'unused' | 'all';
  rolls: Roll[];
  cameras: Camera[];
  catalog: CatalogBundle;
  onOpenAddRoll: () => void;
  onLoadRollIntoCamera: (rollId: string, cameraId: string) => void;
  onToggleStandby: (rollId: string) => void;
  onFinishRoll: (rollId: string, count: number) => void;
  onAdvanceLab: (rollId: string) => void;
  onDeleteRoll: (rollId: string) => void;
}

export const RollsWorkspace: React.FC<RollsWorkspaceProps> = ({
  subTab,
  rolls,
  cameras,
  catalog,
  onOpenAddRoll,
  onLoadRollIntoCamera,
  onToggleStandby,
  onFinishRoll,
  onAdvanceLab,
  onDeleteRoll,
}) => {
  const [query, setQuery] = useState('');
  const [processFilter, setProcessFilter] = useState<string>('ALL');
  const [expandedProfileId, setExpandedProfileId] = useState<string | null>(null);
  const [loadingRollId, setLoadingRollId] = useState<string | null>(null);

  const filteredRolls = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rolls.filter((r) => {
      if (subTab === 'unused' && !isRollAvailable(r)) return false;
      if (processFilter !== 'ALL' && r.process !== processFilter) return false;
      if (!q) return true;
      return (
        r.stock.toLowerCase().includes(q) ||
        r.format.toLowerCase().includes(q) ||
        r.lastCamera.toLowerCase().includes(q) ||
        r.fieldNotes.toLowerCase().includes(q) ||
        String(r.serial).includes(q)
      );
    });
  }, [rolls, subTab, processFilter, query]);

  const analogCameras = useMemo(() => cameras.filter((c) => !c.digital), [cameras]);

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-rollbook text-2xl tracking-tight">
            {subTab === 'unused' ? 'Film shelf (Unused & Standby)' : 'All rolls archive'}
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
            {filteredRolls.length} roll{filteredRolls.length === 1 ? '' : 's'} shown
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddRoll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-90 cursor-pointer"
          style={{ backgroundColor: 'var(--rb-accent)' }}
        >
          <Plus className="w-3.5 h-3.5" /> Add film roll
        </button>
      </div>

      {/* Search + Process filter */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by stock, camera, serial #, or note..."
            className="w-full pl-9 pr-3 py-2 rounded-xl text-sm border bg-white focus:outline-none"
            style={{ borderColor: 'var(--rb-border)' }}
          />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {['ALL', 'B&W', 'C-41', 'E-6', 'ECN-2'].map((proc) => (
            <button
              key={proc}
              type="button"
              onClick={() => setProcessFilter(proc)}
              className="px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer"
              style={{
                backgroundColor: processFilter === proc ? 'var(--rb-accent)' : 'var(--rb-surface)',
                color: processFilter === proc ? '#FFFFFF' : 'var(--rb-ink-muted)',
                borderColor: processFilter === proc ? 'var(--rb-accent)' : 'var(--rb-border)',
              }}
            >
              {proc === 'ALL' ? 'All processes' : proc}
            </button>
          ))}
        </div>
      </div>

      {/* Rolls List */}
      {filteredRolls.length === 0 ? (
        <div className="rb-card rounded-2xl p-8 text-center space-y-3">
          <img
            src="/textures/empty_rolls.png"
            alt="No rolls"
            className="w-24 h-24 mx-auto object-contain opacity-75"
          />
          <h3 className="font-serif-rollbook text-lg">No matching rolls</h3>
          <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--rb-ink-muted)' }}>
            Add film stock from the 65-stock Rollbook catalog to start tracking rolls across cameras and lab stages.
          </p>
          <button
            type="button"
            onClick={onOpenAddRoll}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
            style={{ backgroundColor: 'var(--rb-accent)' }}
          >
            <Plus className="w-4 h-4" /> Add roll
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredRolls.map((roll) => {
            const filmArt = findFilmArt(roll.stock, catalog.films);
            const profile = findFilmProfile(roll.stock, catalog.profiles);
            const available = isRollAvailable(roll);
            const compatibleCameras = analogCameras.filter((c) => isCompatible(roll, c));
            const isExpanded = expandedProfileId === roll.id;

            return (
              <div key={roll.id} className="rb-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div className="flex items-start gap-3.5">
                    <div
                      className="w-14 h-14 rounded-xl border flex items-center justify-center shrink-0 p-1.5"
                      style={{
                        backgroundColor: 'var(--rb-paper)',
                        borderColor: 'var(--rb-border)',
                      }}
                    >
                      {filmArt ? (
                        <img
                          src={filmArt}
                          alt={roll.stock}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <Film className="w-6 h-6 opacity-40" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold opacity-55 tabular-nums">
                              #{String(roll.serial).padStart(3, '0')}
                            </span>
                            <h3 className="font-serif-rollbook text-base font-medium leading-tight">
                              {roll.stock}
                            </h3>
                          </div>
                          <div
                            className="text-xs mt-0.5 flex flex-wrap items-center gap-x-2"
                            style={{ color: 'var(--rb-ink-muted)' }}
                          >
                            <span>{roll.format}</span>
                            <span>·</span>
                            <span>{roll.process}</span>
                            <span>·</span>
                            <span className="tabular-nums">
                              ISO {roll.iso} / EI {roll.ei}
                            </span>
                          </div>
                        </div>

                        <span
                          className="text-[11px] font-bold px-2 py-0.5 rounded-md border shrink-0"
                          style={{
                            backgroundColor:
                              roll.stage === Stage.LOADED
                                ? 'color-mix(in srgb, var(--rb-accent) 12%, white)'
                                : roll.stage === Stage.AT_LAB
                                ? 'color-mix(in srgb, var(--rb-highlight) 12%, white)'
                                : 'var(--rb-paper)',
                            borderColor: 'var(--rb-border)',
                            color:
                              roll.stage === Stage.LOADED
                                ? 'var(--rb-accent)'
                                : roll.stage === Stage.AT_LAB
                                ? 'var(--rb-highlight)'
                                : 'var(--rb-ink)',
                          }}
                        >
                          {STAGE_LABELS[roll.stage]}
                        </span>
                      </div>

                      <div
                        className="text-xs mt-1.5 flex items-center justify-between"
                        style={{ color: 'var(--rb-ink-muted)' }}
                      >
                        <span className="tabular-nums">
                          {roll.count} / {roll.total} frames
                        </span>
                        {roll.lastCamera && <span>Camera: {roll.lastCamera}</span>}
                      </div>
                    </div>
                  </div>

                  {roll.fieldNotes && (
                    <p
                      className="text-xs rounded-lg px-3 py-2 border"
                      style={{
                        backgroundColor: 'var(--rb-paper)',
                        borderColor: 'var(--rb-border)',
                        color: 'var(--rb-ink-muted)',
                      }}
                    >
                      {roll.fieldNotes}
                    </p>
                  )}

                  {/* Quick Load Selector */}
                  {loadingRollId === roll.id && (
                    <div
                      className="rounded-xl p-3 border space-y-2"
                      style={{
                        backgroundColor: 'var(--rb-paper)',
                        borderColor: 'var(--rb-accent)',
                      }}
                    >
                      <div className="text-xs font-bold">Select compatible camera to load:</div>
                      {compatibleCameras.length === 0 ? (
                        <p className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                          No compatible {roll.format} film camera found. Add one in the Today tab first.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {compatibleCameras.map((cam) => (
                            <button
                              key={cam.id}
                              type="button"
                              onClick={() => {
                                onLoadRollIntoCamera(roll.id, cam.id);
                                setLoadingRollId(null);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold text-white cursor-pointer"
                              style={{ backgroundColor: 'var(--rb-accent)' }}
                            >
                              <CameraIcon className="w-3 h-3" /> {cam.name}
                            </button>
                          ))}
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setLoadingRollId(null)}
                        className="text-[11px] underline cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}

                  {/* Film Profile Details */}
                  {isExpanded && profile && (
                    <div
                      className="rounded-xl p-3 border text-xs space-y-1.5"
                      style={{
                        backgroundColor: 'var(--rb-paper)',
                        borderColor: 'var(--rb-border)',
                      }}
                    >
                      <div>
                        <span className="font-bold">Look:</span> {profile.look}
                      </div>
                      <div>
                        <span className="font-bold">Latitude:</span> {profile.latitude}
                      </div>
                      <div>
                        <span className="font-bold">Quirk:</span> {profile.quirk}
                      </div>
                      <div>
                        <span className="font-bold">Tip:</span> {profile.tip}
                      </div>
                    </div>
                  )}
                </div>

                {/* Actions Footer */}
                <div
                  className="pt-2.5 border-t flex items-center justify-between gap-2 flex-wrap text-xs"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div className="flex items-center gap-2 flex-wrap">
                    {available && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setLoadingRollId((prev) => (prev === roll.id ? null : roll.id))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-white cursor-pointer"
                          style={{ backgroundColor: 'var(--rb-accent)' }}
                        >
                          <CameraIcon className="w-3 h-3" /> Load
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleStandby(roll.id)}
                          className="px-2.5 py-1 rounded-lg border font-medium hover:bg-black/5 cursor-pointer"
                          style={{ borderColor: 'var(--rb-border)' }}
                        >
                          {roll.stage === Stage.STANDBY ? 'Remove standby' : 'Standby'}
                        </button>
                      </>
                    )}

                    {(roll.stage === Stage.LOADED || roll.stage === Stage.PARTLY_REWOUND) && (
                      <button
                        type="button"
                        onClick={() => onFinishRoll(roll.id, roll.count)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--rb-highlight)' }}
                      >
                        <CheckCircle2 className="w-3 h-3" /> Mark finished
                      </button>
                    )}

                    {roll.stage === Stage.FINISHED && (
                      <button
                        type="button"
                        onClick={() => onAdvanceLab(roll.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold text-white cursor-pointer"
                        style={{ backgroundColor: 'var(--rb-highlight)' }}
                      >
                        <FlaskConical className="w-3 h-3" /> Send to lab
                      </button>
                    )}

                    {profile && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedProfileId((prev) => (prev === roll.id ? null : roll.id))
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-black/5 cursor-pointer"
                        style={{ color: 'var(--rb-accent)' }}
                      >
                        <Info className="w-3.5 h-3.5" /> {isExpanded ? 'Hide profile' : 'Stock profile'}
                      </button>
                    )}
                  </div>

                  {roll.stage !== Stage.LOADED && (
                    <button
                      type="button"
                      onClick={() => onDeleteRoll(roll.id)}
                      className="p-1.5 rounded-lg hover:bg-black/5 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label={`Delete roll #${roll.serial}`}
                      title="Delete roll"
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
    </div>
  );
};
