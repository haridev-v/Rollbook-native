import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Beaker,
  Check,
  Clock,
  Package,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Thermometer,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  CatalogBundle,
  ChemistryBatch,
  Roll,
  STAGE_LABELS,
  ShipmentRecord,
  Stage,
} from '../types/rollbook';
import { DEV_RECIPES, DevRecipe } from '../lib/chemistryData';
import { findFilmArt } from '../lib/catalog';
import { nextLabStage, todayIso } from '../lib/shelfStore';

interface LabWorkspaceProps {
  rolls: Roll[];
  chemistry: ChemistryBatch[];
  shipments: ShipmentRecord[];
  catalog: CatalogBundle;
  onAdvanceLab: (rollId: string) => void;
  onUndoSentToLab: (rollId: string) => void;
  onUpdateLabDetails: (
    rollId: string,
    lab: string,
    scanRef: string,
    archiveRef: string,
    notes: string,
  ) => void;
  onAddChemistry: (batch: Omit<ChemistryBatch, 'id'>) => void;
  onIncrementChemistry: (batchId: string) => void;
  onDeleteChemistry: (batchId: string) => void;
  onAddShipment: (shipment: Omit<ShipmentRecord, 'id'>) => void;
  onToggleShipmentStatus: (shipmentId: string) => void;
  onDeleteShipment: (shipmentId: string) => void;
  onImportPhotos: (ownerId: string, ownerLabel: string) => void;
}

const LAB_STAGES: Stage[] = [
  Stage.FINISHED,
  Stage.AT_LAB,
  Stage.DEVELOPED,
  Stage.SCANNED,
  Stage.ARCHIVED,
];

function formatTimer(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function beepTone(freq = 880, durationMs = 180) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = 0.08;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {
    // Ignore if audio context is blocked
  }
}

