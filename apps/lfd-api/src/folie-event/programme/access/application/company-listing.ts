import type { FolieEventCompanyView } from "@lfd/backoffice-contracts";
import type { EntitiesInService } from "../../../../legal-entities/channels/readings/entities-in-service.js";
import type { EntityNames } from "../../../../legal-entities/channels/readings/entity-names.js";

/**
 * Les sociétés désignées, par nom, archivées comprises et dites telles. Un
 * identifiant qui ne désigne plus rien est absent.
 */
export async function companiesNamed(
  ids: readonly string[],
  readings: { readonly names: EntityNames; readonly inService: EntitiesInService },
): Promise<readonly FolieEventCompanyView[]> {
  if (ids.length === 0) {
    return [];
  }
  const [names, inService] = await Promise.all([
    readings.names.namesOf(ids),
    readings.inService.list(),
  ]);
  const active = new Set(inService.map((entity) => entity.id));
  return [...names]
    .map(([id, name]) => ({ id, name, archived: !active.has(id) }))
    .sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
