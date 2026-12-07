import type { HandoverAdjustmentReasonCode } from "@lfd/contracts";

/**
 * **« Enregistrer le retrait » de plusieurs commandes d'un coup** — un motif
 * et une heure pour le lot, chaque commande jugée et écrite pour elle seule
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`).
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class RecordHandoversAfterTheFactCommand {
  constructor(
    readonly orderIds: readonly string[],
    readonly staffUserId: string,
    /** La clé d'intention de l'appel (en-tête `Idempotency-Key`), un UUID. */
    readonly batchKey: string,
    readonly reasonCode: HandoverAdjustmentReasonCode,
    /** Le texte saisi, vide s'il n'y en a pas ; obligatoire pour « Autre ». */
    readonly reasonText: string,
    /** L'heure commune si quelqu'un la connaît ; `null` : chaque commande à son jour prévu. */
    readonly handedOverAt: Date | null,
  ) {}
}
