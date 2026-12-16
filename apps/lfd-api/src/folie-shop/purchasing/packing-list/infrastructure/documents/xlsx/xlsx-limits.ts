import { UnreadablePackingListError } from "../../../domain/errors/packing-list-errors.js";

/**
 * **Ce qu'on accepte de lire d'un classeur venu d'un tiers.** Cinq mégaoctets
 * compressés peuvent en cacher cinq mille : chaque borne se vérifie pendant la
 * décompression ou sur le XML, avant qu'`exceljs` ne bâtisse un objet. Au plus
 * haut de ces bornes, une lecture prend 2 s et 260 Mo ; une liste de 5 000
 * lignes sur 20 colonnes, 0,6 s et 115 Mo (mesuré le 2026-12-16).
 */
export const XLSX_LIMITS = {
  /** Les entrées de l'archive. */
  entries: 2_000,
  /** Les octets décompressés des parties lues : ni images, ni thèmes, ni macros. */
  bytes: 24 * 1_048_576,
  sheets: 50,
  /** La dernière ligne d'une feuille Excel. */
  lastRow: 1_048_576,
  /** Les lignes écrites d'une feuille, vides comprises. */
  rows: 20_000,
  /** Les cellules écrites d'une feuille, vides comprises. */
  cells: 200_000,
  /** Les textes partagés, et leurs fragments mis en forme. */
  texts: 200_000,
  styles: 65_490,
  /** Les caractères de toutes les cellules, une fois lues. */
  characters: 5_000_000,
  /** Les lignes que couvrent toutes les fusions. */
  mergedRows: 100_000,
} as const;

export function tooBig(what: string): UnreadablePackingListError {
  return new UnreadablePackingListError(
    `${what}. Copiez la liste seule dans un classeur neuf, enregistrez-le au format .xlsx, puis déposez ce fichier.`,
  );
}

export function damaged(): UnreadablePackingListError {
  return new UnreadablePackingListError(
    "le classeur est abîmé, ou n'a pas été écrit par un tableur courant. Ouvrez-le dans Excel, enregistrez-le de nouveau au format .xlsx, puis déposez ce fichier.",
  );
}
