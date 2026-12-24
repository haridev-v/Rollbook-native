import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera as CameraIcon, Lock, Sun, Video, VideoOff } from 'lucide-react';
import { CatalogBundle, MeterSeed } from '../types/rollbook';
import {
  APERTURE_STOPS,
  ISO_STOPS,
  SCENE_PRESETS,
  SHUTTER_STOPS,
  apertureFor,
  formatAperture,
  formatShutter,
  nearestStop,
  reciprocityAdjustedSeconds,
  secondsFor,
  targetEv,
} from '../lib/exposureMath';
import { findFilmProfile } from '../lib/catalog';
import { TactileTuning, triggerTactileFeedback } from '../lib/tactileEngine';

interface MeterWorkspaceProps {
  seed: MeterSeed | null;
  catalog: CatalogBundle;
  tactileTuning: TactileTuning;
  hapticsEnabled: boolean;
  mechanicalSoundEnabled: boolean;
}

export const MeterWorkspace: React.FC<MeterWorkspaceProps> = ({
  seed,
  catalog,
  tactileTuning,
  hapticsEnabled,
  mechanicalSoundEnabled,
}) => {
  const [ev100, setEv100] = useState<number>(13.0);
  const [ei, setEi] = useState<number>(seed?.ei || 400);
  const [compThirds, setCompThirds] = useState<number>(0);
  const [priority, setPriority] = useState<'aperture' | 'shutter'>('aperture');
  const [selectedAperture, setSelectedAperture] = useState<number>(5.6);
  const [selectedShutter, setSelectedShutter] = useState<number>(1 / 250);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [meteringHeld, setMeteringHeld] = useState<boolean>(false);
  const [detentTick, setDetentTick] = useState<number>(0);

  const fireDetent = () => {
    setDetentTick((n) => n + 1);
    triggerTactileFeedback(tactileTuning, 'detent', {
      hapticsEnabled,
      soundEnabled: mechanicalSoundEnabled,
    });
  };

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    if (seed?.ei) {
      setEi(seed.ei);
    }
  }, [seed?.token, seed?.ei]);

  useEffect(() => {
    if (!cameraActive) return;
    let rafId = 0;
    let active = true;

    const sampleLuminance = () => {
      if (!active) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (video && canvas && video.readyState >= 2 && !meteringHeld) {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let sum = 0;
          for (let i = 0; i < data.length; i += 4) {
            sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          }
          const avgLuma = Math.max(2, sum / (data.length / 4));
          // Approximate web camera luminance to EV100 range 5..15
          const estimatedEv = Math.max(4, Math.min(16, 4 + (Math.log2(avgLuma / 2) / 7) * 11));
          setEv100(Math.round(estimatedEv * 3) / 3);
        }
      }
      rafId = window.setTimeout(() => requestAnimationFrame(sampleLuminance), 220);
    };

    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
      .then((stream) => {
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setCameraError('');
        sampleLuminance();
      })
      .catch(() => {
        setCameraError('Camera unavailable in this browser context. Use Scene Presets or the EV slider below.');
        setCameraActive(false);
      });

    return () => {
      active = false;
      window.clearTimeout(rafId);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [cameraActive, meteringHeld]);

  const target = useMemo(() => targetEv(ev100, ei, compThirds), [ev100, ei, compThirds]);

  const computedShutter = useMemo(() => secondsFor(selectedAperture, target), [selectedAperture, target]);
  const computedAperture = useMemo(() => apertureFor(selectedShutter, target), [selectedShutter, target]);

  const displayAperture = priority === 'aperture' ? selectedAperture : computedAperture;
  const displayShutter = priority === 'shutter' ? selectedShutter : computedShutter;
  const nearestShutter = nearestStop(displayShutter, SHUTTER_STOPS);
  const nearestAp = nearestStop(displayAperture, APERTURE_STOPS);
  const adjustedLongShutter =
    displayShutter > 1 ? reciprocityAdjustedSeconds(displayShutter) : null;

  const profile = seed?.stock ? findFilmProfile(seed.stock, catalog.profiles) : undefined;

  const equivalentPairs = useMemo(
    () =>
      APERTURE_STOPS.map((ap) => ({
        aperture: ap,
        shutter: secondsFor(ap, target),
      })),
    [target],
  );

  return (
    <div className="space-y-5 pb-8">
      {/* Seeded Camera Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="rb-section-heading text-xl tracking-tight">Light Meter</h2>
          <p className="rb-meta text-[11px] mt-0.5">
            {seed
              ? `${seed.cameraName}${seed.lens ? ` · ${seed.lens}` : ''}${seed.stock ? ` · ${seed.stock}` : ''}`
              : 'Standalone EV100 reflected exposure calculator'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCameraActive((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer"
          style={{
            backgroundColor: cameraActive ? 'var(--rb-highlight)' : 'var(--rb-surface)',
            color: cameraActive ? '#FFFFFF' : 'var(--rb-ink)',
            borderColor: 'var(--rb-border)',
          }}
        >
          {cameraActive ? <VideoOff className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5" />}
          {cameraActive ? 'Stop camera meter' : 'Use live camera'}
        </button>
      </div>

      {cameraError && (
        <div
          className="rounded-xl px-4 py-2.5 text-xs border"
          style={{
            backgroundColor: 'var(--rb-surface)',
            borderColor: 'var(--rb-border)',
            color: 'var(--rb-highlight)',
          }}
        >
          {cameraError}
        </div>
      )}

      {/* Primary Exposure Readout */}
      <div
        className="rounded-2xl p-5 sm:p-6 text-white shadow-lg relative overflow-hidden border"
        style={{
          background:
            'linear-gradient(145deg, var(--rb-instrument-top) 0%, var(--rb-instrument-bottom) 100%)',
          borderColor: 'rgba(255, 255, 255, 0.08)',
        }}
      >
        {cameraActive && (
          <div className="mb-4 relative rounded-xl overflow-hidden border border-white/15 bg-black aspect-[16/7]">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover opacity-85" />
            <canvas ref={canvasRef} width={32} height={32} className="hidden" />
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-12 h-12 rounded-full border-2 border-amber-300/80" />
            </div>
            <button
              type="button"
              onClick={() => setMeteringHeld((h) => !h)}
              className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-black/70 text-white border border-white/20 cursor-pointer"
            >
              <Lock className="w-3 h-3" /> {meteringHeld ? 'Held (Tap to release)' : 'Hold reading'}
            </button>
          </div>
        )}

        <div className="grid grid-cols-3 gap-4 items-end">
          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/60">Aperture</div>
            <div key={`ap_${detentTick}`} className="rb-stat-num rb-detent-tick text-3xl sm:text-4xl mt-1">
              {formatAperture(priority === 'aperture' ? selectedAperture : nearestAp)}
            </div>
            <div className="text-[11px] font-normal text-white/60 mt-0.5 tabular-nums">
              {priority === 'aperture' ? 'Locked (Av)' : `Exact ${formatAperture(displayAperture)}`}
            </div>
          </div>

          <div>
            <div className="text-[11px] uppercase tracking-widest text-white/60">Shutter</div>
            <div key={`sh_${detentTick}`} className="rb-stat-num rb-detent-tick text-3xl sm:text-4xl mt-1">
              {formatShutter(priority === 'shutter' ? selectedShutter : nearestShutter)}
            </div>
            <div className="text-[11px] font-normal text-white/60 mt-0.5 tabular-nums">
              {priority === 'shutter' ? 'Locked (Tv)' : `Exact ${formatShutter(displayShutter)}`}
            </div>
          </div>

          <div className="text-right">
            <div className="text-[11px] uppercase tracking-widest text-white/60">Target EV</div>
            <div className="rb-stat-num text-2xl sm:text-3xl mt-1 text-amber-200">
              {target.toFixed(1)}
            </div>
            <div className="text-[11px] font-normal text-white/60 mt-0.5 tabular-nums">
              EV₁₀₀ {ev100.toFixed(1)} · EI {ei}
            </div>
          </div>
        </div>

        {adjustedLongShutter && (
          <div className="mt-4 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-amber-200">
            <span>Long exposure reciprocity estimate (p = 1.26)</span>
            <span className="font-bold tabular-nums">{formatShutter(adjustedLongShutter)}</span>
          </div>
        )}
      </div>

      {/* Controls Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rb-card rounded-2xl p-4 sm:p-5 space-y-4">
          {/* Priority Toggle */}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold" style={{ color: 'var(--rb-ink-muted)' }}>
              Priority Mode
            </span>
            <div className="rb-well inline-flex rounded-xl p-1">
              {(['aperture', 'shutter'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    if (priority !== m) fireDetent();
                    setPriority(m);
                  }}
                  className="rb-engraved-control px-3 py-1 rounded-lg text-xs font-bold cursor-pointer"
                  style={{
                    backgroundColor: priority === m ? 'var(--rb-accent)' : 'transparent',
                    color: priority === m ? '#FFFFFF' : 'var(--rb-ink-muted)',
                  }}
                >
                  {m === 'aperture' ? 'Aperture (Av)' : 'Shutter (Tv)'}
                </button>
              ))}
            </div>
          </div>

          {/* EV100 Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">Scene Brightness (EV₁₀₀)</span>
              <span className="font-bold tabular-nums" style={{ color: 'var(--rb-accent)' }}>
                EV {ev100.toFixed(1)}
              </span>
            </div>
            <input
              type="range"
              min={2}
              max={17}
              step={0.33}
              value={ev100}
              onChange={(e) => {
                const next = parseFloat(e.target.value);
                if (Math.abs(next - ev100) >= 0.15) fireDetent();
                setEv100(next);
              }}
              className="w-full accent-[var(--rb-accent)] cursor-pointer"
            />
          </div>

          {/* ISO / EI Selector */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">Exposure Index (EI / ISO)</span>
              <span className="font-bold tabular-nums">EI {ei}</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ISO_STOPS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => {
                    fireDetent();
                    setEi(val);
                  }}
                  className="rb-engraved-control px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border cursor-pointer"
                  style={{
                    backgroundColor: ei === val ? 'var(--rb-accent)' : 'var(--rb-paper)',
                    color: ei === val ? '#FFFFFF' : 'var(--rb-ink)',
                    borderColor: ei === val ? 'var(--rb-accent)' : 'var(--rb-border)',
                  }}
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          {/* Compensation in Thirds */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold">Exposure Compensation</span>
              <span className="font-bold tabular-nums" style={{ color: 'var(--rb-highlight)' }}>
                {compThirds === 0
                  ? '0 EV'
                  : `${compThirds > 0 ? '+' : ''}${(compThirds / 3).toFixed(1)} EV`}
              </span>
            </div>
            <input
              type="range"
              min={-9}
              max={9}
              step={1}
              value={compThirds}
              onChange={(e) => {
                const next = parseInt(e.target.value, 10);
                if (next !== compThirds) fireDetent();
                setCompThirds(next);
              }}
              className="w-full accent-[var(--rb-highlight)] cursor-pointer"
            />
          </div>

          {/* Primary Dial Selector */}
          {priority === 'aperture' ? (
            <div className="space-y-2">
              <span className="text-xs font-bold block">Select Aperture</span>
              <div className="flex flex-wrap gap-1.5">
                {APERTURE_STOPS.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      fireDetent();
                      setSelectedAperture(f);
                    }}
                    className="rb-engraved-control px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border cursor-pointer"
                    style={{
                      backgroundColor: selectedAperture === f ? 'var(--rb-highlight)' : 'var(--rb-paper)',
                      color: selectedAperture === f ? '#FFFFFF' : 'var(--rb-ink)',
                      borderColor: selectedAperture === f ? 'var(--rb-highlight)' : 'var(--rb-border)',
                    }}
                  >
                    {formatAperture(f)}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <span className="text-xs font-bold block">Select Shutter Speed</span>
              <div className="flex flex-wrap gap-1.5">
                {SHUTTER_STOPS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      fireDetent();
                      setSelectedShutter(s);
                    }}
                    className="rb-engraved-control px-2.5 py-1 rounded-lg text-xs font-bold tabular-nums border cursor-pointer"
                    style={{
                      backgroundColor: selectedShutter === s ? 'var(--rb-highlight)' : 'var(--rb-paper)',
                      color: selectedShutter === s ? '#FFFFFF' : 'var(--rb-ink)',
                      borderColor: selectedShutter === s ? 'var(--rb-highlight)' : 'var(--rb-border)',
                    }}
                  >
                    {formatShutter(s)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Scene Presets + Equivalent Exposure Table */}
        <div className="space-y-4">
          <div className="rb-card rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--rb-accent)' }}>
              <Sun className="w-3.5 h-3.5" /> Sunny 16 & Lighting Presets
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SCENE_PRESETS.map((scene) => (
                <button
                  key={scene.label}
                  type="button"
                  onClick={() => {
                    fireDetent();
                    setEv100(scene.ev100);
                  }}
                  className="rb-engraved-control text-left p-2.5 rounded-xl border hover:bg-black/[0.03] cursor-pointer"
                  style={{
                    borderColor:
                      Math.abs(ev100 - scene.ev100) < 0.4 ? 'var(--rb-accent)' : 'var(--rb-border)',
                    backgroundColor:
                      Math.abs(ev100 - scene.ev100) < 0.4
                        ? 'color-mix(in srgb, var(--rb-accent) 9%, var(--rb-surface))'
                        : 'var(--rb-paper)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">{scene.label}</span>
                    <span className="text-[11px] font-bold tabular-nums" style={{ color: 'var(--rb-accent)' }}>
                      EV {scene.ev100}
                    </span>
                  </div>
                  <div className="text-[11px] mt-0.5" style={{ color: 'var(--rb-ink-muted)' }}>
                    {scene.note}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {profile && (
            <div className="rb-card rounded-2xl p-4 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold" style={{ color: 'var(--rb-highlight)' }}>
                <CameraIcon className="w-3.5 h-3.5" /> Film note: {profile.stock}
              </div>
              <p className="text-xs leading-relaxed">{profile.latitude}</p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--rb-ink-muted)' }}>
                {profile.tip}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Equivalent Aperture / Shutter Strip */}
      <div className="rb-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--rb-ink-muted)' }}>
          Equivalent Exposure Stops
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-12 gap-2">
          {equivalentPairs.map((pair) => (
            <button
              key={pair.aperture}
              type="button"
              onClick={() => {
                fireDetent();
                setPriority('aperture');
                setSelectedAperture(pair.aperture);
              }}
              className="rb-engraved-control rounded-xl p-2 text-center border cursor-pointer"
              style={{
                backgroundColor:
                  priority === 'aperture' && selectedAperture === pair.aperture
                    ? 'var(--rb-accent)'
                    : 'var(--rb-paper)',
                color:
                  priority === 'aperture' && selectedAperture === pair.aperture
                    ? '#FFFFFF'
                    : 'var(--rb-ink)',
                borderColor: 'var(--rb-border)',
              }}
            >
              <div className="text-xs font-bold tabular-nums">{formatAperture(pair.aperture)}</div>
              <div className="text-[11px] opacity-80 tabular-nums mt-0.5">
                {formatShutter(nearestStop(pair.shutter, SHUTTER_STOPS))}
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
