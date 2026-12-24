import React, { useMemo, useState } from 'react';
import {
  Camera as CameraIcon,
  CheckCircle2,
  Film,
  FlaskConical,
  Info,
  Plus,
  Search,
  Snowflake,
  Thermometer,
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
import { getFilmStorageGuidance } from '../lib/filmStorage';
import { isCompatible, isRollAvailable } from '../lib/shelfStore';

interface RollsWorkspaceProps {
  subTab: 'unused' | 'all';
  rolls: Roll[];
  cameras: Camera[];
  activeCameraId?: string | null;
  catalog: CatalogBundle;
  onOpenAddRoll: () => void;
  onLoadRollIntoCamera: (rollId: string, cameraId: string) => void;
  onToggleStandby: (rollId: string) => void;
  onFinishRoll: (rollId: string, count: number) => void;
  onAdvanceLab: (rollId: string) => void;
  onDeleteRoll: (rollId: string) => void;
}

function rollOrderRank(roll: Roll, activeCameraId?: string | null): number {
  if (roll.stage === Stage.LOADED) {
    return activeCameraId && roll.cameraId === activeCameraId ? 0 : 2;
  }
  if (roll.stage === Stage.STANDBY) return 1;
  if (roll.stage === Stage.PARTLY_REWOUND) return 3;
  if (roll.stage === Stage.UNUSED) return 4;
  if (roll.stage === Stage.FINISHED) return 5;
  if (roll.stage === Stage.AT_LAB) return 6;
  if (roll.stage === Stage.DEVELOPED) return 7;
  if (roll.stage === Stage.SCANNED) return 8;
  return 9;
}

export const RollsWorkspace: React.FC<RollsWorkspaceProps> = ({
  subTab,
  rolls,
  cameras,
  activeCameraId,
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
    const matched = rolls.filter((r) => {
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
    return [...matched].sort((a, b) => {
      const diff = rollOrderRank(a, activeCameraId) - rollOrderRank(b, activeCameraId);
      if (diff !== 0) return diff;
      return b.serial - a.serial;
    });
  }, [rolls, subTab, processFilter, query, activeCameraId]);

  const analogCameras = useMemo(() => cameras.filter((c) => !c.digital), [cameras]);

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="rb-section-heading text-xl tracking-tight">
            {subTab === 'unused' ? 'Film shelf (Standby & Unused)' : 'All rolls archive'}
          </h2>
          <p className="rb-meta text-[11px] mt-0.5 tabular-nums">
            {filteredRolls.length} roll{filteredRolls.length === 1 ? '' : 's'} shown · ordered loaded, standby, shelf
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
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by stock, camera, serial #, or note..."
            className="rb-input w-full pl-9 pr-3 py-2 rounded-xl text-sm"
          />
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {['ALL', 'B&W', 'C-41', 'E-6', 'ECN-2'].map((proc) => (
            <button
              key={proc}
              type="button"
              onClick={() => setProcessFilter(proc)}
              className="px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer"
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
          <h3 className="rb-section-heading text-base">No matching rolls</h3>
          <p className="rb-meta text-[11px] max-w-sm mx-auto">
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
            const storageInfo = available
              ? getFilmStorageGuidance(roll.stock, roll.process, roll.iso)
              : null;
            const storageLine = available
              ? roll.storageGuidance || storageInfo?.summary || ''
              : '';
            const compatibleCameras = analogCameras.filter((c) => isCompatible(roll, c));
            const isExpanded = expandedProfileId === roll.id;

            return (
              <div key={roll.id} className="rb-card rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
                <div className="space-y-3">
                  <div className="flex items-start gap-3.5">
                    <div className="rb-well w-14 h-14 rounded-xl flex items-center justify-center shrink-0 p-1.5">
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
                            <span className="rb-meta text-[11px] tabular-nums">
                              #{String(roll.serial).padStart(3, '0')}
                            </span>
                            <h3 className="rb-item-name text-[15px] leading-tight">
                              {roll.stock}
                            </h3>
                          </div>
                          <div className="rb-meta text-[11px] mt-0.5 flex flex-wrap items-center gap-x-2">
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
                          className="text-[11px] font-semibold shrink-0"
                          style={{
                            color:
                              roll.stage === Stage.LOADED
                                ? 'var(--rb-accent)'
                                : roll.stage === Stage.AT_LAB || roll.stage === Stage.STANDBY
                                ? 'var(--rb-highlight)'
                                : 'var(--rb-ink-muted)',
                          }}
                        >
                          {STAGE_LABELS[roll.stage]}
                        </span>
                      </div>

                      <div className="rb-meta text-[11px] mt-1.5 flex items-center justify-between">
                        <span className="tabular-nums">
                          {roll.count} / {roll.total} frames
                        </span>
                        {roll.lastCamera && <span>Camera: {roll.lastCamera}</span>}
                      </div>
                    </div>
                  </div>

                  {/* Manufacturer film storage instructions — shown ONLY for rolls on the shelf */}
                  {available && storageInfo && (
                    <div className="rb-well rounded-xl px-3 py-2 flex items-start gap-2 text-xs">
                      {storageInfo.tier === 'cool_dry' ? (
                        <Thermometer
                          className="w-3.5 h-3.5 shrink-0 mt-0.5"
                          style={{ color: 'var(--rb-accent)' }}
                        />
                      ) : (
                        <Snowflake
                          className="w-3.5 h-3.5 shrink-0 mt-0.5"
                          style={{ color: 'var(--rb-accent)' }}
                        />
                      )}
                      <div className="min-w-0 leading-snug">
                        <span
                          className="font-semibold"
                          style={{ color: 'var(--rb-ink)' }}
                        >
                          {storageInfo.manufacturer} storage:
                        </span>{' '}
                        <span style={{ color: 'var(--rb-ink-muted)' }}>
                          {storageLine}
                        </span>
                      </div>
                    </div>
                  )}

                  {roll.fieldNotes && (
                    <p
                      className="rb-well text-xs rounded-xl px-3 py-2"
                      style={{ color: 'var(--rb-ink-muted)' }}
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
                      {available && storageInfo && (
                        <div className="pt-1 border-t" style={{ borderColor: 'var(--rb-border)' }}>
                          <span className="font-bold">Datasheet storage:</span> {storageInfo.detail}
                        </div>
                      )}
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
