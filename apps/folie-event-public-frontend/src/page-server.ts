import type { EventReading, PublishedEventPages, RenderContext } from './app/event.views';
import { type EdgeStore, keptReading, readingKey, RESCUE_SECONDS } from './kept-reading';

/** Ce dont servir une page a besoin, sans connaître ni Angular ni Cloudflare. */
export interface PageDependencies {
  readonly store: EdgeStore;
  readonly version: string;
  readonly now: number;
  readonly api: PublishedEventPages;
  /** Rend `path` ; `reading` pour l'accueil et une page d'événement, sinon `null`. */
  readonly render: (path: string, reading: RenderContext['reading']) => Promise<Response>;
  /** Laisse finir un travail après la réponse. */
  readonly later: (work: Promise<void>) => void;
}

const HOME = '/';
const UPCOMING = 'upcoming';
const EVENTS = '/evenements/';
/** La forme d'une adresse au programme : toute autre écriture n'est l'adresse de rien. */
const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u;
const SLUG_MAX_LENGTH = 80;
const ADDRESSES = 'addresses';

/** Les pages sans événement. Leur HTML ne sait rien du visiteur : le navigateur y lit ses billets. */
const PERSONAL_PAGES: ReadonlySet<string> = new Set([
  '/achat',
  '/billets',
  '/billets/recevoir',
  '/billets/invitation',
  '/billets/retrouver',
  '/invitation',
  '/convive',
  '/cgu',
  '/confidentialite',
  '/mentions-legales',
]);

/** Une version d'un texte légal : la même page pour toutes, le navigateur lit la sienne. */
const LEGAL_VERSION = /^\/textes\/[0-9A-Z]{26}$/u;
const ANY_LEGAL_VERSION = '/textes/version';

/** Le nom que porte une page « introuvable » dans sa clé et au rendu : une seule pour toutes. */
const MISSING = 'introuvable';

const FOUND = 302;
const NOT_FOUND = 404;
const METHOD_NOT_ALLOWED = 405;
const SERVER_ERROR = 500;
const UNAVAILABLE = 503;

/**
 * Sert une page, **la même pour tous** : rien de la requête reçue n'est lu hors
 * de son chemin. Ni l'hôte, ni un paramètre, ni un cookie n'y change quoi que ce
 * soit, et n'y coûte un rendu.
 */
export async function servePage(request: Request, on: PageDependencies): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response(null, { status: METHOD_NOT_ALLOWED, headers: { allow: 'GET, HEAD' } });
  }
  const path = canonicalPath(new URL(request.url).pathname);
  if (path === HOME) {
    return homePage(on);
  }
  if (PERSONAL_PAGES.has(path)) {
    return personalPage(path, on);
  }
  if (LEGAL_VERSION.test(path)) {
    return personalPage(ANY_LEGAL_VERSION, on);
  }
  const slug = path.startsWith(EVENTS) ? path.slice(EVENTS.length) : null;
  if (slug === null || slug.includes('/')) {
    return missingPage(`/${MISSING}`, null, on);
  }
  return SLUG.test(slug) && slug.length <= SLUG_MAX_LENGTH ? eventPage(slug, on) : noEvent(on);
}

export function canonicalPath(pathname: string): string {
  return pathname.replace(/\/+$/u, '') || '/';
}

/** L'accueil, rendu de nouveau quand sa liste a été relue. En panne sans rien de gardé, 503. */
async function homePage(on: PageDependencies): Promise<Response> {
  const upcoming = await keptReading(on.store, UPCOMING, on.now, () => on.api.upcoming());
  if (upcoming === null) {
    return withStatus(await on.render(HOME, { kind: 'unreadable' }), UNAVAILABLE);
  }
  const reading = { kind: 'programme', events: upcoming.value } as const;
  return keptPage(`accueil/${upcoming.readAt}`, on, () => on.render(HOME, reading));
}

/**
 * La liste d'abord : une adresse qui n'y est pas ne lit rien de plus, et une
 * soirée retirée disparaît même si l'API tombe ensuite. Sans aucune liste, on
 * ne demande pas la page : ce serait rouvrir l'API à toutes les adresses
 * inventées, au moment où elle est en panne.
 */
