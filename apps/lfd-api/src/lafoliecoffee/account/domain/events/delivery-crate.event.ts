import type { CrateDelivery } from "@lfd/backoffice-contracts";
import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import { ACCOUNT_FACTS } from "./account-facts.js";
import type { DeliveryAddressRef, NamedRef } from "./journal-names.js";

/**
 * **La récupération de contenant d'une adresse**, posée, changée ou retirée
 * (`crate: null`). Il ne part que si la valeur a changé. L'adresse est citée
 * par son id et son lieu, jamais par son libellé.
 */
export class DeliveryCrateSetEvent implements JournaledEvent {
  constructor(
    readonly company: NamedRef,
    readonly address: DeliveryAddressRef,
    readonly crate: CrateDelivery | null,
  ) {}

  journalFact(): JournalFact {
    const type: JournalFactType = ACCOUNT_FACTS.deliveryCrateSet;
    return {
      type,
      subjectType: "company",
      subjectId: this.company.id,
      payload: {
        subjectLabel: this.company.name,
        address: { ...this.address },
        crate: this.crate === null ? null : { ...this.crate },
      },
    };
  }
}
