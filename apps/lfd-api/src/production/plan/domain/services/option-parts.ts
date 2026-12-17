import type { ProductionLineOption } from "../../../channels/commerce/day-orders.reader.js";
import { lineFigure, type TalliedLine } from "../../../shared/print/index.js";

/**
 * **La part de chaque option dans un total**, une ligne par choix : « dont 12
 * tranché », ou « dont 1,25 kg tranché » au poids. Pur.
 *
 * Le nombre est toujours écrit, même quand tout le total porte l'option : sur
 * un total, c'est lui qu'on prépare. Le libellé est celui du référentiel, tel
 * quel — son pluriel ne se fabrique pas.
 */
export function optionPartsOf(
  saleUnit: TalliedLine["saleUnit"],
  options: readonly ProductionLineOption[],
): readonly string[] {
  return options.map(
    ({ quantity, choiceLabel }) => `dont ${lineFigure({ quantity, saleUnit })} ${choiceLabel}`,
  );
}
