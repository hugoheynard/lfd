import type { SheetLine, SheetLineOption } from "../entities/packing-sheet.snapshot.js";
import { optionsAtBin } from "./missing-options.js";

/**
 * Une ligne due, figée au signalement d'un manque (lot E6a) : ce que la
 * commande attend, et ce qui est **réellement au bac** à cet instant.
 */
export interface ShortfallLine {
  readonly sku: string;
  readonly productName: string;
  /** L'unité de `due` et `packed` — des grammes au poids (lue par l'aperçu C1b, 2026-11-03). */
  readonly saleUnit: SheetLine["saleUnit"];
  readonly due: number;
  /** Les pièces réparties dans les contenants vivants, bornées à la quantité due. */
  readonly packed: number;
  /**
   * Les options des pièces manquantes, dites par le coliseur ; `[]` = aucune
   * ne manque. Absent : il n'en a rien dit, la règle d'office s'applique.
   */
  readonly missingOptions?: readonly SheetLineOption[];
}

/**
 * **Ce qui est au bac, ligne par ligne** — ou `null` si rien ne manque : chaque
 * ligne due est entièrement répartie. Toutes les lignes sont rendues, complètes
 * comprises : la décision d'E6b part de la commande entière, pas des seuls
 * écarts.
 */
export function shortfallOf(
  lines: readonly SheetLine[],
  allocatedOf: (sku: string) => number,
): readonly ShortfallLine[] | null {
  const counted = lines.map((line) => ({
    sku: line.sku,
    productName: line.productName,
    saleUnit: line.saleUnit,
    due: line.quantity,
    packed: Math.min(allocatedOf(line.sku), line.quantity),
  }));
  return counted.some((line) => line.packed < line.due) ? counted : null;
}

/** Une quantité autorisée à partir, par article (E6b). */
export interface AuthorizedLine {
  readonly sku: string;
  readonly quantity: number;
  /** Cf. {@link ShortfallLine.missingOptions} : la feuille les perd avec les pièces. */
  readonly missingOptions?: readonly SheetLineOption[] | undefined;
}

/**
 * **Les lignes dues réduites au départ décidé** (E6b, plan E6 § 13) — ou
 * `null` si le bac n'est plus celui du signal : un article au bac en d'autres
 * quantités, un article décidé absent de la fiche, une ligne de la fiche que
 * la décision ne nomme pas.
 *
 * Une ligne décidée à zéro **sort** de la fiche : la commande part sans ce
 * produit, c'est le sens de « reste abandonné ». La garder à zéro violerait
 * `packing_line.quantity > 0` (bogue du 2026-10-25 : la décision tombait en
 * erreur technique). Le BL, lui, garde sa ligne à zéro — c'est sa règle.
 */
export function authorizedLinesOf(
  lines: readonly SheetLine[],
  authorized: readonly AuthorizedLine[],
  allocatedOf: (sku: string) => number,
): readonly SheetLine[] | null {
  const bySku = new Map(authorized.map((line) => [line.sku, line]));
  if (bySku.size !== lines.length || authorized.length !== lines.length) {
    return null;
  }
  const reduced: SheetLine[] = [];
  for (const line of lines) {
    const decided = bySku.get(line.sku);
    const quantity = decided?.quantity;
    if (quantity === undefined || quantity !== allocatedOf(line.sku) || quantity > line.quantity) {
      return null;
    }
    if (quantity > 0) {
      const missing = decided?.missingOptions;
      reduced.push({
        ...line,
        quantity,
        ...(missing === undefined ? {} : { options: optionsAtBin(line.options ?? [], missing) }),
      });
    }
  }
  return reduced;
}
