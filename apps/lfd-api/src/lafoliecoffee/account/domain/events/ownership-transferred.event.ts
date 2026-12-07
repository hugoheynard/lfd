import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import { ACCOUNT_FACTS } from "./account-facts.js";
import type { NamedRef, PersonRef } from "./journal-names.js";

/**
 * **La détention d'une société passe à un autre compte** — le geste du staff
 * « Changer l'adresse du détenteur ». L'ancien détenteur reste gestionnaire.
 *
 * Aucune adresse dans la charge, ni l'ancienne ni la nouvelle : le journal se
 * relit largement et se garde longtemps, et l'adresse est exactement ce que ce
 * geste déplace. Les personnes y sont nommées par leur id `users`, et par le
 * nom saisi sur la fiche quand il y en a un.
 */
export class CompanyOwnershipTransferredEvent implements JournaledEvent {
  constructor(
    readonly company: NamedRef,
    readonly from: PersonRef,
    readonly to: PersonRef,
  ) {}

  journalFact(): JournalFact {
    return {
      type: ACCOUNT_FACTS.ownershipTransferred,
      subjectType: "company",
      subjectId: this.company.id,
      payload: { subjectLabel: this.company.name, from: { ...this.from }, to: { ...this.to } },
    };
  }
}
