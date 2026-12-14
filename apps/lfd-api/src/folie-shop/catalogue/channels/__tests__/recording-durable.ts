import type { DurableFact } from "../../../../platform/outbox/durable-event.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { CatalogueAnnouncer } from "../catalogue-announcer.js";

/** La boîte d'envoi du catalogue, enregistrée : quels faits, dans quel ordre. */
export class RecordingDurable extends DurablePublisher {
  readonly facts: DurableFact[] = [];

  publish(fact: DurableFact): Promise<void> {
    this.facts.push(fact);
    return Promise.resolve();
  }
}

/** L'annonceur du catalogue sur une boîte d'envoi enregistrée, ses clés prévisibles. */
export function recordingAnnouncer(): {
  readonly durable: RecordingDurable;
  readonly announcer: CatalogueAnnouncer;
} {
  const durable = new RecordingDurable();
  return { durable, announcer: new CatalogueAnnouncer(durable, new FixedIdGenerator("fact")) };
}
