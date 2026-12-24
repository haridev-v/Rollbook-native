import React, { useMemo, useState } from 'react';
import { Camera as CameraIcon, Film, Search, Snowflake, Thermometer, X } from 'lucide-react';
import { Camera, CatalogBundle, Roll, Stage } from '../types/rollbook';
import { findFilmArt } from '../lib/catalog';
import { getFilmStorageGuidance } from '../lib/filmStorage';
import { isCompatible, isRollAvailable } from '../lib/shelfStore';

interface AddCameraModalProps {
  defaultDigital: boolean;
  catalog: CatalogBundle;
  onAdd: (camera: Omit<Camera, 'id'>) => void;
  onClose: () => void;
}

export const AddCameraModal: React.FC<AddCameraModalProps> = ({
  defaultDigital,
  catalog,
  onAdd,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [name, setName] = useState('');
  const [lens, setLens] = useState('');
  const [format, setFormat] = useState(defaultDigital ? 'Digital' : '35 mm');
  const [digital, setDigital] = useState(defaultDigital);
  const [selectedArt, setSelectedArt] = useState<string | undefined>(undefined);

  const matchingCameras = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = catalog.cameras.filter((c) => {
      const isDig = c.group.toLowerCase().includes('digital');
      if (digital && !isDig) return false;
      if (!digital && isDig) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.group.toLowerCase().includes(q);
    });
    return list.slice(0, 18);
  }, [catalog.cameras, query, digital]);

  const matchingLenses = useMemo(() => {
    const q = lens.trim().toLowerCase();
    if (!q) return catalog.lenses.slice(0, 6);
    return catalog.lenses.filter((l) => l.toLowerCase().includes(q)).slice(0, 6);
  }, [catalog.lenses, lens]);

  return (
    <div
      data-ui-menu="true"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] rounded-2xl overflow-hidden flex flex-col shadow-2xl border"
        style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between rb-metallic-header"
          style={{ borderColor: 'var(--rb-border)', color: 'var(--rb-header-ink)' }}
        >
          <div className="flex items-center gap-2">
            <CameraIcon className="w-4 h-4" />
            <h2 className="font-serif-rollbook text-lg">Add Camera</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            onAdd({
              name: name.trim(),
              lens: lens.trim(),
              format: digital ? 'Digital' : format,
              digital,
              lensKit: lens.trim() ? [lens.trim()] : [],
              art: selectedArt,
              framesSinceBattery: 0,
            });
            onClose();
          }}
          className="flex-1 overflow-y-auto p-5 space-y-4 text-xs"
        >
          <div className="flex items-center gap-2">
            {([false, true] as const).map((isDig) => (
              <button
                key={String(isDig)}
                type="button"
                onClick={() => {
                  setDigital(isDig);
                  setFormat(isDig ? 'Digital' : '35 mm');
                }}
                className="flex-1 py-2 rounded-xl font-bold border cursor-pointer"
                style={{
                  backgroundColor: digital === isDig ? 'var(--rb-accent)' : 'var(--rb-surface)',
                  color: digital === isDig ? '#FFFFFF' : 'var(--rb-ink)',
                  borderColor: 'var(--rb-border)',
                }}
              >
                {isDig ? 'Digital camera' : 'Analog film camera'}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <label className="font-bold block">Pick from Rollbook catalog (223 bodies)</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Nikon, Leica, Canon, Pentax, Mamiya, Hasselblad..."
                className="rb-input w-full pl-8 pr-3 py-2 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto p-0.5">
              {matchingCameras.map((cam) => (
                <button
                  key={cam.name}
                  type="button"
                  onClick={() => {
                    setName(cam.name);
                    setSelectedArt(`/assets/camera_art/${cam.art}`);
                    if (!digital) {
                      if (cam.group.includes('120')) setFormat('120');
                      else if (cam.group.includes('35')) setFormat('35 mm');
                      else if (cam.group.includes('Large') || cam.group.includes('4x5')) setFormat('4x5');
                      else setFormat('35 mm');
                    }
                  }}
                  className="rb-card rounded-xl p-2 flex items-center gap-2 text-left hover:border-black/30 cursor-pointer"
                  style={{
                    borderColor: name === cam.name ? 'var(--rb-accent)' : 'var(--rb-border)',
                  }}
                >
                  <img
                    src={`/assets/camera_art/${cam.art}`}
                    alt={cam.name}
                    className="w-9 h-9 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-bold truncate">{cam.name}</div>
                    <div className="text-[10px] truncate" style={{ color: 'var(--rb-ink-muted)' }}>
                      {cam.group}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block">
              <span className="font-bold">Camera Name</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Olympus OM-1n"
                className="rb-input w-full px-3 py-2 rounded-xl"
              />
            </label>

            {!digital && (
              <label className="space-y-1 block">
                <span className="font-bold">Film Format</span>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                  className="rb-input w-full px-3 py-2 rounded-xl"
                >
                  <option value="35 mm">35 mm</option>
                  <option value="35 mm half-frame">35 mm half-frame</option>
                  <option value="120">120 medium format</option>
                  <option value="110">110</option>
                  <option value="4x5">4x5 large format</option>
                  <option value="Other">Other</option>
                </select>
              </label>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="font-bold block">Mounted Lens</label>
            <input
              type="text"
              value={lens}
              onChange={(e) => setLens(e.target.value)}
              placeholder="e.g. 50mm f/1.8"
              className="rb-input w-full px-3 py-2 rounded-xl"
            />
            {matchingLenses.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-1">
                {matchingLenses.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setLens(l)}
                    className="px-2 py-0.5 rounded-md border text-[10px] hover:bg-black/5 cursor-pointer"
                    style={{
                      backgroundColor: 'var(--rb-surface)',
                      borderColor: 'var(--rb-border)',
                    }}
                  >
                    {l}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border font-bold cursor-pointer"
              style={{ borderColor: 'var(--rb-border)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-white font-bold cursor-pointer"
              style={{ backgroundColor: 'var(--rb-accent)' }}
            >
              Add to shelf
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface AddRollModalProps {
  catalog: CatalogBundle;
  onAdd: (roll: {
    stock: string;
    format: string;
    process: string;
    iso: number;
    ei: number;
    total: number;
    fieldNotes: string;
    expiryDate?: string;
  }) => void;
  onClose: () => void;
}

export const AddRollModal: React.FC<AddRollModalProps> = ({ catalog, onAdd, onClose }) => {
  const [query, setQuery] = useState('');
  const [stock, setStock] = useState('');
  const [format, setFormat] = useState('35 mm');
  const [process, setProcess] = useState('C-41');
  const [iso, setIso] = useState(400);
  const [ei, setEi] = useState(400);
  const [total, setTotal] = useState(36);
  const [fieldNotes, setFieldNotes] = useState('');
  const [expiryDate, setExpiryDate] = useState('');

  const matchingFilms = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? catalog.films.filter(
          (f) => f.name.toLowerCase().includes(q) || f.process.toLowerCase().includes(q),
        )
      : catalog.films;
    return list.slice(0, 18);
  }, [catalog.films, query]);

  return (
    <div
      data-ui-menu="true"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[88vh] rounded-2xl overflow-hidden flex flex-col shadow-2xl border"
        style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between rb-metallic-header"
          style={{ borderColor: 'var(--rb-border)', color: 'var(--rb-header-ink)' }}
        >
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4" />
            <h2 className="font-serif-rollbook text-lg">Add Film Roll</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!stock.trim()) return;
            onAdd({
              stock: stock.trim(),
              format,
              process,
              iso: Math.max(1, iso),
              ei: Math.max(1, ei),
              total: Math.max(1, Math.min(999, total)),
              fieldNotes: fieldNotes.trim(),
              expiryDate: expiryDate || undefined,
            });
            onClose();
          }}
          className="flex-1 overflow-y-auto p-5 space-y-4 text-xs"
        >
          <div className="space-y-2">
            <label className="font-bold block">Select from film catalog (65 stocks)</label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search Portra, HP5, Tri-X, Gold, Cinestill, Velvia..."
                className="rb-input w-full pl-8 pr-3 py-2 rounded-xl"
              />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto p-0.5">
              {matchingFilms.map((film) => (
                <button
                  key={film.name}
                  type="button"
                  onClick={() => {
                    setStock(film.name);
                    setIso(film.iso);
                    setEi(film.iso);
                    setProcess(film.process);
                  }}
                  className="rb-card rounded-xl p-2 flex items-center gap-2 text-left cursor-pointer"
                  style={{
                    borderColor: stock === film.name ? 'var(--rb-accent)' : 'var(--rb-border)',
                  }}
                >
                  <img
                    src={`/assets/film_art/${film.art}`}
                    alt={film.name}
                    className="w-8 h-8 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-bold truncate">{film.name}</div>
                    <div className="text-[10px]" style={{ color: 'var(--rb-ink-muted)' }}>
                      ISO {film.iso} · {film.process}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 block sm:col-span-2">
              <span className="font-bold">Film Stock Name</span>
              <input
                type="text"
                required
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                placeholder="e.g. Kodak Portra 400"
                className="rb-input w-full px-3 py-2 rounded-xl"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-bold">Format</span>
              <select
                value={format}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormat(val);
                  if (val === '120') setTotal(12);
                  else if (val === '35 mm half-frame') setTotal(72);
                  else if (val === '35 mm') setTotal(36);
                }}
                className="rb-input w-full px-3 py-2 rounded-xl"
              >
                <option value="35 mm">35 mm</option>
                <option value="35 mm half-frame">35 mm half-frame</option>
                <option value="120">120 medium format</option>
                <option value="110">110</option>
                <option value="4x5">4x5</option>
                <option value="Other">Other</option>
              </select>
            </label>

            <label className="space-y-1 block">
              <span className="font-bold">Process</span>
              <select
                value={process}
                onChange={(e) => setProcess(e.target.value)}
                className="rb-input w-full px-3 py-2 rounded-xl"
              >
                <option value="C-41">C-41</option>
                <option value="B&W">B&W</option>
                <option value="E-6">E-6</option>
                <option value="ECN-2">ECN-2</option>
              </select>
            </label>

            <div className="grid grid-cols-3 gap-2 sm:col-span-2">
              <label className="space-y-1 block">
                <span className="font-bold">Box ISO</span>
                <input
                  type="number"
                  min={1}
                  max={25600}
                  value={iso}
                  onChange={(e) => {
                    const v = parseInt(e.target.value || '400', 10);
                    setIso(v);
                    setEi(v);
                  }}
                  className="rb-input w-full px-2.5 py-2 rounded-xl"
                />
              </label>
              <label className="space-y-1 block">
                <span className="font-bold">Rated EI</span>
                <input
                  type="number"
                  min={1}
                  max={25600}
                  value={ei}
                  onChange={(e) => setEi(parseInt(e.target.value || '400', 10))}
                  className="rb-input w-full px-2.5 py-2 rounded-xl"
                />
              </label>
              <label className="space-y-1 block">
                <span className="font-bold">Exposures</span>
                <input
                  type="number"
                  min={1}
                  max={999}
                  value={total}
                  onChange={(e) => setTotal(parseInt(e.target.value || '36', 10))}
                  className="rb-input w-full px-2.5 py-2 rounded-xl"
                />
              </label>
            </div>

            <label className="space-y-1 block">
              <span className="font-bold">Expiry Date (optional)</span>
              <input
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="rb-input w-full px-3 py-2 rounded-xl"
              />
            </label>

            <label className="space-y-1 block">
              <span className="font-bold">Notes (optional)</span>
              <input
                type="text"
                value={fieldNotes}
                onChange={(e) => setFieldNotes(e.target.value)}
                placeholder="Fridge stored, batch #..."
                className="rb-input w-full px-3 py-2 rounded-xl"
              />
            </label>
          </div>

          {stock.trim() && (() => {
            const info = getFilmStorageGuidance(stock.trim(), process, iso);
            return (
              <div
                className="rounded-xl p-3 border flex items-start gap-2.5 text-xs"
                style={{
                  backgroundColor: 'var(--rb-surface)',
                  borderColor: 'var(--rb-border)',
                }}
              >
                {info.tier === 'cool_dry' ? (
                  <Thermometer
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: 'var(--rb-accent)' }}
                  />
                ) : (
                  <Snowflake
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: 'var(--rb-accent)' }}
                  />
                )}
                <div className="space-y-0.5">
                  <div className="font-bold" style={{ color: 'var(--rb-ink)' }}>
                    {info.manufacturer} storage recommendation
                  </div>
                  <div className="font-medium" style={{ color: 'var(--rb-ink)' }}>
                    {info.summary}
                  </div>
                  <div className="text-[11px] leading-snug" style={{ color: 'var(--rb-ink-muted)' }}>
                    {info.detail}
                  </div>
                </div>
              </div>
            );
          })()}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border font-bold cursor-pointer"
              style={{ borderColor: 'var(--rb-border)' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl text-white font-bold cursor-pointer"
              style={{ backgroundColor: 'var(--rb-accent)' }}
            >
              Add roll to shelf
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface LoadFilmModalProps {
  camera: Camera;
  rolls: Roll[];
  catalog: CatalogBundle;
  onLoad: (rollId: string, cameraId: string) => void;
  onOpenAddRoll: () => void;
  onClose: () => void;
}

export const LoadFilmModal: React.FC<LoadFilmModalProps> = ({
  camera,
  rolls,
  catalog,
  onLoad,
  onOpenAddRoll,
  onClose,
}) => {
  const availableRolls = rolls.filter((r) => isRollAvailable(r) && isCompatible(r, camera));

  return (
    <div
      data-ui-menu="true"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl overflow-hidden shadow-2xl border"
        style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-5 py-3.5 border-b flex items-center justify-between rb-metallic-header"
          style={{ borderColor: 'var(--rb-border)', color: 'var(--rb-header-ink)' }}
        >
          <h2 className="font-serif-rollbook text-lg">Load film into {camera.name}</h2>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-4 space-y-2.5 max-h-[65vh] overflow-y-auto">
          {availableRolls.length === 0 ? (
            <div className="text-center py-6 space-y-3">
              <p className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                No available {camera.format} rolls on your shelf right now.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenAddRoll();
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
                style={{ backgroundColor: 'var(--rb-accent)' }}
              >
                Add a {camera.format} roll
              </button>
            </div>
          ) : (
            availableRolls.map((roll) => {
              const art = findFilmArt(roll.stock, catalog.films);
              return (
                <button
                  key={roll.id}
                  type="button"
                  onClick={() => {
                    onLoad(roll.id, camera.id);
                    onClose();
                  }}
                  className="w-full rb-card rounded-xl p-3 flex items-center gap-3 text-left hover:shadow-md transition-shadow cursor-pointer"
                >
                  <div className="rb-well w-10 h-10 rounded-lg flex items-center justify-center p-1 shrink-0">
                    {art ? (
                      <img src={art} alt={roll.stock} className="w-full h-full object-contain" />
                    ) : (
                      <Film className="w-5 h-5 opacity-40" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold truncate">
                      #{String(roll.serial).padStart(3, '0')} · {roll.stock}
                    </div>
                    <div className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                      {roll.format} · {roll.process} · EI {roll.ei} · {roll.total - roll.count} frames left
                    </div>
                  </div>
                  <span
                    className="text-[11px] font-bold px-2.5 py-1 rounded-lg text-white shrink-0"
                    style={{ backgroundColor: 'var(--rb-accent)' }}
                  >
                    {roll.stage === Stage.PARTLY_REWOUND ? 'Reload' : 'Load'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
