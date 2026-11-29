import type { ObservedCancellationCause } from "@lfd/contracts";

import type { CancellationSubject } from "../../domain/ports/cancellation-subject.reader.js";
import type { CancellableRegime } from "../../domain/services/order-cancellation.js";

/**
 * **Ce que l'annulation constatée ajoute au noyau** (`OrderCancellation`,
 * `plan-pointage-avant-facture.md`, § 30 S1) : le noyau garde l'ordre des
 * gestes et ses verrous ; le geste constaté juge ses propres règles — doublon,
 * `seen`, arrêt vivant — aux trois places que le noyau lui ouvre, et scelle
 * son intention dans la même transaction que l'écriture.
 *
 * Le noyau ne connaît ni le doublon, ni la tournée, ni ce que l'auteur a vu :
 * ce sont les règles du geste constaté, pas celles d'une annulation.
 */
export interface ObservedCancellationSteps {
  /** Hors verrou, après la règle, AVANT toute fermeture du paiement par carte (§ 30 B2). */
  beforeIntent(subject: CancellationSubject, regime: CancellableRegime): Promise<void>;
  /** Au début de la transaction, avant le verrou de la commande : les lignes `orders` par ordre d'identifiant (§ 30 S3). */
  lockFirst(): Promise<void>;
  /** Sous verrou, après la règle relue, avant toute écriture. `intentClosed` : Stripe a déjà fermé la carte. */
  underLock(
    locked: CancellationSubject,
    regime: CancellableRegime,
    intentClosed: boolean,
  ): Promise<void>;
  /** Après l'écriture et ses suites, dans la même transaction : l'intention scellée. */
  sealWithin(): Promise<void>;
}

/** L'annulation constatée, telle que le noyau la reçoit. */
export interface ObservedCancellation {
  readonly cause: ObservedCancellationCause;
  readonly keptOrderId: string | null;
  readonly notifyCustomer: boolean;
  readonly steps: ObservedCancellationSteps;
}
