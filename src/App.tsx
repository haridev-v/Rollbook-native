import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Film,
  FlaskConical,
  Gauge,
  Images,
  Plus,
  Settings,
} from 'lucide-react';
import {
  Camera,
  CatalogBundle,
  ChemistryBatch,
  DockTab,
  GuideArticle,
  MeterSeed,
  PhotoItem,
  Roll,
  ShipmentRecord,
  Stage,
  ThemeSpec,
} from './types/rollbook';
import { loadCatalogBundle } from './lib/catalog';
import { applyThemeToDocument } from './lib/theme';
import {
  RollbookState,
  assessPhotoNeed,
  createInitialState,
  filmInCamera,
  loadState,
  nextLabStage,
  resolveActiveTheme,
  saveState,
  todayIso,
  unloadedStage,
} from './lib/shelfStore';
import { TodayWorkspace } from './components/TodayWorkspace';
import { MeterWorkspace } from './components/MeterWorkspace';
import { RollsWorkspace } from './components/RollsWorkspace';
import { LabWorkspace } from './components/LabWorkspace';
import { GalleryWorkspace } from './components/GalleryWorkspace';
import { FieldGuideModal } from './components/FieldGuideModal';
import { SettingsModal } from './components/SettingsModal';
import { AddCameraModal, AddRollModal, LoadFilmModal } from './components/EquipmentModals';
import { DockGlass, DockNavItem } from './components/DockGlass';
import { HeaderGlass } from './components/HeaderGlass';

const DOCK_ITEMS: DockNavItem[] = [
  { id: 'today', label: 'Today', icon: CalendarDays },
  { id: 'meter', label: 'Meter', icon: Gauge },
  { id: 'rolls', label: 'Rolls', icon: Film },
  { id: 'lab', label: 'Lab', icon: FlaskConical },
  { id: 'gallery', label: 'Gallery', icon: Images },
];

