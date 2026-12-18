import type { SheetLine, SheetLineOption } from "../entities/packing-sheet.snapshot.js";
import { MissingOptionsRefusedError } from "../errors/packing-missing-options-errors.js";
import { PackingLineNotFoundError } from "../errors/packing-station-errors.js";

/** Ce que le coliseur dit des pièces manquantes d'un article : leurs options. */
export interface SaidMissingOptions {
  readonly sku: string;
  /** Combien des pièces MANQUANTES portent chaque choix ; `[]` = aucune. */
  readonly options: readonly SheetLineOption[];
}

/** Une ligne courte, réduite à ce que ses options regardent. */
interface ShortLine {
  readonly line: SheetLine;
  readonly packed: number;
}

/**
 * **Les options des pièces qui manquent**, dites par le coliseur
 * (`documentation/catalogue/plan-options-de-commande.md`, § 3.5) — pur.
 *
 * Lui seul voit si le pain absent devait être tranché. L'invariant, groupe par
 * groupe : pas plus d'options que de pièces manquantes, ni plus que la ligne
 * n'en porte, et celles qui restent tiennent dans ce qui est au bac. Le bon et
 * le reliquat se partagent alors exactement les options de la commande.
 *
 * @returns par SKU, ce qui a été dit ; un article tu garde la règle d'office.
 * @throws {PackingLineNotFoundError} un article absent de la feuille.
 * @throws {MissingOptionsRefusedError} ce qui est dit ne tient pas.
 */
export function missingOptionsOf(
  reference: string,
  lines: readonly ShortLine[],
  said: readonly SaidMissingOptions[],
): ReadonlyMap<string, readonly SheetLineOption[]> {
  const checked = new Map<string, readonly SheetLineOption[]>();
  for (const { sku, options } of said) {
    const short = lines.find((candidate) => candidate.line.sku === sku);
    if (short === undefined) {
      throw new PackingLineNotFoundError(sku, reference);
    }
    if (checked.has(sku)) {
      throw new MissingOptionsRefusedError(short.line.productName, "l'article est cité deux fois.");
    }
    assertHolds(short, options);
    checked.set(
      sku,
      options.map(({ groupName, choiceLabel, quantity }) => ({ groupName, choiceLabel, quantity })),
    );
  }
  return checked;
}

function assertHolds({ line, packed }: ShortLine, options: readonly SheetLineOption[]): void {
  const refuse = (problem: string): never => {
    throw new MissingOptionsRefusedError(line.productName, problem);
  };
  const missing = line.quantity - packed;
  if (line.saleUnit === "weight") {
    refuse("au poids, l'option vaut pour toute la ligne.");
  }
  if (missing <= 0) {
    refuse("aucune pièce ne manque. Rechargez la commande.");
  }
  const ordered = line.options ?? [];
  const seen = new Set<string>();
  for (const option of options) {
    const key = JSON.stringify([option.groupName, option.choiceLabel]);
    const own = ordered.find(
      (known) => known.groupName === option.groupName && known.choiceLabel === option.choiceLabel,
    );
    if (own === undefined || seen.has(key)) {
      refuse(`« ${option.choiceLabel} » n'est pas (ou est deux fois) parmi les options demandées.`);
    } else if (
      !Number.isInteger(option.quantity) ||
      option.quantity <= 0 ||
      option.quantity > own.quantity
    ) {
      refuse(
        `« ${option.choiceLabel} » se compte de 1 à ${String(own.quantity)}, pas ${String(option.quantity)}.`,
      );
    }
    seen.add(key);
  }
  for (const groupName of new Set(ordered.map((option) => option.groupName))) {
    const absent = totalOf(options, groupName);
    const left = totalOf(ordered, groupName) - absent;
    if (absent > missing) {
      refuse(`${groupName} en compte ${String(absent)}, pour ${String(missing)} qui manquent.`);
    }
    if (left > packed) {
      refuse(`${groupName} en laisse ${String(left)}, pour ${String(packed)} au bac.`);
    }
  }
}

function totalOf(options: readonly SheetLineOption[], groupName: string): number {
  return options
    .filter((option) => option.groupName === groupName)
    .reduce((sum, option) => sum + option.quantity, 0);
}

/** Les options de la ligne sans celles des pièces manquantes : ce qui est au bac. */
export function optionsAtBin(
  ordered: readonly SheetLineOption[],
  missing: readonly SheetLineOption[],
): readonly SheetLineOption[] {
  return ordered
    .map((option) => {
      const gone = missing.find(
        (absent) =>
          absent.groupName === option.groupName && absent.choiceLabel === option.choiceLabel,
      );
      return { ...option, quantity: option.quantity - (gone?.quantity ?? 0) };
    })
    .filter((option) => option.quantity > 0);
}
