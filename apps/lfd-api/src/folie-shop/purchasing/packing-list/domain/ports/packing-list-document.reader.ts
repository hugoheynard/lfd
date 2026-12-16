import type { PackingListFormat } from "../value-objects/packing-list-format.js";

/** Une ligne du fichier, en texte, sous le numéro que la personne voit dans son tableur. */
export interface PackingListRecord {
  readonly line: number;
  readonly cells: readonly string[];
  /** Par rang de colonne, pourquoi la valeur de la cellule n'est pas sûre. */
  readonly faults?: ReadonlyMap<number, string>;
  /** Les rangs de colonne dont la cellule est fusionnée avec celle d'une autre ligne remplie. */
  readonly merged?: ReadonlySet<number>;
}

/** Le contenu d'un fichier, quel que soit son format : ses lignes remplies, dans l'ordre. */
export interface PackingListDocument {
  readonly format: PackingListFormat;
  /** Les feuilles remplies qu'on peut lire ; vide quand le format n'en a pas. */
  readonly sheets: readonly string[];
  /** Celle qui est lue ; `null` quand le format n'en a pas. */
  readonly sheet: string | null;
  readonly records: readonly PackingListRecord[];
}

/**
 * Le port de **lecture d'un fichier de liste** : des octets, des lignes de
 * texte. Il n'interprète rien, n'évalue aucune formule et ne suit aucun lien.
 */
export abstract class PackingListDocumentReader {
  /**
   * @param sheet la feuille à lire ; `null` : la première qui est remplie.
   * @throws {UnreadablePackingListError} fichier vide, trop lourd, abîmé, ou feuille absente.
   */
  abstract read(bytes: Buffer, sheet: string | null): Promise<PackingListDocument>;
}
