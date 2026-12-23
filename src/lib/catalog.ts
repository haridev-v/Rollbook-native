import {
  CameraCatalogItem,
  CatalogBundle,
  FilmCatalogItem,
  FilmProfile,
  GuideArticle,
  PhotoWalkPrompt,
} from '../types/rollbook';

const EMPTY_CATALOG: CatalogBundle = {
  cameras: [],
  films: [],
  profiles: [],
  lenses: [],
  guide: [],
  walks: [],
};

let cachedPromise: Promise<CatalogBundle> | null = null;

export function loadCatalogBundle(): Promise<CatalogBundle> {
  if (cachedPromise) return cachedPromise;
  cachedPromise = Promise.all([
    fetch('/assets/camera_catalog.json').then((r) => (r.ok ? r.json() : [])),
    fetch('/assets/film_catalog.json').then((r) => (r.ok ? r.json() : [])),
    fetch('/assets/film_profiles.json').then((r) => (r.ok ? r.json() : [])),
    fetch('/assets/lens_catalog.json').then((r) => (r.ok ? r.json() : [])),
    fetch('/assets/field_guide.json').then((r) => (r.ok ? r.json() : [])),
    fetch('/assets/photo_walks.json').then((r) => (r.ok ? r.json() : [])),
  ])
    .then(([cameras, films, profiles, lenses, guide, walks]) => ({
      cameras: cameras as CameraCatalogItem[],
      films: films as FilmCatalogItem[],
      profiles: profiles as FilmProfile[],
      lenses: lenses as string[],
      guide: guide as GuideArticle[],
      walks: walks as PhotoWalkPrompt[],
    }))
    .catch(() => EMPTY_CATALOG);
  return cachedPromise;
}

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function findCameraArt(
  cameraName: string,
  catalog: CameraCatalogItem[],
): string | null {
  const target = norm(cameraName);
  if (!target) return null;
  const exact = catalog.find((c) => norm(c.name) === target);
  if (exact?.art) return `/assets/camera_art/${exact.art}`;
  const partial = catalog.find(
    (c) => norm(c.name).includes(target) || target.includes(norm(c.name)),
  );
  return partial?.art ? `/assets/camera_art/${partial.art}` : null;
}

export function findFilmArt(stock: string, catalog: FilmCatalogItem[]): string | null {
  const target = norm(stock);
  if (!target) return null;
  const exact = catalog.find((f) => norm(f.name) === target);
  if (exact?.art) return `/assets/film_art/${exact.art}`;
  const partial = catalog.find(
    (f) => norm(f.name).includes(target) || target.includes(norm(f.name)),
  );
  return partial?.art ? `/assets/film_art/${partial.art}` : null;
}

export function findFilmProfile(
  stock: string,
  profiles: FilmProfile[],
): FilmProfile | undefined {
  const target = norm(stock);
  if (!target) return undefined;
  return (
    profiles.find((p) => norm(p.stock) === target) ??
    profiles.find((p) => norm(p.stock).includes(target) || target.includes(norm(p.stock)))
  );
}
