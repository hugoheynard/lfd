import { CancellationPreviewOutdatedError } from "./event-cancellation-errors.js";

/**
 * Ce que l'aperçu d'une annulation annonce, et ce que la validation revérifie :
 * les commandes payées qui ont encore un billet à rendre, et le montant de ces
 * billets. Un achat payé, un remboursement ou un billet entré entre l'aperçu
 * et la validation change l'un des deux.
 */
export interface CancellationTally {
  readonly purchases: number;
  readonly amountCents: number;
}

/** Ce qu'une soirée porte d'argent, billets rendables ou non. */
export interface EventMoney extends Pick<CancellationTally, "purchases"> {
  /** Les billets payés déjà entrés. */
  readonly usedTickets: number;
  /** Les commandes payées sans place. */
  readonly unfulfilledPurchases: number;
}

/** Au moins un acheteur a payé, et tout ne lui a pas été rendu : l'annulation simple se refuse. */
export function holdsMoney({ purchases, usedTickets, unfulfilledPurchases }: EventMoney): boolean {
  return purchases > 0 || usedTickets > 0 || unfulfilledPurchases > 0;
}

export interface EventCancellationSnapshot {
  readonly id: string;
  readonly eventId: string;
  readonly legalEntityId: string;
  readonly decidedBy: string;
  readonly decidedAt: Date;
  readonly announced: CancellationTally;
}

export interface EventCancellationInput {
  readonly id: string;
  readonly eventId: string;
  readonly legalEntityId: string;
  readonly decidedBy: string;
  readonly at: Date;
  /** Ce que la personne a lu sur l'aperçu avant de valider. */
  readonly seen: CancellationTally;
  /** Ce que la base dit maintenant, sous le verrou exclusif de l'événement. */
  readonly current: CancellationTally;
}

/**
 * **La décision d'annuler une soirée payante** (`plan-e5.md`, § 6.4) : ce
 * qu'une personne a validé après l'aperçu, écrit avant qu'un seul euro ne
 * reparte. L'exécuteur la mène ensuite au bout, commande par commande. Une
 * pièce : écrite une fois, jamais modifiée.
 *
 * L'invariant : on ne valide que ce qu'on a lu. L'annonce enregistrée est
 * celle de l'aperçu, et elle n'est acceptée que si la base dit la même chose.
 */
export class EventCancellation {
  private constructor(private readonly state: EventCancellationSnapshot) {}

  /** @throws {CancellationPreviewOutdatedError} l'aperçu ne dit plus ce que la base dit. */
  static decide(input: EventCancellationInput): EventCancellation {
    const { seen, current } = input;
    if (seen.purchases !== current.purchases || seen.amountCents !== current.amountCents) {
      throw new CancellationPreviewOutdatedError(current);
    }
    return new EventCancellation({
      id: input.id,
      eventId: input.eventId,
      legalEntityId: input.legalEntityId,
      decidedBy: input.decidedBy,
      decidedAt: input.at,
      announced: { purchases: seen.purchases, amountCents: seen.amountCents },
    });
  }

  snapshot(): EventCancellationSnapshot {
    return this.state;
  }
}