export const LabWorkspace: React.FC<LabWorkspaceProps> = ({
  rolls,
  chemistry,
  shipments,
  catalog,
  onAdvanceLab,
  onUndoSentToLab,
  onUpdateLabDetails,
  onAddChemistry,
  onIncrementChemistry,
  onDeleteChemistry,
  onAddShipment,
  onToggleShipmentStatus,
  onDeleteShipment,
  onImportPhotos,
}) => {
  const [section, setSection] = useState<'pipeline' | 'timer' | 'chemistry' | 'shipments'>('pipeline');
  const [editingRollId, setEditingRollId] = useState<string | null>(null);
  const [labDraft, setLabDraft] = useState({ lab: '', scanRef: '', archiveRef: '', notes: '' });

  // Home Dev Timer state
  const [selectedRecipeId, setSelectedRecipeId] = useState<string>(DEV_RECIPES[0].id);
  const selectedRecipe: DevRecipe = useMemo(
    () => DEV_RECIPES.find((r) => r.id === selectedRecipeId) ?? DEV_RECIPES[0],
    [selectedRecipeId],
  );
  const [stageIdx, setStageIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState(DEV_RECIPES[0].stages[0].seconds);
  const [running, setRunning] = useState(false);
  const [agitateFlash, setAgitateFlash] = useState(false);
  const prevRecipeRef = useRef(selectedRecipeId);

  // Chemistry form
  const [chemName, setChemName] = useState('');
  const [chemProcess, setChemProcess] = useState<'B&W' | 'C-41' | 'E-6' | 'ECN-2'>('B&W');
  const [chemExpiry, setChemExpiry] = useState('');
  const [chemCapacity, setChemCapacity] = useState(12);

  // Shipment form
  const [shipLab, setShipLab] = useState('');
  const [shipCarrier, setShipCarrier] = useState('USPS Priority');
  const [shipTracking, setShipTracking] = useState('');

  useEffect(() => {
    if (prevRecipeRef.current !== selectedRecipeId) {
      prevRecipeRef.current = selectedRecipeId;
      setRunning(false);
      setStageIdx(0);
      setRemainingSec(selectedRecipe.stages[0].seconds);
      setAgitateFlash(false);
    }
  }, [selectedRecipeId, selectedRecipe]);

  const currentStage = selectedRecipe.stages[stageIdx] ?? selectedRecipe.stages[0];

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          beepTone(1046, 320);
          if (stageIdx < selectedRecipe.stages.length - 1) {
            const nextIdx = stageIdx + 1;
            setStageIdx(nextIdx);
            return selectedRecipe.stages[nextIdx].seconds;
          }
          setRunning(false);
          return 0;
        }
        const nextVal = prev - 1;
        const elapsed = currentStage.seconds - nextVal;
        if (
          currentStage.agitationIntervalSec > 0 &&
          elapsed > 0 &&
          elapsed % currentStage.agitationIntervalSec === 0
        ) {
          beepTone(660, 140);
          setAgitateFlash(true);
          window.setTimeout(() => setAgitateFlash(false), 3500);
        }
        return nextVal;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, stageIdx, selectedRecipe, currentStage]);

  const labRolls = useMemo(
    () => rolls.filter((r) => LAB_STAGES.includes(r.stage)),
    [rolls],
  );

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-rollbook text-2xl tracking-tight">Lab & Darkroom</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
            Track lab stages, run home development timers, and monitor chemistry capacity.
          </p>
        </div>
        <div
          className="inline-flex rounded-xl p-1 border flex-wrap"
          style={{ backgroundColor: 'var(--rb-surface)', borderColor: 'var(--rb-border)' }}
        >
          {(
            [
              ['pipeline', 'Pipeline'],
              ['timer', 'Dev Timer'],
              ['chemistry', 'Chemistry'],
              ['shipments', 'Shipments'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className="px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer"
              style={{
                backgroundColor: section === id ? 'var(--rb-accent)' : 'transparent',
                color: section === id ? '#FFFFFF' : 'var(--rb-ink-muted)',
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* SECTION 1: LAB PIPELINE */}
      {section === 'pipeline' && (
        <div className="space-y-4">
          {labRolls.length === 0 ? (
            <div className="rb-card rounded-2xl p-8 text-center space-y-3">
              <img
                src="/textures/empty_lab.png"
                alt="Empty lab queue"
                className="w-24 h-24 mx-auto object-contain opacity-75"
              />
              <h3 className="font-serif-rollbook text-lg">No rolls in the lab queue</h3>
              <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--rb-ink-muted)' }}>
                Finish a loaded roll from the Today tab to move it through lab development, scanning, and archiving.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {labRolls.map((roll) => {
                const filmArt = findFilmArt(roll.stock, catalog.films);
                const next = nextLabStage(roll.stage);
                const isEditing = editingRollId === roll.id;
                const stageIndex = LAB_STAGES.indexOf(roll.stage);

                return (
                  <div key={roll.id} className="rb-card rounded-2xl p-4 sm:p-5 space-y-3.5">
                    <div className="flex items-start gap-3">
                      <div
                        className="w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 p-1"
                        style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
                      >
                        {filmArt ? (
                          <img src={filmArt} alt={roll.stock} className="w-full h-full object-contain" />
                        ) : (
                          <Beaker className="w-5 h-5 opacity-40" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-serif-rollbook text-base font-medium truncate">
                            #{String(roll.serial).padStart(3, '0')} · {roll.stock}
                          </h3>
                          <span
                            className="text-[11px] font-bold px-2 py-0.5 rounded-md text-white shrink-0"
                            style={{ backgroundColor: 'var(--rb-highlight)' }}
                          >
                            {STAGE_LABELS[roll.stage]}
                          </span>
                        </div>
                        <div className="text-xs mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
                          {roll.format} · {roll.process} · EI {roll.ei}
                          {roll.lastCamera ? ` · ${roll.lastCamera}` : ''}
                        </div>
                      </div>
                    </div>

                    {/* 5-step progress track */}
                    <div className="grid grid-cols-5 gap-1">
                      {LAB_STAGES.map((st, idx) => (
                        <div key={st} className="space-y-1">
                          <div
                            className="h-1.5 rounded-full"
                            style={{
                              backgroundColor:
                                idx <= stageIndex ? 'var(--rb-accent)' : 'rgba(0,0,0,0.09)',
                            }}
                          />
                          <div
                            className="text-[10px] truncate text-center"
                            style={{
                              color: idx <= stageIndex ? 'var(--rb-ink)' : 'var(--rb-ink-muted)',
                              fontWeight: idx === stageIndex ? 700 : 400,
                            }}
                          >
                            {STAGE_LABELS[st]}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Lab Details display or edit form */}
                    {isEditing ? (
                      <div
                        className="rounded-xl p-3 border space-y-2 text-xs"
                        style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
                      >
                        <input
                          type="text"
                          value={labDraft.lab}
                          onChange={(e) => setLabDraft((d) => ({ ...d, lab: e.target.value }))}
                          placeholder="Lab name or Home Darkroom"
                          className="w-full px-2.5 py-1.5 rounded-lg border bg-white"
                          style={{ borderColor: 'var(--rb-border)' }}
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={labDraft.scanRef}
                            onChange={(e) => setLabDraft((d) => ({ ...d, scanRef: e.target.value }))}
                            placeholder="Scan / Order ref"
                            className="w-full px-2.5 py-1.5 rounded-lg border bg-white"
                            style={{ borderColor: 'var(--rb-border)' }}
                          />
                          <input
                            type="text"
                            value={labDraft.archiveRef}
                            onChange={(e) =>
                              setLabDraft((d) => ({ ...d, archiveRef: e.target.value }))
                            }
                            placeholder="Binder / Sleeve ref"
                            className="w-full px-2.5 py-1.5 rounded-lg border bg-white"
                            style={{ borderColor: 'var(--rb-border)' }}
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={labDraft.notes}
                          onChange={(e) => setLabDraft((d) => ({ ...d, notes: e.target.value }))}
                          placeholder="Development notes (push/pull, scanner, chemistry)..."
                          className="w-full px-2.5 py-1.5 rounded-lg border bg-white"
                          style={{ borderColor: 'var(--rb-border)' }}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingRollId(null)}
                            className="px-2.5 py-1 rounded-lg hover:bg-black/5 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateLabDetails(
                                roll.id,
                                labDraft.lab,
                                labDraft.scanRef,
                                labDraft.archiveRef,
                                labDraft.notes,
                              );
                              setEditingRollId(null);
                            }}
                            className="px-3 py-1 rounded-lg text-white font-bold cursor-pointer"
                            style={{ backgroundColor: 'var(--rb-accent)' }}
                          >
                            Save details
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div
                        className="rounded-xl px-3 py-2 text-xs space-y-0.5 border"
                        style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
                      >
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>
                            <strong>Lab:</strong> {roll.lab || 'Not specified'}
                          </span>
                          {roll.scanRef && (
                            <span>
                              <strong>Scan ref:</strong> {roll.scanRef}
                            </span>
                          )}
                          {roll.archiveRef && (
                            <span>
                              <strong>Archive:</strong> {roll.archiveRef}
                            </span>
                          )}
                        </div>
                        {roll.notes && (
                          <div style={{ color: 'var(--rb-ink-muted)' }}>{roll.notes}</div>
                        )}
                      </div>
                    )}

                    {/* Card actions */}
                    <div
                      className="pt-2.5 border-t flex items-center justify-between gap-2 flex-wrap text-xs"
                      style={{ borderColor: 'var(--rb-border)' }}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        {next && (
                          <button
                            type="button"
                            onClick={() => onAdvanceLab(roll.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold text-white cursor-pointer"
                            style={{ backgroundColor: 'var(--rb-accent)' }}
                          >
                            Move to {STAGE_LABELS[next]} <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                        {roll.stage === Stage.AT_LAB && (
                          <button
                            type="button"
                            onClick={() => onUndoSentToLab(roll.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border hover:bg-black/5 cursor-pointer"
                            style={{ borderColor: 'var(--rb-border)' }}
                          >
                            <Undo2 className="w-3 h-3" /> Undo sent
                          </button>
                        )}
                        {(roll.stage === Stage.SCANNED || roll.stage === Stage.ARCHIVED) && (
                          <button
                            type="button"
                            onClick={() =>
                              onImportPhotos(
                                roll.id,
                                `#${String(roll.serial).padStart(3, '0')} ${roll.stock}`,
                              )
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border font-bold hover:bg-black/5 cursor-pointer"
                            style={{ borderColor: 'var(--rb-border)', color: 'var(--rb-accent)' }}
                          >
                            <Upload className="w-3 h-3" /> Import scans
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRollId(roll.id);
                          setLabDraft({
                            lab: roll.lab,
                            scanRef: roll.scanRef,
                            archiveRef: roll.archiveRef,
                            notes: roll.notes,
                          });
                        }}
                        className="font-bold hover:underline cursor-pointer"
                        style={{ color: 'var(--rb-accent)' }}
                      >
                        Edit details
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SECTION 2: HOME DEVELOPMENT TIMER */}
      {section === 'timer' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
          <div className="lg:col-span-2 rb-card rounded-2xl p-4 space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--rb-ink-muted)' }}>
              Manufacturer Recipes
            </div>
            <div className="space-y-1.5 max-h-[440px] overflow-y-auto pr-1">
              {DEV_RECIPES.map((recipe) => (
                <button
                  key={recipe.id}
                  type="button"
                  onClick={() => setSelectedRecipeId(recipe.id)}
                  className="w-full text-left p-3 rounded-xl border transition-colors cursor-pointer"
                  style={{
                    borderColor:
                      selectedRecipe.id === recipe.id ? 'var(--rb-accent)' : 'var(--rb-border)',
                    backgroundColor:
                      selectedRecipe.id === recipe.id
                        ? 'color-mix(in srgb, var(--rb-accent) 10%, var(--rb-surface))'
                        : 'var(--rb-paper)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{recipe.stock}</span>
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/5"
                    >
                      {recipe.process}
                    </span>
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
                    {recipe.developer} ({recipe.dilution}) · EI {recipe.ei} · {recipe.tempC} °C
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-3 space-y-4">
            <div
              className="rounded-2xl p-5 sm:p-6 text-white shadow-lg space-y-4 transition-all"
              style={{
                background: agitateFlash
                  ? 'linear-gradient(145deg, #7A1C2E 0%, #3E1019 100%)'
                  : 'linear-gradient(145deg, #1A2122 0%, color-mix(in srgb, var(--rb-accent) 40%, #15191A) 100%)',
              }}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[11px] uppercase tracking-widest text-white/65">
                    Step {stageIdx + 1} of {selectedRecipe.stages.length}
                  </div>
                  <h3 className="font-serif-rollbook text-xl sm:text-2xl mt-0.5">
                    {currentStage.name}
                  </h3>
                </div>
                <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 text-xs font-bold tabular-nums">
                  <Thermometer className="w-3.5 h-3.5 text-amber-300" />
                  {currentStage.tempC} °C
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 py-2">
                <div className="font-serif-rollbook text-5xl sm:text-6xl tabular-nums tracking-tight">
                  {formatTimer(remainingSec)}
                </div>
                {agitateFlash && (
                  <div className="px-3 py-1.5 rounded-xl bg-amber-300 text-black text-xs font-bold animate-pulse">
                    AGITATE NOW
                  </div>
                )}
              </div>

              <p className="text-xs text-white/80 leading-relaxed">{currentStage.agitation}</p>

              <div className="flex items-center gap-2 pt-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-white text-black hover:bg-white/90 cursor-pointer"
                >
                  {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  {running ? 'Pause' : 'Start timer'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setRemainingSec(currentStage.seconds);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/20 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Reset step
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (stageIdx < selectedRecipe.stages.length - 1) {
                      const next = stageIdx + 1;
                      setRunning(false);
                      setStageIdx(next);
                      setRemainingSec(selectedRecipe.stages[next].seconds);
                    }
                  }}
                  disabled={stageIdx >= selectedRecipe.stages.length - 1}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                >
                  <SkipForward className="w-3.5 h-3.5" /> Next step
                </button>
              </div>
            </div>

            <div className="rb-card rounded-2xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold uppercase tracking-wider" style={{ color: 'var(--rb-ink-muted)' }}>
                  Full Schedule
                </span>
                <span className="text-[11px]" style={{ color: 'var(--rb-ink-muted)' }}>
                  {selectedRecipe.source}
                </span>
              </div>
              <div className="divide-y" style={{ borderColor: 'var(--rb-border)' }}>
                {selectedRecipe.stages.map((st, idx) => (
                  <button
                    key={st.name}
                    type="button"
                    onClick={() => {
                      setRunning(false);
                      setStageIdx(idx);
                      setRemainingSec(st.seconds);
                    }}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left text-xs hover:bg-black/[0.02] px-2 rounded-lg cursor-pointer"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0"
                        style={{
                          backgroundColor:
                            idx === stageIdx
                              ? 'var(--rb-accent)'
                              : idx < stageIdx
                              ? 'color-mix(in srgb, var(--rb-accent) 20%, transparent)'
                              : 'rgba(0,0,0,0.08)',
                          color: idx === stageIdx ? '#FFFFFF' : 'var(--rb-ink)',
                        }}
                      >
                        {idx < stageIdx ? <Check className="w-3 h-3" /> : idx + 1}
                      </span>
                      <span className={idx === stageIdx ? 'font-bold truncate' : 'truncate'}>
                        {st.name}
                      </span>
                    </div>
                    <span className="tabular-nums font-bold shrink-0" style={{ color: 'var(--rb-ink-muted)' }}>
                      <Clock className="w-3 h-3 inline mr-1 opacity-60" />
                      {formatTimer(st.seconds)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: CHEMISTRY LEDGER */}
      {section === 'chemistry' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            {chemistry.map((batch) => {
              const pct = Math.min(100, Math.round((batch.rollsProcessed / Math.max(1, batch.capacityRolls)) * 100));
              return (
                <div key={batch.id} className="rb-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-serif-rollbook text-base font-medium">{batch.name}</h3>
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-black/5">
                          {batch.process}
                        </span>
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
                        Mixed {batch.mixedDate} · Expires {batch.expiryDate || 'Not set'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteChemistry(batch.id)}
                      className="p-1.5 rounded-lg hover:bg-black/5 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label="Delete chemistry batch"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="tabular-nums font-bold">
                        {batch.rollsProcessed} / {batch.capacityRolls} rolls processed
                      </span>
                      <span className="tabular-nums" style={{ color: 'var(--rb-ink-muted)' }}>
                        {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/10 overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: pct >= 85 ? 'var(--rb-highlight)' : 'var(--rb-accent)',
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                      {batch.notes || 'No batch notes'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onIncrementChemistry(batch.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold text-white shrink-0 cursor-pointer"
                      style={{ backgroundColor: 'var(--rb-accent)' }}
                    >
                      <Plus className="w-3 h-3" /> Log 1 roll
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chemName.trim()) return;
              onAddChemistry({
                name: chemName.trim(),
                process: chemProcess,
                mixedDate: todayIso(),
                expiryDate: chemExpiry,
                rollsProcessed: 0,
                capacityRolls: Math.max(1, chemCapacity),
                notes: '',
              });
              setChemName('');
              setChemExpiry('');
            }}
            className="rb-card rounded-2xl p-4 space-y-3 h-fit"
          >
            <div className="font-serif-rollbook text-base font-medium">Log mixed chemistry</div>
            <div className="space-y-2 text-xs">
              <label className="block space-y-1">
                <span className="font-bold">Batch Name</span>
                <input
                  type="text"
                  required
                  value={chemName}
                  onChange={(e) => setChemName(e.target.value)}
                  placeholder="e.g. Rodinal 1+50 or Cs41 1L"
                  className="w-full px-3 py-2 rounded-xl border bg-white"
                  style={{ borderColor: 'var(--rb-border)' }}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="font-bold">Process</span>
                  <select
                    value={chemProcess}
                    onChange={(e) =>
                      setChemProcess(e.target.value as 'B&W' | 'C-41' | 'E-6' | 'ECN-2')
                    }
                    className="w-full px-2.5 py-2 rounded-xl border bg-white"
                    style={{ borderColor: 'var(--rb-border)' }}
                  >
                    <option value="B&W">B&W</option>
                    <option value="C-41">C-41</option>
                    <option value="E-6">E-6</option>
                    <option value="ECN-2">ECN-2</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="font-bold">Capacity (rolls)</span>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={chemCapacity}
                    onChange={(e) => setChemCapacity(parseInt(e.target.value || '10', 10))}
                    className="w-full px-2.5 py-2 rounded-xl border bg-white"
                    style={{ borderColor: 'var(--rb-border)' }}
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="font-bold">Expected Expiry Date</span>
                <input
                  type="date"
                  value={chemExpiry}
                  onChange={(e) => setChemExpiry(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border bg-white"
                  style={{ borderColor: 'var(--rb-border)' }}
                />
              </label>
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--rb-accent)' }}
            >
              Add batch
            </button>
          </form>
        </div>
      )}

      {/* SECTION 4: SHIPMENTS */}
      {section === 'shipments' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <div className="lg:col-span-2 space-y-3">
            {shipments.length === 0 ? (
              <div className="rb-card rounded-2xl p-6 text-center text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                No lab mailers recorded yet.
              </div>
            ) : (
              shipments.map((ship) => (
                <div key={ship.id} className="rb-card rounded-2xl p-4 flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Package className="w-4 h-4" style={{ color: 'var(--rb-accent)' }} />
                      <span className="font-serif-rollbook text-base font-medium">
                        {ship.labName}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-black/5 capitalize">
                        {ship.status.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                      {ship.carrier} · Tracking: <strong className="tabular-nums">{ship.trackingNumber}</strong> · Sent {ship.sentDate}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onToggleShipmentStatus(ship.id)}
                      className="px-2.5 py-1.5 rounded-lg text-xs font-bold border hover:bg-black/5 cursor-pointer"
                      style={{ borderColor: 'var(--rb-border)' }}
                    >
                      Advance status
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteShipment(ship.id)}
                      className="p-1.5 rounded-lg hover:bg-black/5 opacity-60 hover:opacity-100 cursor-pointer"
                      aria-label="Delete shipment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!shipLab.trim() || !shipTracking.trim()) return;
              onAddShipment({
                labName: shipLab.trim(),
                carrier: shipCarrier.trim() || 'Courier',
                trackingNumber: shipTracking.trim(),
                rollIds: [],
                sentDate: todayIso(),
                status: 'in_transit',
              });
              setShipLab('');
              setShipTracking('');
            }}
            className="rb-card rounded-2xl p-4 space-y-3 h-fit"
          >
            <div className="font-serif-rollbook text-base font-medium">Track lab mailer</div>
            <div className="space-y-2 text-xs">
              <input
                type="text"
                required
                value={shipLab}
                onChange={(e) => setShipLab(e.target.value)}
                placeholder="Lab destination"
                className="w-full px-3 py-2 rounded-xl border bg-white"
                style={{ borderColor: 'var(--rb-border)' }}
              />
              <input
                type="text"
                value={shipCarrier}
                onChange={(e) => setShipCarrier(e.target.value)}
                placeholder="Carrier (DHL, USPS, Royal Mail...)"
                className="w-full px-3 py-2 rounded-xl border bg-white"
                style={{ borderColor: 'var(--rb-border)' }}
              />
              <input
                type="text"
                required
                value={shipTracking}
                onChange={(e) => setShipTracking(e.target.value)}
                placeholder="Tracking number"
                className="w-full px-3 py-2 rounded-xl border bg-white"
                style={{ borderColor: 'var(--rb-border)' }}
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
              style={{ backgroundColor: 'var(--rb-accent)' }}
            >
              Add shipment
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
