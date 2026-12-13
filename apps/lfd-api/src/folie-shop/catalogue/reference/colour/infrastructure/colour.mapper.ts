import type { FolieShopColour as ColourRow } from "../../../../../platform/database/client/client.js";
import { CorruptedRecordError } from "../../../../../platform/database/json-columns.js";
import {
  localizedColumn,
  readLocalizedColumn,
} from "../../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../../shared/domain/localized-text.js";
import { Colour, type ColourSnapshot } from "../domain/entities/colour.js";
import type { ColourView } from "../domain/ports/colour.reader.js";

/** Ligne → agrégat ; la pastille revalide. */
export function toDomain(row: ColourRow): Colour {
  return Colour.rehydrate(toSnapshot(row));
}

/** Ligne → vue de l'écran. Une ligne supprimée n'a rien à faire ici : l'appelant la filtre. */
export function toView(row: ColourRow): ColourView {
  const { status } = row;
  if (status === "deleted") {
    throw new CorruptedRecordError("folie_shop.colour.status");
  }
  return { ...toSnapshot(row), status };
}

function toSnapshot(row: ColourRow): ColourSnapshot {
  return {
    id: row.id,
    name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.colour.name"),
    hex: row.hex,
    status: row.status,
  };
}

/**
 * Agrégat → colonnes. `name_key` est DÉRIVÉ par l'agrégat, jamais saisi :
 * c'est lui que la contrainte unique compare.
 */
export function colourColumns(colour: Colour) {
  const snapshot = colour.toPersistence();
  return {
    name: localizedColumn(FOLIE_SHOP_LANGUAGES, snapshot.name),
    nameKey: colour.nameKey,
    hex: snapshot.hex,
    status: snapshot.status,
  };
}
