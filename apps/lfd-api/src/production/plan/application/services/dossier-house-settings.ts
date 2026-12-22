import type { ProductionDisplaySettings } from "../../../shared/print/index.js";
import type { DossierCopyCounts } from "../../domain/entities/dossier-copy-settings.js";
import {
  type DossierPart,
  type DossierSelection,
  housePartsOf,
  isWholeDossier,
} from "../../domain/services/day-dossier-selection.js";

/** Les réglages de la maison qui font le dossier, lus une fois par tirage. */
export interface HouseSettings {
  readonly copies: DossierCopyCounts;
  readonly display: ProductionDisplaySettings;
}

/**
 * Ce tirage est-il le dossier de la maison — ses exemplaires, ses parties et
 * son format des retraits particuliers —, donc le papier qu'on range ?
 */
export function wholeFor(selection: DossierSelection, house: HouseSettings): boolean {
  return isWholeDossier(
    selection,
    house.copies,
    housePartsFor(house),
    house.display.dossierPublicPickupLayout,
  );
}

/** Les parties réglées pour la maison. */
export function housePartsFor(house: HouseSettings): ReadonlySet<DossierPart> {
  return housePartsOf(house.display.dossierCalendar, house.display.dossierHiddenParts);
}
