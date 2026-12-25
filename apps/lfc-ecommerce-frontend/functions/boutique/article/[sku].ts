/**
 * **Pages Function `GET /boutique/article/<sku>`** — l'`index.html` de la SPA,
 * avec dans son `<head>` le titre, la description, l'adresse canonique et
 * l'Open Graph de l'article (Hugo, 2026-10-23 : une fiche se référence et se
 * partage, et un robot ne lit pas ce que l'app écrit après coup).
 *
 * Adaptateur mince autour de `piece-page.render.ts` : lire le catalogue
 * public, lire l'`index.html` statique par `env.ASSETS`, poser les en-têtes.
 *
 * - article public → 200, balises injectées ;
 * - absent (retiré, inconnu, réservé aux pros) → 404 + `noindex` ; la SPA
 *   affiche « Cet article n'est plus disponible » ;
 * - absent parce qu'une opération est montrée SEULE aux particuliers
 *   (`GET /order-opening`, `b2cOperationKey`) → 302 vers sa page, gardée peu de
 *   temps : un 404 `noindex` demanderait aux moteurs de retirer des articles
 *   qui reviennent après elle ;
 * - catalogue public entièrement VIDE, ou réglage illisible : rien ne dit que
 *   l'article est retiré → l'`index.html` intact en 200, et la SPA tranche ;
 * - API en panne ou lente (> {@link CATALOGUE_TIMEOUT_MS}) → l'`index.html`
 *   INTACT en 200 : la page ne casse jamais pour un en-tête manqué.
 *
 * **L'origine de l'API** : `apiBaseUrl` du fichier généré depuis la variable
 * de dépôt `LFD_API_URL`, comme `functions/confidentialite.ts` — une seule
 * source, pas une variable Pages de plus.
 *
 * **L'origine publique** (canonique, `og:url`) : `ZONE_CLIENT_FRONT` de
 * `@lfd/endpoints`, la même que le CORS de l'API et la passerelle. Pas celle
 * de la requête : la passerelle relaie vers Pages, et la Function voit
 * `lfc-ecommerce.pages.dev` (constaté en production le 2026-10-23) ; la
 * passerelle ne pose aucun `X-Forwarded-Host` (vérifié le 2026-10-23).
 * L'origine de la requête ne sert plus qu'à lire l'`index.html` par `ASSETS`.
 *
 * 🔴 **Anonyme, toujours** : ni jeton, ni cookie, ni `?audience=` relayés. Un
 * article réservé aux pros n'est pas servi par cette route, ses balises ne
 * peuvent pas fuiter.
 */
import { ZONE_CLIENT_FRONT } from '@lfd/endpoints';
import { AUTH_ENV } from '../../../src/app/auth/auth.env.generated';
import { operationPath } from '../../../src/app/client/shop/operation-path';
import {
  findPublicPiece,
  renderMissingPieceHead,
  renderPieceHead,
  type PublicPiece,
} from '../../../src/app/client/shop/piece-page/piece-page.render';

/** Au-delà, on sert la page sans en-tête plutôt que de faire attendre. */
export const CATALOGUE_TIMEOUT_MS = 1500;

/** Un article renommé se voit en cinq minutes ; un robot reçoit l'ancien pendant la revalidation. */
export const FOUND_CACHE_CONTROL = 'public, max-age=300, stale-while-revalidate=3600';

/** Un article absent peut revenir (republié) : court, sans revalidation tardive. */
export const MISSING_CACHE_CONTROL = 'public, max-age=60';

/** Le choix de l'équipe peut changer dans l'heure : la redirection se relit vite. */
export const REDIRECT_CACHE_CONTROL = 'public, max-age=60';

/** Une panne ne se garde pas en cache : la suivante doit pouvoir réussir. */
export const FAILURE_CACHE_CONTROL = 'no-store';

