/**
 * **Garder une page rendue** (`documentation/folie-event/plan-front.md`, § 4.1).
 *
 * La clé est fabriquée : la version du site et le chemin canonique. Ni les
 * paramètres (`utm_…`), ni l'hôte reçu n'y entrent. La version évite qu'une page
 * gardée demande les fichiers d'un déploiement remplacé.
 *
 * Une page est **fraîche** soixante secondes ; elle est gardée une heure, pour
 * servir de secours si l'API tombe.
 */
export const FRESH_MS = 60_000;
export const RESCUE_SECONDS = 3_600;

/** Quand la page gardée a été rendue. Interne au cache, retiré de la réponse. */
const RENDERED_AT = "x-rendered-at";

/** Un chemin d'événement : minuscules, chiffres, tirets. Le reste ne se garde pas. */
const EVENT_PATH = /^\/evenements\/[a-z0-9-]{1,120}$/u;

export function canonicalPath(pathname: string): string {
  return pathname.length > 1 ? pathname.replace(/\/+$/u, "") || "/" : pathname;
}

export function isKept(path: string): boolean {
  return EVENT_PATH.test(path);
}

export function cacheKey(version: string, path: string): string {
  return `https://page-cache.invalid/${encodeURIComponent(version)}${path}`;
}

/** Le cache de Cloudflare, réduit à ce qui sert ici. */
export type PageStore = Pick<Cache, "match" | "put">;

export interface KeptPage {
  readonly response: Response;
  readonly fresh: boolean;
}

export async function readKept(
  cache: PageStore,
  key: string,
  now: number,
): Promise<KeptPage | null> {
  const response = await cache.match(key);
  if (response === undefined) {
    return null;
  }
  const renderedAt = Number(response.headers.get(RENDERED_AT));
  return { response, fresh: now - renderedAt < FRESH_MS };
}

export function keep(cache: PageStore, key: string, page: Response, now: number): Promise<void> {
  const kept = new Response(page.body, page);
  kept.headers.set(RENDERED_AT, String(now));
  kept.headers.set("cache-control", `public, max-age=${RESCUE_SECONDS}`);
  return cache.put(key, kept);
}

/** `no-cache` pour le navigateur : le partage se fait au bord, sous notre clé. */
export function served(page: Response, from: "render" | "cache" | "rescue"): Response {
  const response = new Response(page.body, page);
  response.headers.delete(RENDERED_AT);
  response.headers.set("cache-control", from === "render" && !page.ok ? "no-store" : "no-cache");
  response.headers.set("x-page-from", from);
  return response;
}
