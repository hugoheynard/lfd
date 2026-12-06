import type { ProductionDayResupply } from '@lfd/backoffice-contracts';

import { resupplyTitle } from '../../../shared/resupply-labels';

/**
 * **La pile des bons de réassort** (R3d-bis) — un bon par réassort, jamais
 * fusionnés : le même rangement que le PDF du serveur
 * (`production/plan/domain/services/day-dossier.ts`), par point puis par
 * identifiant. Un point sans nom se dit par son identifiant.
 */
export function resupplySheetsOf(
  resupplies: readonly ProductionDayResupply[],
): readonly ProductionDayResupply[] {
  return [...resupplies].sort(
    (left, right) =>
      resupplySiteLabel(left).localeCompare(resupplySiteLabel(right), 'fr') ||
      compareCodes(left.resupplyId, right.resupplyId),
  );
}

/** Le nom du point, ou son identifiant — rien d'autre n'est sûr. */
export function resupplySiteLabel(resupply: ProductionDayResupply): string {
  return resupply.siteLabel ?? resupply.siteId;
}

/**
 * Le titre du bon (R1g) : « Vitrine du matin — Village », ou « Réassort
 * Village » sans nom — comme le PDF du serveur.
 */
export function resupplySheetTitle(resupply: ProductionDayResupply): string {
  const site = resupplySiteLabel(resupply);
  return resupplyTitle(resupply.name, site, `Réassort ${site}`);
}

/** Ordre des codes, indépendant de la langue de l'hôte — comme le serveur. */
function compareCodes(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}
