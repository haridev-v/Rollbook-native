import React, { useMemo, useState } from 'react';
import { AlertCircle, BookOpen, Film, Search, X } from 'lucide-react';
import { CatalogBundle, GuideArticle } from '../types/rollbook';
import { findFilmArt } from '../lib/catalog';

interface FieldGuideModalProps {
  catalog: CatalogBundle;
  initialArticle: GuideArticle | null;
  onClose: () => void;
}

export const FieldGuideModal: React.FC<FieldGuideModalProps> = ({
  catalog,
  initialArticle,
  onClose,
}) => {
  const [tab, setTab] = useState<'guide' | 'stocks'>('guide');
  const [query, setQuery] = useState('');
  const [activeArticle, setActiveArticle] = useState<GuideArticle | null>(
    initialArticle ?? catalog.guide[0] ?? null,
  );

  const filteredGuide = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.guide;
    return catalog.guide.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.keywords.toLowerCase().includes(q) ||
        a.lines.some((l) => l.toLowerCase().includes(q)),
    );
  }, [catalog.guide, query]);

  const filteredProfiles = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return catalog.profiles;
    return catalog.profiles.filter(
      (p) =>
        p.stock.toLowerCase().includes(q) ||
        p.process.toLowerCase().includes(q) ||
        p.look.toLowerCase().includes(q),
    );
  }, [catalog.profiles, query]);

  return (
    <div
      data-ui-menu="true"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl max-h-[88vh] rounded-2xl overflow-hidden flex flex-col shadow-2xl border"
        style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="px-5 py-3.5 border-b flex flex-wrap items-center justify-between gap-3 rb-metallic-header"
          style={{ borderColor: 'var(--rb-border)', color: 'var(--rb-header-ink)' }}
        >
          <div className="flex items-center gap-3">
            <BookOpen className="w-5 h-5" />
            <h2 className="font-serif-rollbook text-xl">Rollbook Field Guide & Stock Reference</h2>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl p-0.5 bg-black/10">
              <button
                type="button"
                onClick={() => setTab('guide')}
                className="px-3 py-1 rounded-lg text-xs font-bold cursor-pointer"
                style={{
                  backgroundColor: tab === 'guide' ? 'var(--rb-surface)' : 'transparent',
                  color: tab === 'guide' ? 'var(--rb-ink)' : 'var(--rb-header-ink)',
                }}
              >
                Field Guide ({catalog.guide.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('stocks')}
                className="px-3 py-1 rounded-lg text-xs font-bold cursor-pointer"
                style={{
                  backgroundColor: tab === 'stocks' ? 'var(--rb-surface)' : 'transparent',
                  color: tab === 'stocks' ? 'var(--rb-ink)' : 'var(--rb-header-ink)',
                }}
              >
                Film Profiles ({catalog.profiles.length})
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-black/10 cursor-pointer"
              aria-label="Close field guide"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div
          className="px-5 py-3 border-b"
          style={{
            backgroundColor: 'var(--rb-surface-recessed)',
            borderColor: 'var(--rb-border)',
          }}
        >
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 opacity-50" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                tab === 'guide'
                  ? 'Search exposure, Sunny 16, zone system, lenses, metering...'
                  : 'Search film stock, B&W, C-41, latitude, look...'
              }
              className="rb-input w-full pl-9 pr-3 py-2 rounded-xl text-sm"
            />
          </div>
        </div>

        {/* Content */}
        {tab === 'guide' ? (
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
            {/* Article List */}
            <div
              className="md:col-span-4 border-r overflow-y-auto p-3 space-y-1.5"
              style={{ borderColor: 'var(--rb-border)' }}
            >
              {filteredGuide.map((article) => (
                <button
                  key={article.id}
                  type="button"
                  onClick={() => setActiveArticle(article)}
                  className="w-full text-left px-3 py-2.5 rounded-xl text-xs transition-colors cursor-pointer"
                  style={{
                    backgroundColor:
                      activeArticle?.id === article.id ? 'var(--rb-accent)' : 'transparent',
                    color: activeArticle?.id === article.id ? '#FFFFFF' : 'var(--rb-ink)',
                  }}
                >
                  <div className="font-bold leading-snug">{article.title}</div>
                </button>
              ))}
            </div>

            {/* Article Reader */}
            <div
              className="md:col-span-8 overflow-y-auto p-5 sm:p-7 space-y-4"
              style={{ backgroundColor: 'var(--rb-surface)' }}
            >
              {activeArticle ? (
                <>
                  <h3 className="font-serif-rollbook text-2xl sm:text-3xl leading-tight">
                    {activeArticle.title}
                  </h3>
                  <div className="space-y-3.5 text-sm leading-relaxed">
                    {activeArticle.lines.map((line, idx) => {
                      if (line.startsWith('@img:')) {
                        const rest = line.slice(5);
                        const [srcPath, caption] = rest.split('|');
                        return (
                          <figure
                            key={idx}
                            className="my-4 rounded-xl overflow-hidden border p-3 space-y-2"
                            style={{
                              backgroundColor: 'var(--rb-paper)',
                              borderColor: 'var(--rb-border)',
                            }}
                          >
                            <img
                              src={`/assets/${srcPath}`}
                              alt={caption || activeArticle.title}
                              className="w-full max-h-80 object-contain mx-auto"
                            />
                            {caption && (
                              <figcaption
                                className="text-xs text-center"
                                style={{ color: 'var(--rb-ink-muted)' }}
                              >
                                {caption}
                              </figcaption>
                            )}
                          </figure>
                        );
                      }
                      if (line.startsWith('##')) {
                        return (
                          <h4
                            key={idx}
                            className="font-serif-rollbook text-lg pt-2"
                            style={{ color: 'var(--rb-accent)' }}
                          >
                            {line.slice(2).trim()}
                          </h4>
                        );
                      }
                      if (line.startsWith('>')) {
                        return (
                          <blockquote
                            key={idx}
                            className="rounded-xl px-4 py-3 border italic text-base font-serif-rollbook"
                            style={{
                              backgroundColor: 'var(--rb-accent-soft)',
                              borderColor: 'var(--rb-border)',
                              color: 'var(--rb-ink)',
                            }}
                          >
                            {line.slice(1).trim()}
                          </blockquote>
                        );
                      }
                      if (line.startsWith('!')) {
                        return (
                          <div
                            key={idx}
                            className="rounded-xl p-3.5 border flex items-start gap-2.5 text-xs leading-relaxed"
                            style={{
                              backgroundColor: 'var(--rb-paper)',
                              borderColor: 'var(--rb-highlight)',
                            }}
                          >
                            <AlertCircle
                              className="w-4 h-4 shrink-0 mt-0.5"
                              style={{ color: 'var(--rb-highlight)' }}
                            />
                            <span>{line.slice(1).trim()}</span>
                          </div>
                        );
                      }
                      return <p key={idx}>{line}</p>;
                    })}
                  </div>
                </>
              ) : (
                <p className="text-sm" style={{ color: 'var(--rb-ink-muted)' }}>
                  Select an article to read.
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredProfiles.map((profile) => {
              const art = findFilmArt(profile.stock, catalog.films);
              return (
                <div key={profile.stock} className="rb-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <div
                      className="w-11 h-11 rounded-xl border flex items-center justify-center p-1 shrink-0"
                      style={{ backgroundColor: 'var(--rb-paper)', borderColor: 'var(--rb-border)' }}
                    >
                      {art ? (
                        <img src={art} alt={profile.stock} className="w-full h-full object-contain" />
                      ) : (
                        <Film className="w-5 h-5 opacity-40" />
                      )}
                    </div>
                    <div>
                      <h4 className="font-serif-rollbook text-base font-medium">{profile.stock}</h4>
                      <div className="text-xs" style={{ color: 'var(--rb-ink-muted)' }}>
                        ISO {profile.iso} · {profile.process}
                      </div>
                    </div>
                  </div>
                  <div className="text-xs space-y-1.5 leading-relaxed">
                    <p>
                      <strong>Look:</strong> {profile.look}
                    </p>
                    <p>
                      <strong>Latitude:</strong> {profile.latitude}
                    </p>
                    <p style={{ color: 'var(--rb-ink-muted)' }}>
                      <strong>Quirk:</strong> {profile.quirk}
                    </p>
                    <p style={{ color: 'var(--rb-accent)' }}>
                      <strong>Field tip:</strong> {profile.tip}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
