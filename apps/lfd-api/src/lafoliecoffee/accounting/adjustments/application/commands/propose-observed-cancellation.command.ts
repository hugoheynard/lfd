import type { ObservedCancellationCause, ObservedCancellationSeenView } from "@lfd/contracts";

/**
 * **« Constater l'annulation »** — proposer l'annulation d'une commande qui
 * ne partira jamais, qu'une autre personne validera
 * (`plan-pointage-avant-facture.md`, § 29, V2). Rien n'est annulé ici.
 *
 * `staffUserId` est l'id de la FICHE, reçu de la porte — jamais du corps.
 */
export class ProposeObservedCancellationCommand {
  constructor(
    readonly orderId: string,
    readonly staffUserId: string,
    /** La clé d'intention de l'écran (en-tête `Idempotency-Key`). */
    readonly intentKey: string,
    readonly cause: ObservedCancellationCause,
    /** La commande gardée d'un doublon ; `null` pour une autre cause. */
    readonly keptOrderId: string | null,
    /** Le texte saisi, vide s'il n'y en a pas : la cause est le motif. */
    readonly reasonText: string,
    /** « Prévenir le client par e-mail ». */
    readonly notifyCustomer: boolean,
    /** Ce que l'aperçu a montré. */
    readonly seen: ObservedCancellationSeenView,
  ) {}
}
