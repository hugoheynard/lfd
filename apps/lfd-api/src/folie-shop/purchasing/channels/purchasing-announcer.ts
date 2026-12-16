import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import type { JournalFact } from "../../../platform/journal/journal-fact.js";
import { Journal } from "../../../platform/journal/journal.js";
import { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import { PURCHASING_DURABLE_FACTS } from "./purchasing-facts.js";

const DURABLE_TYPES: ReadonlySet<string> = new Set(Object.values(PURCHASING_DURABLE_FACTS));

/**
 * **Celui qui écrit les faits des achats dans la boîte d'envoi**, sur le modèle
 * du catalogue (`CatalogueAnnouncer`) : le module des achats lie `Journal` au
 * journal que rend {@link alongside}, donc un geste qui inscrit un des faits
 * durables l'annonce au même instant, dans sa transaction, sans le savoir ni
 * pouvoir l'oublier.
 */
@Injectable()
export class PurchasingAnnouncer {
  constructor(
    private readonly durable: DurablePublisher,
    private readonly ids: IdGenerator,
  ) {}

  alongside(journal: Journal): Journal {
    return new AnnouncingJournal(journal, this);
  }

  /** Deux réductions de la même ligne sont deux faits : la clé porte un identifiant neuf. */
  async announce(facts: readonly JournalFact[]): Promise<void> {
    for (const fact of facts.filter((candidate) => DURABLE_TYPES.has(candidate.type))) {
      await this.durable.publish({
        type: fact.type,
        key: `${fact.type}:${fact.subjectId}:${this.ids.next()}`,
        payload: { subjectId: fact.subjectId, ...fact.payload },
      });
    }
  }
}

class AnnouncingJournal extends Journal {
  constructor(
    private readonly journal: Journal,
    private readonly announcer: PurchasingAnnouncer,
  ) {
    super();
  }

  async append(fact: JournalFact): Promise<void> {
    await this.journal.append(fact);
    await this.announcer.announce([fact]);
  }

  override async appendAll(facts: readonly JournalFact[]): Promise<void> {
    await this.journal.appendAll(facts);
    await this.announcer.announce(facts);
  }
}
