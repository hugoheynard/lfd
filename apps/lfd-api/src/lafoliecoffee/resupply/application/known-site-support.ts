import { ResupplySiteUnknownError } from "../domain/resupply-site-errors.js";
import type { ResupplySiteLabels } from "../domain/resupply-site-labels.js";

/**
 * Une réponse vide n'est rendue que pour un point qui existe. Par les noms
 * (`ResupplySiteLabels`) et non par `ResupplySites` : un point archivé garde
 * ses réassorts passés, et se lit encore.
 *
 * @throws {ResupplySiteUnknownError} aucun point à cet identifiant.
 */
export async function requireKnownSite(labels: ResupplySiteLabels, siteId: string): Promise<void> {
  if (!(await labels.labelsOf([siteId])).has(siteId)) {
    throw new ResupplySiteUnknownError(siteId);
  }
}
