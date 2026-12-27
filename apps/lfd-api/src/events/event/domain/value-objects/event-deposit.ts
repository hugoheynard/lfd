import { InvalidEventOrderTermsError } from "../errors/event-order-terms-errors.js";

/** La somme fixe en centimes TTC, ou le pourcentage entier du total TTC. */
export type EventDepositValue =
  | { readonly kind: "amount"; readonly amountCents: number }
  | { readonly kind: "percent"; readonly percent: number };

/** La plus grande somme que la colonne (`integer`) garde. */
const MAX_AMOUNT_CENTS = 2_147_483_647;
const MAX_PERCENT = 100;

/**
 * **L'acompte convenu** pour un événement. Il se note, rien ne s'encaisse ni ne
 * se facture ici : le total n'étant pas connu, une somme fixe ne s'y compare pas.
 */
export class EventDeposit {
  private constructor(readonly value: EventDepositValue) {}

  /** @throws {InvalidEventOrderTermsError} somme nulle, négative ou non entière ; taux hors de 1–100. */
  static of(raw: EventDepositValue): EventDeposit {
    if (raw.kind === "amount") {
      if (!isIntegerBetween(raw.amountCents, MAX_AMOUNT_CENTS)) {
        throw new InvalidEventOrderTermsError(
          "l'acompte doit être une somme positive, en centimes entiers, d'au plus 21 millions d'euros",
        );
      }
      return new EventDeposit({ kind: "amount", amountCents: raw.amountCents });
    }
    if (!isIntegerBetween(raw.percent, MAX_PERCENT)) {
      throw new InvalidEventOrderTermsError(
        "l'acompte en pourcentage doit être un nombre entier de 1 à 100",
      );
    }
    return new EventDeposit({ kind: "percent", percent: raw.percent });
  }
}

function isIntegerBetween(value: number, max: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= max;
}
