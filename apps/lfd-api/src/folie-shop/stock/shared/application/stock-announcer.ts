import { Injectable } from "@nestjs/common";

import { IdGenerator } from "../../../../platform/id/id-generator.js";
import type { JournalFact } from "../../../../platform/journal/journal-fact.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";

/**
 * **Annoncer un fait du stock** : au journal, et dans la boîte d'envoi avec la
 * même charge, dans la transaction du geste. Pour les seuls faits de
 * `STOCK_DURABLE_FACTS` ; les autres ne vont qu'au journal.
 */
@Injectable()
export class StockAnnouncer {
  constructor(
    private readonly journal: Journal,
    private readonly durable: DurablePublisher,
    private readonly ids: IdGenerator,
  ) {}

  /** La clé porte un identifiant neuf : une ligne réacheminée deux fois l'est deux fois. */
  async announce(fact: JournalFact): Promise<void> {
    await this.journal.append(fact);
    await this.durable.publish({
      type: fact.type,
      key: `${fact.type}:${fact.subjectId}:${this.ids.next()}`,
      payload: { subjectId: fact.subjectId, ...fact.payload },
    });
  }
}
