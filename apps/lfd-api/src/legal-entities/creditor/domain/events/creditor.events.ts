import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import {
  LEGAL_ENTITY_FACTS,
  LEGAL_ENTITY_SUBJECT as SUBJECT,
  type LegalEntitySubject,
} from "../../../entity/domain/events/legal-entity-facts.js";

/**
 * L'ICS a été attribué — **le fait le plus important de cette liste**.
 *
 * Il ne se produit qu'une fois par entité, il est irréversible, et à partir de
 * cet instant chaque mandat signé le porte imprimé. L'ICS figure dans le
 * payload : ce n'est pas un secret, c'est une donnée publique par destination,
 * et la retrouver dans le journal est précisément ce qu'on cherchera devant un
 * mandat contesté.
 */
export class CreditorIdentifierAssignedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly ics: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: LEGAL_ENTITY_FACTS.creditorIdentifierAssigned,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, ics: this.ics },
    };
  }
}

/**
 * Le compte où l'argent arrive a changé.
 *
 * 🔴 **L'IBAN n'est PAS dans le payload**, et son absence est le sujet. Une
 * trace se relit des années plus tard, par du personnel qui n'a aucune raison de
 * connaître le compte ; y déposer l'IBAN le répandrait dans le temps et dans les
 * lecteurs. Les quatre derniers caractères suffisent à répondre à la seule
 * question qu'on posera : « vers quel compte pointait-on ce jour-là ».
 */
export class CreditorAccountChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly last4: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: LEGAL_ENTITY_FACTS.creditorAccountChanged,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, last4: this.last4 },
    };
  }
}
