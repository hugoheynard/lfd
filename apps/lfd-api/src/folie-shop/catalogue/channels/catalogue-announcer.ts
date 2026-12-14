import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../platform/id/id-generator.js";
import { Journal } from "../../../platform/journal/journal.js";
import type { JournalFact } from "../../../platform/journal/journal-fact.js";
import { DurablePublisher } from "../../../platform/outbox/durable-publisher.js";
import { CATALOGUE_DURABLE_FACTS } from "./catalogue-facts.js";

const DURABLE_TYPES: ReadonlySet<string> = new Set(Object.values(CATALOGUE_DURABLE_FACTS));

/**
 * **Celui qui écrit les faits du catalogue dans la boîte d'envoi**
 * (`plan-catalogue.md`, § 6).
 *
 * Le module du catalogue lie le jeton `Journal` au journal que rend
 * {@link alongside} (`catalogue-channel.providers.ts`) : chaque fait qu'un
 * geste du catalogue inscrit au journal, et dont `CATALOGUE_DURABLE_FACTS`
 * déclare le type, part AUSSI, avec la même charge, vers les abonnés
 * durables — au même instant, donc dans la transaction du geste, après
 * l'enregistrement de l'état. Aucun handler ne le sait, aucun ne peut
 * l'oublier. Les autres faits ne vont qu'au journal.
 *
 * La clé porte un identifiant tiré pour l'occasion : deux prix posés sur la
 * même déclinaison sont deux faits, jamais un fait rejoué.
 */
@Injectable()
export class CatalogueAnnouncer {
  constructor(
    private readonly durable: DurablePublisher,
    private readonly ids: IdGenerator,
  ) {}

  /** Le journal du geste, qui annonce aussi ses faits durables. */
  alongside(journal: Journal): Journal {
    return new AnnouncingJournal(journal, this);
  }

  /** Écrit dans la boîte d'envoi ceux des faits qui sont durables. */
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

/** Le journal du geste, doublé de la boîte d'envoi : le journal d'abord, l'annonce ensuite. */
class AnnouncingJournal extends Journal {
  constructor(
    private readonly journal: Journal,
    private readonly announcer: CatalogueAnnouncer,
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
