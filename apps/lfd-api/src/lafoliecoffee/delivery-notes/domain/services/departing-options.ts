import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { carriedOptionChoices } from "../../../orders/revision/domain/services/carried-option-choices.js";
import { paidIn } from "./offered-share.js";
import type {
  DeliveryNoteLineOption,
  DeliveryNoteSourceLine,
} from "../value-objects/delivery-note-line.js";

/**
 * **Les options d'une ligne qui part en partie** (« dont 2 tranchés »,
 * `documentation/catalogue/plan-options-de-commande.md`, § 3.4) — pur.
 *
 * Plafonnées à la quantité qui part par la règle même de la révision
 * (`carriedOptionChoices`) : le « sans » se retire d'abord, puis les choix,
 * en commençant par le dernier ; un groupe ne compte jamais plus que ce qui
 * part. Si 2 pains partent sur 4 « dont 2 tranchés », le bon dit au plus
 * « dont 2 tranchés ». Au poids, le choix suit la ligne entière. Une ligne
 * qui ne part pas n'en garde aucune.
 */
export function departingOptionChoices(
  line: DeliveryNoteSourceLine,
  quantity: number,
): readonly DeliveryNoteLineOption[] {
  const options = line.optionChoices ?? [];
  if (options.length === 0 || quantity === line.quantity) {
    return options;
  }
  return quantity === 0
    ? []
    : carriedOptionChoices({ saleUnit: line.saleUnit, optionChoices: options }, quantity);
}

/**
 * **La ligne sans les options des pièces restées** — quand le coliseur les a
 * dites (§ 3.5) : le bon porte alors exactement le complément du reliquat, et
 * le plafond de {@link departingOptionChoices} n'a plus rien à retirer.
 *
 * Une ligne qui part entière ne change pas : la règle, appliquée à un bon déjà
 * réduit, ne retire rien une seconde fois.
 */
export function withoutMissingOptions(
  line: DeliveryNoteSourceLine,
  departing: readonly DepartingQuantity[],
): DeliveryNoteSourceLine {
  const decided = departing.find((candidate) => candidate.sku === line.sku);
  const missing = decided?.missingOptions;
  // Seules des pièces payées portent des options : le partage se compare aux payées.
  if (decided === undefined || missing === undefined || paidIn(decided) >= line.quantity) {
    return line;
  }
  const left = (line.optionChoices ?? [])
    .map((option) => {
      const gone = missing.find(
        (said) => said.groupName === option.groupName && said.choiceLabel === option.choiceLabel,
      );
      return { ...option, quantity: option.quantity - (gone?.quantity ?? 0) };
    })
    .filter((option) => option.quantity > 0);
  return line.optionChoices === undefined ? line : { ...line, optionChoices: left };
}

/** Les mêmes options, dans le même ordre : clés et quantités. */
export function sameOptionChoices(
  a: readonly DeliveryNoteLineOption[],
  b: readonly DeliveryNoteLineOption[],
): boolean {
  return (
    a.length === b.length &&
    a.every(
      (option, i) =>
        option.group === b[i]?.group &&
        option.choice === b[i]?.choice &&
        option.quantity === b[i]?.quantity,
    )
  );
}
