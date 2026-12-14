import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import type { FacetCount, ListingFacets } from "../../channels/listing.reader.js";
import { FIBRE_CODES, FIBRES } from "../../product/domain/value-objects/composition.js";
import { FIT_CODES, FITS } from "../../product/domain/value-objects/fit.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import type { FacetRow } from "./listing-sql.js";

/**
 * Les lignes de la requête des comptes → les comptes de chaque filtre, chacun
 * dans l'ordre de l'écran : les tailles dans l'ordre des grilles, les fibres
 * et les coupes dans l'ordre de leur liste, couleurs et formats par libellé.
 */
export function facetsOf(rows: readonly FacetRow[]): ListingFacets {
  const of = (facet: FacetRow["facet"]) => rows.filter((row) => row.facet === facet);
  const price = of("price")[0];
  return {
    sizes: of("size")
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0) || compare(valueOf(a), valueOf(b)))
      .map((row) => counted(row, valueOf(row))),
    colours: of("colour")
      .map((row) =>
        counted(row, {
          id: valueOf(row),
          name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.colour.name"),
          hex: row.hex ?? corrupted("folie_shop.colour.hex"),
        }),
      )
      .sort((a, b) => compare(a.value.name.fr, b.value.name.fr)),
    fibres: ordered(of("fibre"), FIBRE_CODES).map(([code, row]) =>
      counted(row, { code, label: FIBRES[code] }),
    ),
    formats: of("format")
      .map((row) => counted(row, valueOf(row)))
      .sort((a, b) => compare(a.value, b.value)),
    fits: ordered(of("fit"), FIT_CODES).map(([code, row]) =>
      counted(row, { code, label: FITS[code] }),
    ),
    price:
      price === undefined || price.low === null || price.high === null
        ? null
        : { minCents: price.low, maxCents: price.high },
  };
}

function counted<V>(row: FacetRow, value: V): FacetCount<V> {
  return { value, products: row.products };
}

function valueOf(row: FacetRow): string {
  return row.value ?? corrupted(`folie_shop.listing_variant.${row.facet}`);
}

/** Les codes d'une liste fermée, dans son ordre ; un code inconnu est une ligne corrompue. */
function ordered<C extends string>(
  rows: readonly FacetRow[],
  codes: readonly C[],
): [C, FacetRow][] {
  const known = new Set<string>(codes);
  for (const row of rows) {
    if (!known.has(valueOf(row))) {
      corrupted(`folie_shop.listing_variant.${row.facet}`);
    }
  }
  return codes.flatMap((code) => {
    const row = rows.find((candidate) => candidate.value === code);
    return row === undefined ? [] : [[code, row]];
  });
}

function compare(a: string, b: string): number {
  return a.localeCompare(b, "fr");
}

function corrupted(field: string): never {
  throw new CorruptedRecordError(field);
}
