import type { HandoverAdjustmentReasonCode } from "@lfd/contracts";

/**
 * **« Enregistrer le retrait »** — la comptabilité enregistre après coup le
 * retrait d'une commande servie que personne n'a constaté
 * (`documentation/comptabilite/facturation/plan-pointage-avant-facture.md`,
 * § 19, P3).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class RecordHandoverAfterTheFactCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    readonly reasonCode: HandoverAdjustmentReasonCode,
    /** Le texte saisi, vide s'il n'y en a pas ; obligatoire pour « Autre ». */
    readonly reasonText: string,
    /** L'heure du retrait si quelqu'un la connaît ; `null` : « heure non connue ». */
    readonly handedOverAt: Date | null,
  ) {}
}
