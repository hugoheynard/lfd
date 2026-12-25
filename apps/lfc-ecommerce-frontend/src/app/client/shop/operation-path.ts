/**
 * **L'adresse de la page d'une opération** — à part d'`operations.ts` parce que
 * les gardes de route et la Pages Function `functions/boutique/article/[sku].ts`
 * la lisent : ni Angular, ni les textes de la boutique ici.
 */

/** Les galettes des rois se reconnaissent à leur clé (`galette-2027`). */
export const GALETTE_PREFIX = 'galette';

/** L'adresse publique de la galette, la même chaque année (Hugo, 2026-12-25). */
export const GALETTE_SEGMENT = 'galette-des-rois';

const OPERATION_SEGMENT = 'operation';

/**
 * La page d'une opération : ses articles et son décompte (`operation-page/`).
 * La galette a son adresse à elle, celle des affiches.
 */
export function operationPath(key: string): string {
  if (key.startsWith(GALETTE_PREFIX)) {
    return `/${GALETTE_SEGMENT}`;
  }
  return `/${OPERATION_SEGMENT}/${encodeURIComponent(key)}`;
}

/** L'adresse (requête et fragment ignorés) est-elle celle d'une page d'opération ? */
export function isOperationUrl(url: string): boolean {
  const path = url.split(/[?#]/u)[0] ?? url;
  return path === `/${GALETTE_SEGMENT}` || path.startsWith(`/${OPERATION_SEGMENT}/`);
}
