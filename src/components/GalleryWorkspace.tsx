import React, { useMemo, useState } from 'react';
import {
  BarChart3,
  Camera as CameraIcon,
  Film,
  Image as ImageIcon,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Camera, PhotoItem, Roll, STAGE_LABELS, Stage } from '../types/rollbook';

interface GalleryWorkspaceProps {
  subTab: 'rolls' | 'selects' | 'progress';
  rolls: Roll[];
  cameras: Camera[];
  photos: PhotoItem[];
  onImportPhotos: (ownerId: string, ownerLabel: string) => void;
  onToggleSelect: (photoId: string) => void;
  onSetPhotoLabel: (photoId: string, label: PhotoItem['label']) => void;
  onDeletePhoto: (photoId: string) => void;
}

export const GalleryWorkspace: React.FC<GalleryWorkspaceProps> = ({
  subTab,
  rolls,
  cameras,
  photos,
  onImportPhotos,
  onToggleSelect,
  onSetPhotoLabel,
  onDeletePhoto,
}) => {
  const [selectedOwnerId, setSelectedOwnerId] = useState<string>('ALL');
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoItem | null>(null);

  const owners = useMemo(() => {
    const list: Array<{ id: string; label: string; meta: string }> = [
      ...rolls.map((r) => ({
        id: r.id,
        label: `#${String(r.serial).padStart(3, '0')} ${r.stock}`,
        meta: `${r.format} · ${STAGE_LABELS[r.stage]}`,
      })),
      ...cameras
        .filter((c) => c.digital)
        .map((c) => ({
          id: c.id,
          label: c.name,
          meta: 'Digital',
        })),
    ];
    return list;
  }, [rolls, cameras]);

  const visiblePhotos = useMemo(() => {
    if (subTab === 'selects') return photos.filter((p) => p.select);
    if (selectedOwnerId === 'ALL') return photos;
    return photos.filter((p) => p.ownerId === selectedOwnerId);
  }, [photos, subTab, selectedOwnerId]);

  // Practice dashboard metrics
  const stats = useMemo(() => {
    const totalFrames = rolls.reduce((sum, r) => sum + Math.max(0, r.count), 0);
    const finishedOrLater = rolls.filter((r) =>
      [Stage.FINISHED, Stage.AT_LAB, Stage.DEVELOPED, Stage.SCANNED, Stage.ARCHIVED].includes(
        r.stage,
      ),
    ).length;
    const processCounts: Record<string, number> = {};
    const stockCounts: Record<string, number> = {};
    for (const r of rolls) {
      processCounts[r.process] = (processCounts[r.process] || 0) + 1;
      stockCounts[r.stock] = (stockCounts[r.stock] || 0) + 1;
    }
    const topStocks = Object.entries(stockCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    return {
      totalRolls: rolls.length,
      totalFrames,
      finishedOrLater,
      analogCameras: cameras.filter((c) => !c.digital).length,
      digitalCameras: cameras.filter((c) => c.digital).length,
      selectsCount: photos.filter((p) => p.select).length,
      keepCount: photos.filter((p) => p.label === 'keep').length,
      processCounts,
      topStocks,
    };
  }, [rolls, cameras, photos]);

  if (subTab === 'progress') {
    return (
      <div className="space-y-6 pb-8">
        <div>
          <h2 className="font-serif-rollbook text-2xl tracking-tight">Practice Progress</h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
            Summary of your rolls, frames exposed, processes, and selects.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Total Rolls', value: stats.totalRolls, icon: Film },
            { label: 'Frames Exposed', value: stats.totalFrames, icon: CameraIcon },
            { label: 'Finished / Lab', value: stats.finishedOrLater, icon: BarChart3 },
            { label: 'Starred Selects', value: stats.selectsCount, icon: Star },
          ].map((kpi) => {
            const Icon = kpi.icon;
            return (
              <div key={kpi.label} className="rb-card rounded-2xl p-4 space-y-1">
                <div className="flex items-center justify-between text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                  <span>{kpi.label}</span>
                  <Icon className="w-3.5 h-3.5 opacity-60" />
                </div>
                <div className="font-serif-rollbook text-3xl tabular-nums">{kpi.value}</div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rb-card rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="font-serif-rollbook text-lg">By Film Process</h3>
            {Object.keys(stats.processCounts).length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                No rolls logged yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {Object.entries(stats.processCounts).map(([proc, count]) => {
                  const pct = Math.round((count / Math.max(1, stats.totalRolls)) * 100);
                  return (
                    <div key={proc} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-bold">{proc}</span>
                        <span className="tabular-nums" style={{ color: 'var(--rb-ink-muted)' }}>
                          {count} roll{count === 1 ? '' : 's'} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-black/10 overflow-hidden">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${pct}%`, backgroundColor: 'var(--rb-accent)' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rb-card rounded-2xl p-4 sm:p-5 space-y-3">
            <h3 className="font-serif-rollbook text-lg">Most Shot Stocks</h3>
            {stats.topStocks.length === 0 ? (
              <p className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                Add film rolls to see stock frequency.
              </p>
            ) : (
              <div className="space-y-2">
                {stats.topStocks.map(([stock, count]) => (
                  <div
                    key={stock}
                    className="flex items-center justify-between text-xs py-1.5 border-b last:border-b-0"
                    style={{ borderColor: 'var(--rb-border)' }}
                  >
                    <span className="font-medium">{stock}</span>
                    <span
                      className="font-bold tabular-nums px-2 py-0.5 rounded-md"
                      style={{ backgroundColor: 'var(--rb-paper)' }}
                    >
                      {count} roll{count === 1 ? '' : 's'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif-rollbook text-2xl tracking-tight">
            {subTab === 'selects' ? 'Selects & Keepers' : 'Roll Contact Sheets'}
          </h2>
          <p className="text-xs mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
            {subTab === 'selects'
              ? 'Frames starred across all rolls and digital cameras.'
              : 'Import scanned negatives or digital frames, label Keep / Edit / Cull, and star your selects.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            const target =
              selectedOwnerId !== 'ALL'
                ? owners.find((o) => o.id === selectedOwnerId)
                : owners[0];
            onImportPhotos(target?.id || 'general', target?.label || 'General Archive');
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white shadow-sm cursor-pointer"
          style={{ backgroundColor: 'var(--rb-accent)' }}
        >
          <Upload className="w-3.5 h-3.5" /> Import scans / photos
        </button>
      </div>

      {subTab === 'rolls' && owners.length > 0 && (
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedOwnerId('ALL')}
            className="px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer"
            style={{
              backgroundColor: selectedOwnerId === 'ALL' ? 'var(--rb-accent)' : 'var(--rb-surface)',
              color: selectedOwnerId === 'ALL' ? '#FFFFFF' : 'var(--rb-ink)',
              borderColor: 'var(--rb-border)',
            }}
          >
            All ({photos.length})
          </button>
          {owners.map((owner) => {
            const count = photos.filter((p) => p.ownerId === owner.id).length;
            return (
              <button
                key={owner.id}
                type="button"
                onClick={() => setSelectedOwnerId(owner.id)}
                className="px-3 py-1.5 rounded-xl text-xs font-bold border shrink-0 cursor-pointer"
                style={{
                  backgroundColor:
                    selectedOwnerId === owner.id ? 'var(--rb-accent)' : 'var(--rb-surface)',
                  color: selectedOwnerId === owner.id ? '#FFFFFF' : 'var(--rb-ink)',
                  borderColor: 'var(--rb-border)',
                }}
              >
                {owner.label} {count > 0 ? `(${count})` : ''}
              </button>
            );
          })}
        </div>
      )}

      {visiblePhotos.length === 0 ? (
        <div className="rb-card rounded-2xl p-8 text-center space-y-3">
          <ImageIcon className="w-12 h-12 mx-auto opacity-30" />
          <h3 className="font-serif-rollbook text-lg">
            {subTab === 'selects' ? 'No selects starred yet' : 'No frames imported yet'}
          </h3>
          <p className="text-xs max-w-sm mx-auto" style={{ color: 'var(--rb-ink-muted)' }}>
            {subTab === 'selects'
              ? 'Star frames from your Rolls gallery to build a curated print or portfolio edit.'
              : 'Import lab scans or digital shots to review them alongside your roll metadata.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {visiblePhotos.map((photo) => (
            <div key={photo.id} className="rb-card rounded-xl overflow-hidden flex flex-col">
              <button
                type="button"
                onClick={() => setLightboxPhoto(photo)}
                className="relative aspect-[4/3] bg-black/5 overflow-hidden cursor-pointer"
              >
                <img
                  src={photo.dataUrl}
                  alt={photo.name}
                  className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-200"
                />
                {photo.label !== 'none' && (
                  <span
                    className="absolute top-2 left-2 text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-black/70 text-white"
                  >
                    {photo.label}
                  </span>
                )}
              </button>

              <div className="p-2.5 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-1">
                  <span className="truncate font-medium" title={photo.ownerLabel}>
                    {photo.ownerLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => onToggleSelect(photo.id)}
                    className="p-1 rounded hover:bg-black/5 cursor-pointer"
                    aria-label="Toggle select"
                  >
                    <Star
                      className="w-4 h-4"
                      fill={photo.select ? '#D97706' : 'none'}
                      color={photo.select ? '#D97706' : 'currentColor'}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1">
                    {(['keep', 'edit', 'cull'] as const).map((lbl) => (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() =>
                          onSetPhotoLabel(photo.id, photo.label === lbl ? 'none' : lbl)
                        }
                        className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase border cursor-pointer"
                        style={{
                          backgroundColor:
                            photo.label === lbl ? 'var(--rb-accent)' : 'transparent',
                          color: photo.label === lbl ? '#FFFFFF' : 'var(--rb-ink-muted)',
                          borderColor: 'var(--rb-border)',
                        }}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeletePhoto(photo.id)}
                    className="p-1 opacity-55 hover:opacity-100 cursor-pointer"
                    aria-label="Delete photo"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#151718] rounded-2xl overflow-hidden text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
              <div>
                <div className="text-sm font-bold">{lightboxPhoto.ownerLabel}</div>
                <div className="text-xs text-white/60">{lightboxPhoto.name}</div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                aria-label="Close lightbox"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center max-h-[75vh]">
              <img
                src={lightboxPhoto.dataUrl}
                alt={lightboxPhoto.name}
                className="max-h-[75vh] max-w-full object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