/** Ce que Pages fournit à la Function — décrit ici, sans `@cloudflare/workers-types`. */
export interface PieceFunctionContext {
  readonly request: Request;
  readonly env: { readonly ASSETS: { fetch(input: Request | string): Promise<Response> } };
}

type PieceReading =
  | { readonly kind: 'found'; readonly piece: PublicPiece }
  | { readonly kind: 'missing' }
  | { readonly kind: 'elsewhere'; readonly path: string }
  | { readonly kind: 'unknown' };

export async function onRequestGet(context: PieceFunctionContext): Promise<Response> {
  const origin = new URL(context.request.url).origin;
  const index = await context.env.ASSETS.fetch(new Request(`${origin}/`));
  if (!index.ok) {
    return index;
  }
  const html = await index.text();
  const sku = skuOf(new URL(context.request.url).pathname);
  const reading = sku === null ? { kind: 'missing' as const } : await readPiece(sku);
  switch (reading.kind) {
    case 'unknown':
      return page(html, 200, FAILURE_CACHE_CONTROL);
    case 'missing':
      return page(renderMissingPieceHead(html), 404, MISSING_CACHE_CONTROL);
    case 'elsewhere':
      return redirect(reading.path);
    case 'found':
      return page(
        renderPieceHead(html, reading.piece, ZONE_CLIENT_FRONT),
        200,
        FOUND_CACHE_CONTROL,
      );
  }
}

async function readPiece(sku: string): Promise<PieceReading> {
  const catalogue = await readPublic('/shop/catalogue');
  if (catalogue === null) {
    return { kind: 'unknown' };
  }
  const piece = findPublicPiece(catalogue.payload, sku);
  if (piece !== null) {
    return { kind: 'found', piece };
  }
  if (servesNothing(catalogue.payload)) {
    return { kind: 'unknown' };
  }
  const opening = await readPublic('/order-opening');
  if (opening === null) {
    return { kind: 'unknown' };
  }
  const key = isRecord(opening.payload) ? opening.payload['b2cOperationKey'] : undefined;
  return typeof key === 'string' && key !== ''
    ? { kind: 'elsewhere', path: operationPath(key) }
    : { kind: 'missing' };
}

/** Une lecture publique de l'API, ou `null` : refusée, trop lente, ou illisible. */
async function readPublic(path: string): Promise<{ readonly payload: unknown } | null> {
  try {
    const response = await fetch(`${AUTH_ENV.apiBaseUrl}${path}`, {
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(CATALOGUE_TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn(`[boutique/article] ${path} en ${response.status}, en-tête non posé`);
      return null;
    }
    return { payload: await response.json() };
  } catch (error) {
    // Délai dépassé, API injoignable, réponse qui n'est pas du JSON : page intacte.
    console.warn(`[boutique/article] ${path} illisible, en-tête non posé : ${String(error)}`);
    return null;
  }
}

/** Un catalogue sans aucun article : l'opération choisie est masquée ou finie, ou rien n'est publié. */
function servesNothing(payload: unknown): boolean {
  const items = isRecord(payload) ? payload['items'] : undefined;
  return Array.isArray(items) && items.length === 0;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

/**
 * Le SKU, décodé UNE fois depuis le chemin brut — pas depuis `params`, dont
 * l'état d'encodage n'est pas documenté par Pages ; `null` si mal encodé.
 */
function skuOf(pathname: string): string | null {
  const raw = pathname.replace(/\/+$/, '').split('/').pop();
  if (raw === undefined || raw === '') {
    return null;
  }
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** Relative : derrière la passerelle, la Function ne voit pas l'hôte du visiteur. */
function redirect(path: string): Response {
  return new Response(null, {
    status: 302,
    headers: { location: path, 'cache-control': REDIRECT_CACHE_CONTROL },
  });
}

function page(html: string, status: 200 | 404, cacheControl: string): Response {
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': cacheControl,
      'x-content-type-options': 'nosniff',
    },
  });
}