async function eventPage(slug: string, on: PageDependencies): Promise<Response> {
  const addresses = await keptReading(on.store, ADDRESSES, on.now, () => on.api.addresses());
  if (addresses !== null && !addresses.value.includes(slug)) {
    return noEvent(on);
  }
  if (addresses === null) {
    return unavailable(slug, on);
  }
  const page = await keptReading(on.store, `event/${slug}`, on.now, () => on.api.find(slug));
  if (page === null) {
    return unavailable(slug, on);
  }
  const event = page.value;
  if (event === null) {
    return noEvent(on);
  }
  if (event.slug !== slug) {
    return movedTo(event.slug, addresses.value, on);
  }
  // Datée de sa lecture : la page change quand ses données changent.
  const key = `${slug}/${page.readAt}`;
  return keptPage(key, on, () => on.render(`${EVENTS}${slug}`, { kind: 'found', event }));
}

/**
 * Vers l'adresse courante, sans que le navigateur le retienne : un événement
 * peut reprendre une adresse qu'il a déjà portée. Une adresse toute neuve n'est
 * pas encore dans la liste gardée : elle se relira.
 */
async function movedTo(
  slug: string,
  addresses: readonly string[],
  on: PageDependencies,
): Promise<Response> {
  if (!addresses.includes(slug)) {
    await on.store.delete(readingKey(ADDRESSES));
  }
  return new Response(null, {
    status: FOUND,
    headers: { location: `${EVENTS}${slug}`, 'cache-control': 'no-store' },
  });
}

/** Gardée au bord, où elle est la même pour tous ; nulle part ailleurs, et hors des moteurs. */
async function personalPage(path: string, on: PageDependencies): Promise<Response> {
  const page = await keptPage(path.slice(1), on, () => on.render(path, null));
  page.headers.set('cache-control', 'no-store');
  page.headers.set('x-robots-tag', 'noindex');
  return page;
}

const noEvent = (on: PageDependencies): Promise<Response> =>
  missingPage(`${EVENTS}${MISSING}`, { kind: 'missing' }, on);

/** Une page « introuvable » par sorte d'adresse, rendue une fois pour toutes les adresses. */
async function missingPage(
  path: string,
  reading: EventReading | null,
  on: PageDependencies,
): Promise<Response> {
  const page = await keptPage(`${MISSING}${path}`, on, async () => {
    const rendered = await on.render(path, reading);
    // Gardée comme une page ordinaire ; le 404 se pose en la servant.
    return rendered.status >= SERVER_ERROR
      ? rendered
      : new Response(rendered.body, { headers: rendered.headers });
  });
  return page.ok ? withStatus(page, NOT_FOUND) : page;
}

async function unavailable(slug: string, on: PageDependencies): Promise<Response> {
  const page = await on.render(`${EVENTS}${slug}`, { kind: 'unreadable' });
  return withStatus(page, UNAVAILABLE);
}

/** La page rendue, gardée sous la version du site : elle ne demande que ses propres fichiers. */
async function keptPage(
  name: string,
  on: PageDependencies,
  render: () => Promise<Response>,
): Promise<Response> {
  const key = `https://page.invalid/${encodeURIComponent(on.version)}/${name}`;
  const kept = await on.store.match(key);
  if (kept !== undefined) {
    return withStatus(kept, kept.status, 'cache');
  }
  const page = await render();
  if (page.ok) {
    const copy = page.clone();
    const keeping = new Response(copy.body, copy);
    keeping.headers.set('cache-control', `public, max-age=${RESCUE_SECONDS}`);
    on.later(on.store.put(key, keeping));
  }
  return withStatus(page, page.status, 'render');
}

/** Le partage se fait au bord, sous nos clés : le navigateur, lui, redemande. */
function withStatus(page: Response, status: number, from?: 'render' | 'cache'): Response {
  const response = new Response(page.body, { status, headers: page.headers });
  response.headers.set('cache-control', status === 200 ? 'no-cache' : 'no-store');
  if (from !== undefined) {
    response.headers.set('x-page-from', from);
  }
  return response;
}
