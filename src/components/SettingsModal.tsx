import React, { useRef } from 'react';
import { BookOpen, Check, Download, Palette, RotateCcw, Upload, X } from 'lucide-react';
import { ThemeSpec } from '../types/rollbook';
import { THEME_PRESETS } from '../lib/theme';

import {
  ChamferFinish,
  GLASS_MATERIAL_ORDER,
  GLASS_MATERIALS,
  GlassMaterial,
} from './DockGlass';

interface SettingsModalProps {
  activeThemeId: string;
  customTheme: ThemeSpec;
  chamferFinish: ChamferFinish;
  glassMaterial: GlassMaterial;
  topFaceReflection: boolean;
  tiltReflections: boolean;
  arCoatingEnabled: boolean;
  archivalPaperEnabled: boolean;
  fullBleedBase: boolean;
  onSelectTheme: (id: string) => void;
  onSelectChamferFinish: (finish: ChamferFinish) => void;
  onSelectGlassMaterial: (material: GlassMaterial) => void;
  onToggleTopFaceReflection: (enabled: boolean) => void;
  onToggleTiltReflections: (enabled: boolean) => void;
  onToggleArCoating: (enabled: boolean) => void;
  onToggleArchivalPaper: (enabled: boolean) => void;
  onToggleFullBleedBase: (enabled: boolean) => void;
  onUpdateCustomTheme: (patch: Partial<ThemeSpec>) => void;
  onExportBackup: () => void;
  onImportBackup: (jsonText: string) => void;
  onResetDemoData: () => void;
  onOpenFieldGuide: () => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  activeThemeId,
  customTheme,
  chamferFinish,
  glassMaterial,
  topFaceReflection,
  tiltReflections,
  arCoatingEnabled,
  archivalPaperEnabled,
  fullBleedBase,
  onSelectTheme,
  onSelectChamferFinish,
  onSelectGlassMaterial,
  onToggleTopFaceReflection,
  onToggleTiltReflections,
  onToggleArCoating,
  onToggleArchivalPaper,
  onToggleFullBleedBase,
  onUpdateCustomTheme,
  onExportBackup,
  onImportBackup,
  onResetDemoData,
  onOpenFieldGuide,
  onClose,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);

  return (
    <div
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
          {/* Theme Presets */}
          <section className="space-y-3">
            <div>
              <h3 className="font-serif-rollbook text-lg">Finish & Palette</h3>
              <p className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                Original Rollbook Native colourways with contrast-matched header and dock inks.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {THEME_PRESETS.map((preset) => {
                const selected = activeThemeId === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectTheme(preset.id)}
                    className="rb-card rounded-xl p-3.5 text-left transition-all cursor-pointer"
                    style={{
                      borderColor: selected ? 'var(--rb-accent)' : 'var(--rb-border)',
                      boxShadow: selected ? '0 0 0 2px var(--rb-accent)' : undefined,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold">{preset.name}</span>
                      {selected && <Check className="w-4 h-4" style={{ color: 'var(--rb-accent)' }} />}
                    </div>
                    <p className="text-[11px] mt-1 leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                      {preset.subtitle}
                    </p>
                    <div className="flex items-center gap-1.5 mt-2.5">
                      {[preset.headerHex, preset.dockHex, preset.paperHex, preset.accentHex, preset.highlightHex].map(
                        (hex, i) => (
                          <span
                            key={i}
                            className="w-5 h-5 rounded-full border border-black/15"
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
          </section>

          {/* Glass Dock Chamfer Finish & Optical Glass Material */}
          <section className="rb-card rounded-2xl p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="font-serif-rollbook text-base font-medium">Dock Glass Chamfer</h3>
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
                  <h3 className="font-serif-rollbook text-base font-medium">Optical Glass</h3>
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
                <h3 className="font-serif-rollbook text-base font-medium">Top-face reflections</h3>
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
                <h3 className="font-serif-rollbook text-base font-medium">Couple reflections to tilt</h3>
                <p className="text-xs leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                  Shift glass reflections and incident light with viewing angle instead of keeping them still.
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
                <h3 className="font-serif-rollbook text-base font-medium">MgF₂ anti-reflective coating</h3>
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
                <h3 className="font-serif-rollbook text-base font-medium">Archival cotton-rag paper</h3>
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
                <h3 className="font-serif-rollbook text-base font-medium">Dock paint surround</h3>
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
