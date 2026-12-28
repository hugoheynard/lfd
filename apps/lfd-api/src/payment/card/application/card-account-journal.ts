import type { JournalFact } from "../../../platform/journal/journal-fact.js";
import type { LinkableEntity } from "../domain/entities/card-account-entities.js";
import type { PaymentAccount } from "../domain/value-objects/payment-account.js";

/** Le sujet des faits d'un compte d'encaissement : le compte, par son nom. */
export const CARD_ACCOUNT_SUBJECT = "card_account";

/** Le compte encaisse désormais pour cette société. */
export function entityLinkedFact(account: PaymentAccount, entity: LinkableEntity): JournalFact {
  return {
    type: "card_account.entity_linked",
    subjectType: CARD_ACCOUNT_SUBJECT,
    subjectId: account.name,
    payload: {
      subjectLabel: account.name,
      legalEntity: { id: entity.id, name: entity.name },
    },
  };
}
