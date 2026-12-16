import { InvalidPackingListLayoutError } from "../errors/packing-list-errors.js";

/** Le nom de la colonne qui porte chaque information ; `null` : le fichier ne la donne pas. */
export interface PackingListColumns {
  readonly carton: string;
  readonly pieces: string;
  /** Le SKU ou le code-barres. */
  readonly code: string | null;
  /** La référence du modèle chez le fournisseur, avec sa taille et sa couleur. */
  readonly supplierReference: string | null;
  readonly size: string | null;
  readonly colour: string | null;
}

/**
 * **Comment se lit la liste d'un fournisseur** (`plan-stock.md`, § 4.4 bis) :
 * ses colonnes, désignées une fois par leur en-tête et retenues.
 */
export class PackingListLayout {
  private constructor(readonly columns: PackingListColumns) {}

  /** @throws {InvalidPackingListLayoutError} rien n'y désigne l'article, ou une colonne sert deux fois. */
  static of(input: PackingListColumns): PackingListLayout {
    const columns: PackingListColumns = {
      carton: input.carton.trim(),
      pieces: input.pieces.trim(),
      code: optional(input.code),
      supplierReference: optional(input.supplierReference),
      size: optional(input.size),
      colour: optional(input.colour),
    };
    if (columns.carton === "" || columns.pieces === "") {
      throw new InvalidPackingListLayoutError(
        "désignez celle du numéro de carton et celle du nombre de pièces.",
      );
    }
    if (columns.code === null && columns.supplierReference === null) {
      throw new InvalidPackingListLayoutError(
        "désignez celle du code de l'article (SKU ou code-barres), ou celle de la référence du modèle.",
      );
    }
    const layout = new PackingListLayout(columns);
    if (new Set(layout.names).size !== layout.names.length) {
      throw new InvalidPackingListLayoutError(
        "la même colonne est désignée deux fois. Chaque information a la sienne.",
      );
    }
    return layout;
  }

  /** Les en-têtes désignés, sans ceux que le fichier ne donne pas. */
  get names(): readonly string[] {
    const { carton, pieces, code, supplierReference, size, colour } = this.columns;
    return [carton, pieces, code, supplierReference, size, colour].filter((name) => name !== null);
  }
}

function optional(value: string | null): string | null {
  const name = value?.trim() ?? "";
  return name === "" ? null : name;
}
