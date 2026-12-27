import type { EventCustomerStanding, EventOrderAgreement } from "../event-order-terms.js";
import { EventOrderTerms } from "../event-order-terms.js";

export const ADDRESS = {
  label: "Salle",
  ligne1: "12 rue des Pistes",
  ligne2: "",
  codePostal: "73150",
  ville: "Val d'Isère",
  pays: "France",
};

/** Un client pro au crédit : règle au compte ou par lien. */
export function customer(overrides: Partial<EventCustomerStanding> = {}): EventCustomerStanding {
  return {
    name: "Office du tourisme",
    buyers: [{ userId: "u_1", name: "Camille Durand" }],
    settlesOnAccount: true,
    payerIsPublic: false,
    payerIsInHouse: false,
    ...overrides,
  };
}

export function agreement(overrides: Partial<EventOrderAgreement> = {}): EventOrderAgreement {
  return {
    companyId: "c_1",
    customer: customer(),
    buyerUserId: "u_1",
    settlement: "account",
    deposit: null,
    ...overrides,
  };
}

export function agreedTerms(overrides: Partial<EventOrderAgreement> = {}): EventOrderTerms {
  return EventOrderTerms.agree(agreement(overrides));
}
