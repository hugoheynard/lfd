import type { JournalFact, JournaledEvent } from "../../../../platform/journal/journal-fact.js";
import {
  LEGAL_ENTITY_FACTS,
  LEGAL_ENTITY_SUBJECT as SUBJECT,
  type LegalEntitySubject,
} from "./legal-entity-facts.js";

/** Une entité émettrice vient d'être déclarée. */
export class LegalEntityDeclaredEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly name: string,
    readonly siren: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: LEGAL_ENTITY_FACTS.declared,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, name: this.name, siren: this.siren },
    };
  }
}

/**
 * L'identité légale a été corrigée.
 *
 * Le payload porte le nom **après** correction, et pas le diff : les documents
 * déjà émis ont pris copie de l'ancien, donc le retrouver ne demande pas le
 * journal. Ce que le journal seul peut dire, c'est **quand la fiche a changé** —
 * ce qui date les documents produits de part et d'autre.
 */
export class LegalEntityCorrectedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly name: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: LEGAL_ENTITY_FACTS.corrected,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name, name: this.name },
    };
  }
}

/** L'entité n'émet plus, ou réémet. Un seul fait, un drapeau : c'est la même bascule. */
export class LegalEntityArchivalChangedEvent implements JournaledEvent {
  constructor(
    readonly entity: LegalEntitySubject,
    readonly at: Date,
    readonly archived: boolean,
  ) {}

  journalFact(): JournalFact {
    return {
      type: this.archived ? LEGAL_ENTITY_FACTS.archived : LEGAL_ENTITY_FACTS.restored,
      subjectType: SUBJECT,
      subjectId: this.entity.id,
      occurredAt: this.at,
      payload: { subjectLabel: this.entity.name },
    };
  }
}
