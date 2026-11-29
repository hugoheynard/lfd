import { BusinessError, ResourceNotFoundError } from "../../../platform/shared/errors/app-error.js";

/**
 * Les refus de **« Constater l'arrêt »**
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 13.2, R2) — lus à la comptabilité, onglet « Arrêts ouverts », par qui n'a
 * ni la tournée ni le code sous les yeux : chacun nomme le cas réel et le
 * geste de sortie.
 */

/** Aucun arrêt de commande vivant sous cet identifiant : retiré, déplacé, ou inconnu. */
export class StopToResolveNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "delivery.stop_to_resolve_not_found",
      "Cet arrêt n'existe plus dans aucune tournée (retiré ou déplacé) : rechargez la liste des arrêts ouverts.",
    );
  }
}

/** L'arrêt a déjà un sort — remis, déposé, clos sans remise ou rapporté. */
export class StopAlreadyResolvedError extends BusinessError {
  constructor() {
    super(
      "delivery.stop_already_resolved",
      "Cet arrêt est déjà clos : quelqu'un l'a traité entre-temps, il n'y a plus rien à constater. Rechargez la liste des arrêts ouverts.",
    );
  }
}

/**
 * La tournée n'est jamais partie : l'arrêt n'a pas existé dehors, la commande
 * est restée au dépôt (§ 18, mineurs).
 */
export class StopRoundNeverDepartedError extends BusinessError {
  constructor(vehicleName: string, serviceDay: string) {
    super(
      "delivery.stop_round_never_departed",
      `La tournée « ${vehicleName} » du ${serviceDay} n'est jamais partie : cet arrêt n'a pas quitté le dépôt. Retirez l'arrêt de la tournée depuis la composition des tournées ; si la commande a été remise au comptoir, enregistrez son retrait depuis l'onglet « À constater ».`,
    );
  }
}

/** Remise, rapportée ou déjà remise choisie pour une commande annulée. */
export class StopOrderCancelledError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery.stop_order_cancelled",
      `La commande ${reference} est annulée : elle n'a pas pu être remise. Choisissez « commande annulée » pour clore son arrêt.`,
    );
  }
}

/** « Commande annulée » choisie pour une commande que le commerce n'a pas annulée. */
export class StopOrderNotCancelledError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery.stop_order_not_cancelled",
      `La commande ${reference} n'est pas annulée : choisissez « remise à la porte », « rapportée au dépôt » ou « déjà remise » selon ce qui s'est passé. Pour l'annuler, passez par la commande.`,
    );
  }
}

/** « Déjà remise » choisie pour une commande que le comptoir n'a pas retirée. */
export class StopOrderNotHandedOverError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery.stop_order_not_handed_over",
      `La commande ${reference} n'a pas été retirée au comptoir : elle n'est pas « déjà remise ». Choisissez « remise à la porte » si le client l'a reçue, ou « rapportée au dépôt » si elle est revenue.`,
    );
  }
}

/** « Remise » ou « rapportée » choisie pour une commande déjà retirée. */
export class StopOrderAlreadyHandedOverError extends BusinessError {
  constructor(reference: string) {
    super(
      "delivery.stop_order_already_handed_over",
      `La commande ${reference} est déjà retirée (au comptoir, par exemple) : choisissez « déjà remise » pour clore son arrêt.`,
    );
  }
}
