import { TechnicalError } from "../../../../../platform/shared/errors/app-error.js";

/**
 * **Le jour de mesure du taux manque** : la ligne unique de
 * `accounting_adjustment_measure`, posée par la migration
 * `20261129120000_le_jour_de_mesure_du_taux`, n'est pas en base. Sans elle,
 * aucune période ne peut se dire mesurée ou non : le taux refuse plutôt que
 * d'inventer un jour.
 */
export class FlowRateMeasureMissingError extends TechnicalError {
  constructor() {
    super(
      "accounting.adjustment.flow_rate_measure_missing",
      "Le taux de commandes sans rattrapage ne sait pas depuis quand il mesure : la ligne de " +
        "« accounting_adjustment_measure » posée au déploiement est absente. Signalez-le à " +
        "l'équipe technique ; les rattrapages, eux, restent enregistrés.",
    );
  }
}

/**
 * **Des comptes qui se contredisent** : plus de commandes rattrapées ou en
 * souffrance que de commandes servies. La requête les compte sur le même
 * ensemble ; si cela arrive, le taux serait faux, et il refuse de s'afficher.
 */
export class FlowRateCountsInconsistentError extends TechnicalError {
  constructor(served: number, adjusted: number, suffering: number) {
    super(
      "accounting.adjustment.flow_rate_counts_inconsistent",
      `Le taux de commandes sans rattrapage a compté ${String(served)} commandes servies, ` +
        `dont ${String(adjusted)} rattrapées et ${String(suffering)} en souffrance : les comptes ` +
        "se contredisent et le taux n'est pas affiché. Signalez-le à l'équipe technique.",
    );
  }
}
