import type { ProductionLineOption } from "./day-orders.reader.js";

/**
 * **Des options additionnées** par groupe et par choix, dans l'ordre où elles
 * apparaissent. Pur.
 *
 * Publiée par le canal parce que les deux côtés additionnent : le commerce par
 * échéance, le fournil par tranche et par article. Une seule addition, pour que
 * « dont 12 tranché » soit la somme de ce que disent les heures.
 */
export function summedLineOptions(
  options: readonly ProductionLineOption[],
): readonly ProductionLineOption[] {
  const byChoice = new Map<string, ProductionLineOption>();
  for (const option of options) {
    const key = lineOptionKey(option);
    const quantity = (byChoice.get(key)?.quantity ?? 0) + option.quantity;
    byChoice.set(key, { ...option, quantity });
  }
  return [...byChoice.values()];
}

/** Ce qui fait que deux options sont la même : le groupe et le choix, tels que la commande les a figés. */
export function lineOptionKey(option: ProductionLineOption): string {
  return JSON.stringify([option.groupName, option.choiceLabel]);
}
