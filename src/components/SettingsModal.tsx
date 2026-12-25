import React, { useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import { ThemeSpec } from '../types/rollbook';
import { THEME_PRESETS } from '../lib/theme';
import {
  TACTILE_ARCHETYPE_ORDER,
  TACTILE_ARCHETYPES,
  TactileEngineMode,
  TactileTuning,
  triggerTactileFeedback,
} from '../lib/tactileEngine';

import {
  ChamferFinish,
  GLASS_MATERIAL_ORDER,
  GLASS_MATERIALS,
  GlassMaterial,
} from './DockGlass';

interface SettingsModalProps {
  activeThemeId: string;
  equipmentAutoTheme: boolean;
  autoMaterialOverrides: boolean;
  matchedCameraName?: string;
  matchedMaterialName?: string;
  customTheme: ThemeSpec;
  chamferFinish: ChamferFinish;
  glassMaterial: GlassMaterial;
  topFaceReflection: boolean;
  tiltReflections: boolean;
  arCoatingEnabled: boolean;
  archivalPaperEnabled: boolean;
  fullBleedBase: boolean;
  tactileEngine: TactileEngineMode;
  activeTactileTuning: TactileTuning;
  hapticsEnabled: boolean;
  mechanicalSoundEnabled: boolean;
  onSelectTheme: (id: string) => void;
  onToggleEquipmentAutoTheme: (enabled: boolean) => void;
  onResetAutoMaterialOverrides: () => void;
  onSelectChamferFinish: (finish: ChamferFinish) => void;
  onSelectGlassMaterial: (material: GlassMaterial) => void;
  onToggleTopFaceReflection: (enabled: boolean) => void;
  onToggleTiltReflections: (enabled: boolean) => void;
  onToggleArCoating: (enabled: boolean) => void;
  onToggleArchivalPaper: (enabled: boolean) => void;
  onToggleFullBleedBase: (enabled: boolean) => void;
  onSelectTactileEngine: (mode: TactileEngineMode) => void;
  onToggleHaptics: (enabled: boolean) => void;
  onToggleMechanicalSound: (enabled: boolean) => void;
  onUpdateCustomTheme: (patch: Partial<ThemeSpec>) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onResetDemoData: () => void;
  onOpenFieldGuide: () => void;
  onReplayThoughtGuide?: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  activeThemeId,
  equipmentAutoTheme,
  autoMaterialOverrides,
  matchedCameraName,
  matchedMaterialName,
  customTheme,
  chamferFinish,
  glassMaterial,
  topFaceReflection,
  tiltReflections,
  arCoatingEnabled,
  archivalPaperEnabled,
  fullBleedBase,
  tactileEngine,
  activeTactileTuning,
  hapticsEnabled,
  mechanicalSoundEnabled,
  onSelectTheme,
  onToggleEquipmentAutoTheme,
  onResetAutoMaterialOverrides,
  onSelectChamferFinish,
  onSelectGlassMaterial,
  onToggleTopFaceReflection,
  onToggleTiltReflections,
  onToggleArCoating,
  onToggleArchivalPaper,
  onToggleFullBleedBase,
  onSelectTactileEngine,
  onToggleHaptics,
  onToggleMechanicalSound,
  onUpdateCustomTheme,
  onExportBackup,
  onImportBackup,
  onResetDemoData,
  onOpenFieldGuide,
  onReplayThoughtGuide,
  onClose,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [calibrationOpen, setCalibrationOpen] = useState(false);

  const calibrationSummary = `${GLASS_MATERIALS[glassMaterial].label} · ${chamferFinish.charAt(0).toUpperCase() + chamferFinish.slice(1)} · ${arCoatingEnabled ? 'MgF₂' : 'Bare'} · ${activeTactileTuning.shortLabel}`;

  return (
    <div
      data-ui-menu="true"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] rounded-2xl overflow-hidden flex flex-col shadow-2xl border"
        style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between rb-metallic-header"
          style={{ borderColor: 'var(--rb-border)', color: 'var(--rb-header-ink)' }}
        >
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5" />
            <h2 className="font-serif-rollbook text-xl">Settings & Theme Studio</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {/* Equipment-Based Automatic Material Theming + Theme Presets (Front & Centre) */}
          <section className="space-y-4">
            <div
              className="rb-card rounded-2xl p-4 flex items-center justify-between gap-3"
              style={{
                borderColor: equipmentAutoTheme ? 'var(--rb-accent)' : 'var(--rb-border)',
              }}
            >
              <div className="space-y-0.5 min-w-0">
                <h3 className="font-serif-rollbook text-base font-medium">
                  Equipment-based automatic theming
                </h3>
                <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                  {equipmentAutoTheme && matchedCameraName
                    ? `Active for ${matchedCameraName} · ${matchedMaterialName || 'Camera material edition'}`
                    : 'Automatically match metals, vulcanite, glass optics & mechanical damping to your active camera.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={equipmentAutoTheme}
                onClick={() => onToggleEquipmentAutoTheme(!equipmentAutoTheme)}
                className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                style={{
                  backgroundColor: equipmentAutoTheme ? 'var(--rb-accent)' : 'var(--rb-border)',
                }}
              >
                <span
                  className="inline-block h-4 w-4 rounded-full bg-white shadow transition-transform"
                  style={{
                    transform: equipmentAutoTheme ? 'translateX(22px)' : 'translateX(4px)',
                  }}
                />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <h3 className="rb-section-heading text-base">Theme Presets</h3>
                <p className="rb-meta text-xs">
                  Pick a classic camera finish manually, or keep automatic theming on above.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {THEME_PRESETS.filter((p) => !p.id.startsWith('film_')).map((preset) => {
                  const selected = !equipmentAutoTheme && activeThemeId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectTheme(preset.id)}
                      className="rb-card rounded-xl p-3.5 text-left transition-all cursor-pointer"
                      style={{
                        borderColor: selected ? 'var(--rb-accent)' : 'var(--rb-border)',
                        boxShadow: selected ? '0 0 0 2px var(--rb-accent)' : undefined,
                        opacity: equipmentAutoTheme ? 0.82 : 1,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rb-item-name text-sm">{preset.name}</span>
                        {selected && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--rb-accent)' }} />}
                      </div>
                      <p className="text-[11px] mt-1 leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                        {preset.subtitle}
                      </p>
                      {preset.opticsBadge && (
                        <div
                          className="text-[10.5px] mt-1.5 font-medium tabular-nums"
                          style={{ color: 'var(--rb-accent)' }}
                        >
                          {preset.opticsBadge}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 mt-2">
                        {[preset.headerHex, preset.dockHex, preset.paperHex, preset.accentHex, preset.highlightHex].map(
                          (hex, i) => (
                            <span
                              key={i}
                              className="w-4 h-4 rounded-full border border-black/15"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ),
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <div>
                <h3 className="rb-section-heading text-base">Film Stock Themes</h3>
                <p className="rb-meta text-xs">
                  Static palettes inspired by iconic analog emulsions and canister finishes.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {THEME_PRESETS.filter((p) => p.id.startsWith('film_')).map((preset) => {
                  const selected = !equipmentAutoTheme && activeThemeId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectTheme(preset.id)}
                      className="rb-card rounded-xl p-3.5 text-left transition-all cursor-pointer"
                      style={{
                        borderColor: selected ? 'var(--rb-accent)' : 'var(--rb-border)',
                        boxShadow: selected ? '0 0 0 2px var(--rb-accent)' : undefined,
                        opacity: equipmentAutoTheme ? 0.82 : 1,
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="rb-item-name text-sm">{preset.name}</span>
                        {selected && <Check className="w-4 h-4 shrink-0" style={{ color: 'var(--rb-accent)' }} />}
                      </div>
                      <p className="text-[11px] mt-1 leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                        {preset.subtitle}
                      </p>
                      {preset.opticsBadge && (
                        <div
                          className="text-[10.5px] mt-1.5 font-medium tabular-nums"
                          style={{ color: 'var(--rb-accent)' }}
                        >
                          {preset.opticsBadge}
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 mt-2">
                        {[preset.headerHex, preset.dockHex, preset.paperHex, preset.accentHex, preset.highlightHex].map(
                          (hex, i) => (
                            <span
                              key={i}
                              className="w-4 h-4 rounded-full border border-black/15"
                              style={{ backgroundColor: hex }}
                              title={hex}
                            />
                          ),
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Optical Bench Calibration Drawer (Always collapsed by default — 1 tap deeper) */}
          <section className="rb-card rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setCalibrationOpen((o) => !o)}
              className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-black/[0.025] transition-colors cursor-pointer"
              aria-expanded={calibrationOpen}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <SlidersHorizontal
                  className="w-4 h-4 mt-0.5 shrink-0"
                  style={{ color: 'var(--rb-accent)' }}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-serif-rollbook text-base font-medium">
                      Optical Bench Calibration
                    </h3>
                    {equipmentAutoTheme && (
                      <span
                        className="text-[10.5px] font-semibold px-2 py-0.5 rounded-md"
                        style={{
                          backgroundColor: autoMaterialOverrides
                            ? 'rgba(138, 98, 26, 0.14)'
                            : 'rgba(40, 97, 95, 0.12)',
                          color: autoMaterialOverrides ? 'var(--rb-highlight)' : 'var(--rb-accent)',
                        }}
                      >
                        {autoMaterialOverrides ? 'Calibrated' : 'Auto bench'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] mt-0.5 truncate" style={{ color: 'var(--rb-ink-muted)' }}>
                    {calibrationSummary}
                  </p>
                </div>
              </div>
              <ChevronDown
                className="w-4 h-4 shrink-0 transition-transform duration-200"
                style={{
                  color: 'var(--rb-ink-muted)',
                  transform: calibrationOpen ? 'rotate(180deg)' : 'rotate(0deg)',
                }}
              />
            </button>

            {calibrationOpen && (
              <div
                className="px-4 pb-4 pt-3 border-t space-y-4"
                style={{ borderColor: 'var(--rb-border)' }}
              >
                {equipmentAutoTheme && (
                  <div
                    className="rounded-xl px-3 py-2.5 flex items-center justify-between gap-3 text-xs border"
                    style={{
                      backgroundColor: 'var(--rb-paper)',
                      borderColor: 'var(--rb-border)',
                    }}
                  >
                    <span style={{ color: 'var(--rb-ink-muted)' }}>
                      {autoMaterialOverrides
                        ? `Custom overrides active on top of ${matchedCameraName || 'camera'}'s automatic material model.`
                        : `Automatic theming supplies its own calibrated glass, chamfer, MgF₂, reflection & paper model for ${matchedCameraName || 'your active camera'}.`}
                    </span>
                    {autoMaterialOverrides && (
                      <button
                        type="button"
                        onClick={onResetAutoMaterialOverrides}
                        className="shrink-0 font-bold hover:underline cursor-pointer"
                        style={{ color: 'var(--rb-accent)' }}
                      >
                        Use camera defaults
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">Chamfer treatment</h4>
                    <p className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                      Controls micro-facet scatter and refraction sharpness along the beveled glass rim.
                    </p>
                  </div>
                  <div
                    className="inline-flex rounded-xl p-1 border"
                    style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
                  >
                    {(['glossy', 'satin', 'matte'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => onSelectChamferFinish(f)}
                        className="px-3 py-1 rounded-lg text-xs font-bold capitalize cursor-pointer"
                        style={{
                          backgroundColor: chamferFinish === f ? 'var(--rb-accent)' : 'transparent',
                          color: chamferFinish === f ? '#FFFFFF' : 'var(--rb-ink-muted)',
                        }}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--rb-border)' }}>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h4 className="font-serif-rollbook text-base font-medium">Optical glass</h4>
                      <p className="text-[11px] font-mono" style={{ color: 'var(--rb-accent)' }}>
                        {GLASS_MATERIALS[glassMaterial].code}
                      </p>
                    </div>
                    <div
                      className="inline-flex rounded-xl p-1 border"
                      style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
                    >
                      {GLASS_MATERIAL_ORDER.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => onSelectGlassMaterial(m)}
                          className="px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer"
                          style={{
                            backgroundColor: glassMaterial === m ? 'var(--rb-accent)' : 'transparent',
                            color: glassMaterial === m ? '#FFFFFF' : 'var(--rb-ink-muted)',
                          }}
                        >
                          {GLASS_MATERIALS[m].label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                    {GLASS_MATERIALS[glassMaterial].summary}
                  </p>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">Top-face reflections</h4>
                    <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      Sharp still-water warm daylight reflection across the flat top pane.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={topFaceReflection}
                    onClick={() => onToggleTopFaceReflection(!topFaceReflection)}
                    className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                    style={{
                      backgroundColor: topFaceReflection ? 'var(--rb-accent)' : 'var(--rb-border)',
                    }}
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full bg-white shadow transition-transform"
                      style={{
                        transform: topFaceReflection ? 'translateX(22px)' : 'translateX(4px)',
                      }}
                    />
                  </button>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">Dock tilt reflections</h4>
                    <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      Shift bottom dock glass reflections with viewing angle; machined surfaces, buttons, and top panel always stay live.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tiltReflections}
                    onClick={() => onToggleTiltReflections(!tiltReflections)}
                    className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                    style={{
                      backgroundColor: tiltReflections ? 'var(--rb-accent)' : 'var(--rb-border)',
                    }}
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full bg-white shadow transition-transform"
                      style={{
                        transform: tiltReflections ? 'translateX(22px)' : 'translateX(4px)',
                      }}
                    />
                  </button>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">MgF₂ anti-reflective coating</h4>
                    <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      Quarter-wave thin-film lens coating that lowers glare and adds subtle grazing interference color.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={arCoatingEnabled}
                    onClick={() => onToggleArCoating(!arCoatingEnabled)}
                    className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                    style={{
                      backgroundColor: arCoatingEnabled ? 'var(--rb-accent)' : 'var(--rb-border)',
                    }}
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full bg-white shadow transition-transform"
                      style={{
                        transform: arCoatingEnabled ? 'translateX(22px)' : 'translateX(4px)',
                      }}
                    />
                  </button>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">Archival cotton-rag paper</h4>
                    <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      Subtle cold-press fiber grain and soft directional daylight on the page and cards. Turn off for flat paper.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={archivalPaperEnabled}
                    onClick={() => onToggleArchivalPaper(!archivalPaperEnabled)}
                    className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                    style={{
                      backgroundColor: archivalPaperEnabled ? 'var(--rb-accent)' : 'var(--rb-border)',
                    }}
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full bg-white shadow transition-transform"
                      style={{
                        transform: archivalPaperEnabled ? 'translateX(22px)' : 'translateX(4px)',
                      }}
                    />
                  </button>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-3 flex-wrap"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">Dock paint surround</h4>
                    <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      Compare the floating crystal pill against an edge-to-edge metallic lacquer base plate.
                    </p>
                  </div>
                  <div
                    className="inline-flex rounded-xl p-1 border"
                    style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
                  >
                    {([
                      [false, 'Floating'],
                      [true, 'Edge-to-edge'],
                    ] as const).map(([val, label]) => (
                      <button
                        key={label}
                        type="button"
                        onClick={() => onToggleFullBleedBase(val)}
                        className="px-3 py-1 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
                        style={{
                          backgroundColor: fullBleedBase === val ? 'var(--rb-accent)' : 'transparent',
                          color: fullBleedBase === val ? '#FFFFFF' : 'var(--rb-ink-muted)',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Mechanical Feel & Tactile Physics Engine */}
                <div
                  className="pt-3 border-t space-y-3"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">
                      Mechanical feel & damping
                    </h4>
                    <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      {activeTactileTuning.name} — {activeTactileTuning.description}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['auto', ...TACTILE_ARCHETYPE_ORDER] as TactileEngineMode[]).map((modeId) => {
                      const active = tactileEngine === modeId;
                      const label =
                        modeId === 'auto'
                          ? `Auto (${activeTactileTuning.shortLabel})`
                          : TACTILE_ARCHETYPES[modeId].shortLabel;
                      return (
                        <button
                          key={modeId}
                          type="button"
                          onClick={() => {
                            onSelectTactileEngine(modeId);
                            const preview =
                              modeId === 'auto'
                                ? activeTactileTuning
                                : TACTILE_ARCHETYPES[modeId];
                            triggerTactileFeedback(preview, 'detent', {
                              hapticsEnabled,
                              soundEnabled: mechanicalSoundEnabled,
                            });
                          }}
                          className="rb-engraved-control px-2.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer whitespace-nowrap"
                          style={{
                            backgroundColor: active ? 'var(--rb-accent)' : 'var(--rb-paper)',
                            color: active ? '#FFFFFF' : 'var(--rb-ink)',
                            borderColor: active ? 'var(--rb-accent)' : 'var(--rb-border)',
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">
                      Material-specific haptics
                    </h4>
                    <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      Subtle mechanical detents on exposure stops, frame advances, and carousel settling.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hapticsEnabled}
                    onClick={() => onToggleHaptics(!hapticsEnabled)}
                    className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                    style={{
                      backgroundColor: hapticsEnabled ? 'var(--rb-accent)' : 'var(--rb-border)',
                    }}
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full bg-white shadow transition-transform"
                      style={{
                        transform: hapticsEnabled ? 'translateX(22px)' : 'translateX(4px)',
                      }}
                    />
                  </button>
                </div>

                <div
                  className="pt-3 border-t flex items-center justify-between gap-3"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <div>
                    <h4 className="font-serif-rollbook text-base font-medium">
                      Subtle mechanical sound
                    </h4>
                    <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      Optional, hushed dial detents and advance-lever clicks calibrated to the active camera engine.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mechanicalSoundEnabled}
                    onClick={() => {
                      const next = !mechanicalSoundEnabled;
                      onToggleMechanicalSound(next);
                      if (next) {
                        triggerTactileFeedback(activeTactileTuning, 'detent', {
                          hapticsEnabled,
                          soundEnabled: true,
                        });
                      }
                    }}
                    className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer"
                    style={{
                      backgroundColor: mechanicalSoundEnabled ? 'var(--rb-accent)' : 'var(--rb-border)',
                    }}
                  >
                    <span
                      className="inline-block h-4 w-4 rounded-full bg-white shadow transition-transform"
                      style={{
                        transform: mechanicalSoundEnabled ? 'translateX(22px)' : 'translateX(4px)',
                      }}
                    />
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Custom Theme Editor */}
          <section className="rb-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif-rollbook text-base font-medium">Custom Palette</h3>
                <p className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                  Tune individual metallic header, glass dock, paper, and accent colours.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectTheme('custom')}
                className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer"
                style={{
                  backgroundColor:
                    activeThemeId === 'custom' ? 'var(--rb-accent)' : 'var(--rb-paper)',
                  color: activeThemeId === 'custom' ? '#FFFFFF' : 'var(--rb-ink)',
                }}
              >
                {activeThemeId === 'custom' ? 'Active' : 'Use custom'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
              {(
                [
                  ['headerHex', 'Header'],
                  ['dockHex', 'Dock'],
                  ['paperHex', 'Paper'],
                  ['accentHex', 'Accent'],
                  ['highlightHex', 'Highlight'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="space-y-1 block">
                  <span className="font-bold block">{label}</span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={customTheme[field]}
                      onChange={(e) => {
                        onUpdateCustomTheme({ [field]: e.target.value.toUpperCase() });
                        onSelectTheme('custom');
                      }}
                      className="w-8 h-8 rounded cursor-pointer border-0 bg-transparent"
                    />
                    <span className="font-mono text-[11px]">{customTheme[field]}</span>
                  </div>
                </label>
              ))}
            </div>
          </section>

          {/* Library & Backup */}
          <section className="rb-card rounded-2xl p-4 space-y-3">
            <h3 className="font-serif-rollbook text-base font-medium">Handbook & Library Transfer</h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFieldGuide();
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--rb-accent)' }}
              >
                <BookOpen className="w-3.5 h-3.5" /> Open Field Guide & Stock Reference
              </button>
              {onReplayThoughtGuide && (
                <button
                  type="button"
                  onClick={() => {
                    onReplayThoughtGuide();
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border hover:bg-black/5 cursor-pointer"
                  style={{ borderColor: 'var(--rb-border)' }}
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Replay first-use guide
                </button>
              )}
              <button
                type="button"
                onClick={onExportBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--rb-border)' }}
              >
                <Download className="w-3.5 h-3.5" /> Export JSON backup
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--rb-border)' }}
              >
                <Upload className="w-3.5 h-3.5" /> Import JSON backup
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      onImportBackup(reader.result);
                    }
                  };
                  reader.readAsText(file);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={onResetDemoData}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border hover:bg-black/5 cursor-pointer"
                style={{ borderColor: 'var(--rb-border)', color: 'var(--rb-highlight)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset sample shelf
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
