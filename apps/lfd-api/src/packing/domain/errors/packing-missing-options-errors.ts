import { BusinessError } from "../../../platform/shared/errors/app-error.js";

/**
 * Les options dites des pièces manquantes ne tiennent pas avec la ligne : le
 * manque n'est pas signalé. `problem` nomme le cas et le geste de sortie.
 */
export class MissingOptionsRefusedError extends BusinessError {
  constructor(productName: string, problem: string) {
    super(
      "packing.shortfall.missing_options_refused",
      `Les options des pièces manquantes de « ${productName} » ne tiennent pas : ${problem} Rien n'a été signalé.`,
    );
  }
}