export default function App() {
  const [state, setState] = useState<RollbookState>(() => loadState());
  const [catalog, setCatalog] = useState<CatalogBundle>({
    cameras: [],
    films: [],
    profiles: [],
    lenses: [],
    guide: [],
    walks: [],
  });

  // Navigation (mirrors NavigationPlan.java)
  const [activeTab, setActiveTab] = useState<DockTab>('today');
  const [todayMode, setTodayMode] = useState<'analog' | 'digital'>('analog');
  const [rollsSubTab, setRollsSubTab] = useState<'unused' | 'all'>('unused');
  const [gallerySubTab, setGallerySubTab] = useState<'rolls' | 'selects' | 'progress'>('rolls');

  // Modals & transient state
  const [meterSeed, setMeterSeed] = useState<MeterSeed | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guideArticle, setGuideArticle] = useState<GuideArticle | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addCameraMode, setAddCameraMode] = useState<boolean | null>(null);
  const [addRollOpen, setAddRollOpen] = useState(false);
  const [loadTargetCamera, setLoadTargetCamera] = useState<Camera | null>(null);
  const [toast, setToast] = useState<string>('');

  // Photo import ref
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const importOwnerRef = useRef<{ id: string; label: string }>({ id: 'general', label: 'Archive' });

  useEffect(() => {
    loadCatalogBundle().then(setCatalog);
  }, []);

  const activeTheme = useMemo(() => resolveActiveTheme(state), [state]);
  const lightweightMode = activeTheme.id === 'field_draft';

  useEffect(() => {
    applyThemeToDocument(activeTheme);
  }, [activeTheme]);

  useEffect(() => {
    document.documentElement.dataset.archivalPaper =
      state.archivalPaperEnabled && !lightweightMode ? 'on' : 'off';
  }, [state.archivalPaperEnabled, lightweightMode]);

  useEffect(() => {
    saveState(state);
  }, [state]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((current) => (current === msg ? '' : current));
    }, 2800);
  };

  const photoNeed = useMemo(
    () => assessPhotoNeed(state.cameras, state.rolls, state.chemistry, state.snoozedNeeds),
    [state.cameras, state.rolls, state.chemistry, state.snoozedNeeds],
  );

  // --- Camera & Roll Lifecycle Handlers (ShelfModel.java parity) ---
  const handleAddCamera = (cam: Omit<Camera, 'id'>) => {
    const newCam: Camera = { ...cam, id: `cam_${Date.now()}` };
    setState((prev) => ({ ...prev, cameras: [newCam, ...prev.cameras] }));
    notify(`Added ${newCam.name}`);
  };

  const handleDeleteCamera = (cameraId: string) => {
    setState((prev) => {
      if (filmInCamera(prev.rolls, cameraId)) {
        notify('Unload film before deleting its camera');
        return prev;
      }
      return { ...prev, cameras: prev.cameras.filter((c) => c.id !== cameraId) };
    });
  };

  const handleAddRoll = (input: {
    stock: string;
    format: string;
    process: string;
    iso: number;
    ei: number;
    total: number;
    fieldNotes: string;
    expiryDate?: string;
  }) => {
    setState((prev) => {
      const serial = prev.nextSerial;
      const newRoll: Roll = {
        id: `roll_${Date.now()}`,
        stock: input.stock,
        format: input.format,
        process: input.process,
        iso: input.iso,
        ei: input.ei,
        total: input.total,
        count: 0,
        stage: Stage.UNUSED,
        cameraId: '',
        lastCamera: '',
        lab: '',
        scanRef: '',
        archiveRef: '',
        notes: '',
        sent: '',
        developed: '',
        scanned: '',
        archived: '',
        serial,
        loaded: '',
        fieldNotes: input.fieldNotes,
        expiryDate: input.expiryDate,
      };
      return {
        ...prev,
        rolls: [newRoll, ...prev.rolls],
        nextSerial: serial + 1,
      };
    });
    notify(`Added ${input.stock} to film shelf`);
  };

  const handleLoadRollIntoCamera = (rollId: string, cameraId: string) => {
    const now = todayIso();
    setState((prev) => {
      const cam = prev.cameras.find((c) => c.id === cameraId);
      if (!cam) return prev;
      const existing = filmInCamera(prev.rolls, cameraId);
      const nextRolls = prev.rolls.map((r) => {
        if (existing && r.id === existing.id) {
          return {
            ...r,
            stage: unloadedStage(r.count, r.total),
            cameraId: '',
            lastCamera: cam.name,
          };
        }
        if (r.id === rollId) {
          return {
            ...r,
            stage: Stage.LOADED,
            cameraId: cam.id,
            lastCamera: cam.name,
            loaded: r.loaded || now,
          };
        }
        return r;
      });
      return { ...prev, rolls: nextRolls };
    });
    notify('Film loaded');
  };

  const handleStepFrame = (rollId: string, delta: number) => {
    setState((prev) => {
      const roll = prev.rolls.find((r) => r.id === rollId);
      if (!roll || roll.stage !== Stage.LOADED) return prev;
      const nextCount = Math.max(0, Math.min(roll.total, roll.count + delta));
      return {
        ...prev,
        rolls: prev.rolls.map((r) => (r.id === rollId ? { ...r, count: nextCount } : r)),
        cameras:
          delta > 0
            ? prev.cameras.map((c) =>
                c.id === roll.cameraId
                  ? { ...c, framesSinceBattery: (c.framesSinceBattery ?? 0) + delta }
                  : c,
              )
            : prev.cameras,
      };
    });
  };

  const handleUnloadRoll = (rollId: string, count: number) => {
    setState((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) =>
        r.id === rollId
          ? {
              ...r,
              count,
              stage: unloadedStage(count, r.total),
              cameraId: '',
            }
          : r,
      ),
    }));
    notify('Roll unloaded back to shelf');
  };

  const handleFinishRoll = (rollId: string, count: number) => {
    setState((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) =>
        r.id === rollId
          ? {
              ...r,
              count: Math.max(0, Math.min(r.total, count)),
              stage: Stage.FINISHED,
              cameraId: '',
            }
          : r,
      ),
    }));
    notify('Roll finished — ready for Lab');
  };

  const handleToggleStandby = (rollId: string) => {
    setState((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) =>
        r.id === rollId
          ? {
              ...r,
              stage:
                r.stage === Stage.STANDBY ? unloadedStage(r.count, r.total) : Stage.STANDBY,
            }
          : r,
      ),
    }));
  };

  const handleAdvanceLab = (rollId: string) => {
    const now = todayIso();
    setState((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) => {
        if (r.id !== rollId) return r;
        const next = nextLabStage(r.stage);
        if (!next) return r;
        return {
          ...r,
          stage: next,
          sent: next === Stage.AT_LAB && !r.sent ? now : r.sent,
          developed: next === Stage.DEVELOPED && !r.developed ? now : r.developed,
          scanned: next === Stage.SCANNED && !r.scanned ? now : r.scanned,
          archived: next === Stage.ARCHIVED && !r.archived ? now : r.archived,
        };
      }),
    }));
    notify('Lab stage updated');
  };

  const handleUndoSentToLab = (rollId: string) => {
    setState((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) =>
        r.id === rollId && r.stage === Stage.AT_LAB
          ? { ...r, stage: Stage.FINISHED, sent: '' }
          : r,
      ),
    }));
  };

  const handleUpdateLabDetails = (
    rollId: string,
    lab: string,
    scanRef: string,
    archiveRef: string,
    notes: string,
  ) => {
    setState((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) =>
        r.id === rollId ? { ...r, lab, scanRef, archiveRef, notes } : r,
      ),
    }));
    notify('Lab details saved');
  };

  const handleUpdateFieldNotes = (rollId: string, fieldNotes: string) => {
    setState((prev) => ({
      ...prev,
      rolls: prev.rolls.map((r) => (r.id === rollId ? { ...r, fieldNotes } : r)),
    }));
  };

  const handleDeleteRoll = (rollId: string) => {
    setState((prev) => ({
      ...prev,
      rolls: prev.rolls.filter((r) => r.id !== rollId || r.stage === Stage.LOADED),
    }));
  };

  // --- Photo Import ---
  const triggerPhotoImport = (ownerId: string, ownerLabel: string) => {
    importOwnerRef.current = { id: ownerId, label: ownerLabel };
    photoInputRef.current?.click();
  };

  const handlePhotoFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const owner = importOwnerRef.current;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        const item: PhotoItem = {
          id: `photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          ownerId: owner.id,
          ownerLabel: owner.label,
          name: file.name,
          dataUrl: reader.result,
          addedAt: todayIso(),
          label: 'none',
          select: false,
        };
        setState((prev) => ({ ...prev, photos: [item, ...prev.photos] }));
      };
      reader.readAsDataURL(file);
    });
    setActiveTab('gallery');
    setGallerySubTab('rolls');
    notify(`Imported ${files.length} photo${files.length === 1 ? '' : 's'}`);
  };

  // --- Chemistry & Shipments ---
  const handleAddChemistry = (batch: Omit<ChemistryBatch, 'id'>) => {
    setState((prev) => ({
      ...prev,
      chemistry: [{ ...batch, id: `chem_${Date.now()}` }, ...prev.chemistry],
    }));
    notify('Chemistry batch added');
  };

  const handleIncrementChemistry = (batchId: string) => {
    setState((prev) => ({
      ...prev,
      chemistry: prev.chemistry.map((b) =>
        b.id === batchId ? { ...b, rollsProcessed: b.rollsProcessed + 1 } : b,
      ),
    }));
  };

  const handleDeleteChemistry = (batchId: string) => {
    setState((prev) => ({
      ...prev,
      chemistry: prev.chemistry.filter((b) => b.id !== batchId),
    }));
  };

  const handleAddShipment = (ship: Omit<ShipmentRecord, 'id'>) => {
    setState((prev) => ({
      ...prev,
      shipments: [{ ...ship, id: `ship_${Date.now()}` }, ...prev.shipments],
    }));
    notify('Lab shipment added');
  };

  const handleToggleShipmentStatus = (shipId: string) => {
    setState((prev) => ({
      ...prev,
      shipments: prev.shipments.map((s) => {
        if (s.id !== shipId) return s;
        const order: ShipmentRecord['status'][] = ['in_transit', 'delivered', 'returned'];
        const next = order[(order.indexOf(s.status) + 1) % order.length];
        return { ...s, status: next };
      }),
    }));
  };

  const handleDeleteShipment = (shipId: string) => {
    setState((prev) => ({
      ...prev,
      shipments: prev.shipments.filter((s) => s.id !== shipId),
    }));
  };

  // --- Backup Export / Import ---
  const handleExportBackup = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rollbook-backup-${todayIso()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('Backup exported');
  };

  const handleImportBackup = (jsonText: string) => {
    try {
      const parsed = JSON.parse(jsonText) as Partial<RollbookState>;
      if (!Array.isArray(parsed.rolls) || !Array.isArray(parsed.cameras)) {
        notify('Invalid Rollbook backup file');
        return;
      }
      setState((prev) => ({ ...prev, ...parsed }));
      notify('Backup restored');
    } catch {
      notify('Could not parse JSON backup');
    }
  };

  // Sub-rail items per workspace (matches MainActivity.kt line 460)
  const subRail: Array<{ id: string; label: string; active: boolean; onClick: () => void }> =
    activeTab === 'today'
      ? [
          {
            id: 'analog',
            label: 'Analog',
            active: todayMode === 'analog',
            onClick: () => setTodayMode('analog'),
          },
          {
            id: 'digital',
            label: 'Digital',
            active: todayMode === 'digital',
            onClick: () => setTodayMode('digital'),
          },
        ]
      : activeTab === 'rolls'
      ? [
          {
            id: 'unused',
            label: 'Unused',
            active: rollsSubTab === 'unused',
            onClick: () => setRollsSubTab('unused'),
          },
          {
            id: 'all',
            label: 'All rolls',
            active: rollsSubTab === 'all',
            onClick: () => setRollsSubTab('all'),
          },
        ]
      : activeTab === 'gallery'
      ? [
          {
            id: 'rolls',
            label: 'Rolls',
            active: gallerySubTab === 'rolls',
            onClick: () => setGallerySubTab('rolls'),
          },
          {
            id: 'selects',
            label: 'Selects',
            active: gallerySubTab === 'selects',
            onClick: () => setGallerySubTab('selects'),
          },
          {
            id: 'progress',
            label: 'Progress',
            active: gallerySubTab === 'progress',
            onClick: () => setGallerySubTab('progress'),
          },
        ]
      : [];

  return (
    <div className="min-h-screen flex flex-col rb-paper-stage" style={{ backgroundColor: 'var(--rb-paper)' }}>
      {/* Thinner Sculpted Beveled Optical Glass Top Panel (mirrors HeaderGlass.kt) */}
      <HeaderGlass
        theme={activeTheme}
        chamferFinish={state.chamferFinish}
        glassMaterial={state.glassMaterial}
        topFaceReflection={state.topFaceReflection}
        tiltReflections={state.tiltReflections}
        arCoatingEnabled={state.arCoatingEnabled}
      >
        <div className="px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/textures/launcher_enamel.png"
              alt="Rollbook"
              className="w-7 h-7 rounded-lg shadow-sm object-cover shrink-0"
            />
            <span className="font-serif-rollbook text-xl tracking-tight font-medium">
              Rollbook
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setGuideArticle(null);
                setGuideOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold hover:bg-black/10 transition-colors cursor-pointer"
              title="Field Guide & Film Profiles"
            >
              <BookOpen className="w-4 h-4" />
              <span className="hidden sm:inline">Guide</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTab === 'rolls') setAddRollOpen(true);
                else setAddCameraMode(todayMode === 'digital');
              }}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-black/10 hover:bg-black/15 transition-colors cursor-pointer"
              title={activeTab === 'rolls' ? 'Add roll' : 'Add camera'}
              aria-label="Quick add"
            >
              <Plus className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-black/10 transition-colors cursor-pointer"
              title="Settings & Theme Studio"
              aria-label="Open settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Sub-navigation Rail (mirrors Rollbook Native's gold/accent rail) */}
        {subRail.length > 0 && (
          <div className="border-t border-black/10 mx-2.5">
            <div className="px-2 sm:px-3.5 flex items-center gap-6 h-10">
              {subRail.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={item.onClick}
                  className="relative h-full flex items-center text-xs font-bold tracking-wide transition-opacity cursor-pointer"
                  style={{ opacity: item.active ? 1 : 0.6 }}
                >
                  {item.label}
                  {item.active && (
                    <span
                      className="absolute bottom-0 left-0 right-0 h-[2.5px] rounded-t-full"
                      style={{ backgroundColor: 'var(--rb-highlight)' }}
                    />
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </HeaderGlass>

      {/* Main Workspace */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-5 pb-28">
        {activeTab === 'today' && (
          <TodayWorkspace
            mode={todayMode}
            cameras={state.cameras}
            rolls={state.rolls}
            catalog={catalog}
            photoNeed={photoNeed}
            paperHex={activeTheme.paperHex}
            headerHex={activeTheme.headerHex}
            tiltReflections={state.tiltReflections}
            lightweight={lightweightMode}
            onSnoozeNeed={(kind) =>
              setState((prev) => ({
                ...prev,
                snoozedNeeds: [...prev.snoozedNeeds, kind],
              }))
            }
            onStepFrame={handleStepFrame}
            onUnloadRoll={handleUnloadRoll}
            onFinishRoll={handleFinishRoll}
            onOpenLoadModal={(cam) => setLoadTargetCamera(cam)}
            onOpenAddRoll={() => setAddRollOpen(true)}
            onOpenAddCamera={(isDig) => setAddCameraMode(isDig)}
            onDeleteCamera={handleDeleteCamera}
            onUpdateFieldNotes={handleUpdateFieldNotes}
            onOpenMeter={(cam, roll) => {
              setMeterSeed({
                token: Date.now(),
                cameraName: cam?.name || 'Standalone meter',
                ei: roll?.ei || 400,
                stock: roll?.stock,
                lens: cam?.lens,
              });
              setActiveTab('meter');
            }}
            onImportPhotos={triggerPhotoImport}
            onOpenArticle={(article) => {
              setGuideArticle(article);
              setGuideOpen(true);
            }}
            onGoLab={() => setActiveTab('lab')}
            onGoGallery={() => {
              setActiveTab('gallery');
              setGallerySubTab('rolls');
            }}
          />
        )}

        {activeTab === 'meter' && <MeterWorkspace seed={meterSeed} catalog={catalog} />}

        {activeTab === 'rolls' && (
          <RollsWorkspace
            subTab={rollsSubTab}
            rolls={state.rolls}
            cameras={state.cameras}
            catalog={catalog}
            onOpenAddRoll={() => setAddRollOpen(true)}
            onLoadRollIntoCamera={handleLoadRollIntoCamera}
            onToggleStandby={handleToggleStandby}
            onFinishRoll={handleFinishRoll}
            onAdvanceLab={handleAdvanceLab}
            onDeleteRoll={handleDeleteRoll}
          />
        )}

        {activeTab === 'lab' && (
          <LabWorkspace
            rolls={state.rolls}
            chemistry={state.chemistry}
            shipments={state.shipments}
            catalog={catalog}
            onAdvanceLab={handleAdvanceLab}
            onUndoSentToLab={handleUndoSentToLab}
            onUpdateLabDetails={handleUpdateLabDetails}
            onAddChemistry={handleAddChemistry}
            onIncrementChemistry={handleIncrementChemistry}
            onDeleteChemistry={handleDeleteChemistry}
            onAddShipment={handleAddShipment}
            onToggleShipmentStatus={handleToggleShipmentStatus}
            onDeleteShipment={handleDeleteShipment}
            onImportPhotos={triggerPhotoImport}
          />
        )}

        {activeTab === 'gallery' && (
          <GalleryWorkspace
            subTab={gallerySubTab}
            rolls={state.rolls}
            cameras={state.cameras}
            photos={state.photos}
            onImportPhotos={triggerPhotoImport}
            onToggleSelect={(photoId) =>
              setState((prev) => ({
                ...prev,
                photos: prev.photos.map((p) =>
                  p.id === photoId ? { ...p, select: !p.select } : p,
                ),
              }))
            }
            onSetPhotoLabel={(photoId, label) =>
              setState((prev) => ({
                ...prev,
                photos: prev.photos.map((p) => (p.id === photoId ? { ...p, label } : p)),
              }))
            }
            onDeletePhoto={(photoId) =>
              setState((prev) => ({
                ...prev,
                photos: prev.photos.filter((p) => p.id !== photoId),
              }))
            }
          />
        )}
      </main>

      {/* Single-piece chamfered optical glass dock (ported from DockGlass.kt) */}
      <DockGlass
        items={DOCK_ITEMS}
        activeTab={activeTab}
        theme={activeTheme}
        chamferFinish={state.chamferFinish}
        glassMaterial={state.glassMaterial}
        topFaceReflection={state.topFaceReflection}
        tiltReflections={state.tiltReflections}
        arCoatingEnabled={state.arCoatingEnabled}
        fullBleedBase={state.fullBleedBase}
        onSelect={setActiveTab}
      />

      {/* Hidden Photo Import Input */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          handlePhotoFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Toast feedback */}
      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-black/85 text-white text-xs font-bold shadow-lg">
          {toast}
        </div>
      )}

      {/* Modals */}
      {guideOpen && (
        <FieldGuideModal
          catalog={catalog}
          initialArticle={guideArticle}
          onClose={() => setGuideOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          activeThemeId={state.activeThemeId}
          customTheme={state.customTheme}
          chamferFinish={state.chamferFinish}
          glassMaterial={state.glassMaterial}
          topFaceReflection={state.topFaceReflection}
          tiltReflections={state.tiltReflections}
          arCoatingEnabled={state.arCoatingEnabled}
          archivalPaperEnabled={state.archivalPaperEnabled}
          fullBleedBase={state.fullBleedBase}
          onSelectTheme={(id) => setState((prev) => ({ ...prev, activeThemeId: id }))}
          onSelectChamferFinish={(chamferFinish) =>
            setState((prev) => ({ ...prev, chamferFinish }))
          }
          onSelectGlassMaterial={(glassMaterial) =>
            setState((prev) => ({ ...prev, glassMaterial }))
          }
          onToggleTopFaceReflection={(topFaceReflection) =>
            setState((prev) => ({ ...prev, topFaceReflection }))
          }
          onToggleTiltReflections={(tiltReflections) =>
            setState((prev) => ({ ...prev, tiltReflections }))
          }
          onToggleArCoating={(arCoatingEnabled) =>
            setState((prev) => ({ ...prev, arCoatingEnabled }))
          }
          onToggleArchivalPaper={(archivalPaperEnabled) =>
            setState((prev) => ({ ...prev, archivalPaperEnabled }))
          }
          onToggleFullBleedBase={(fullBleedBase) =>
            setState((prev) => ({ ...prev, fullBleedBase }))
          }
          onUpdateCustomTheme={(patch: Partial<ThemeSpec>) =>
            setState((prev) => ({
              ...prev,
              customTheme: { ...prev.customTheme, ...patch },
            }))
          }
          onExportBackup={handleExportBackup}
          onImportBackup={handleImportBackup}
          onResetDemoData={() => {
            setState(createInitialState());
            setSettingsOpen(false);
            notify('Sample shelf restored');
          }}
          onOpenFieldGuide={() => {
            setGuideArticle(null);
            setGuideOpen(true);
          }}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {addCameraMode !== null && (
        <AddCameraModal
          defaultDigital={addCameraMode}
          catalog={catalog}
          onAdd={handleAddCamera}
          onClose={() => setAddCameraMode(null)}
        />
      )}

      {addRollOpen && (
        <AddRollModal
          catalog={catalog}
          onAdd={handleAddRoll}
          onClose={() => setAddRollOpen(false)}
        />
      )}

      {loadTargetCamera && (
        <LoadFilmModal
          camera={loadTargetCamera}
          rolls={state.rolls}
          catalog={catalog}
          onLoad={handleLoadRollIntoCamera}
          onOpenAddRoll={() => setAddRollOpen(true)}
          onClose={() => setLoadTargetCamera(null)}
        />
      )}
    </div>
  );
}
