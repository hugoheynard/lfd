import type { AllergenCategoryView } from "../../../allergens/channels/choices/allergen-catalogue.reader.js";
import { AllergyMenu } from "../domain/value-objects/allergy-menu.js";

/** La liste à cocher : les familles et les allergènes en service, dans l'ordre du référentiel. */
export function proposedMenu(catalogue: readonly AllergenCategoryView[]): AllergyMenu {
  return new AllergyMenu(
    catalogue
      .filter(({ archivedAt }) => archivedAt === null)
      .map(({ key, name, entries }) => ({
        key,
        label: name.fr,
        entries: entries
          .filter(({ archivedAt }) => archivedAt === null)
          .map((entry) => ({ code: entry.code, label: entry.name.fr })),
      })),
  );
}
