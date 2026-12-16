import { FixedIdGenerator } from "../../../../platform/id/fixed-id-generator.js";
import { RecordingJournal } from "../../../../platform/journal/__tests__/recording-journal.js";
import type { JournalFact } from "../../../../platform/journal/journal-fact.js";
import type { DurableFact } from "../../../../platform/outbox/durable-event.js";
import { DurablePublisher } from "../../../../platform/outbox/durable-publisher.js";
import { PURCHASE_ORDER_FACTS } from "../../purchase-order/domain/purchase-order-facts.js";
import { SHIPMENT_FACTS } from "../../shipment/domain/shipment-facts.js";
import { PurchasingAnnouncer } from "../purchasing-announcer.js";
import { PURCHASING_DURABLE_FACTS } from "../purchasing-facts.js";

class RecordingOutbox extends DurablePublisher {
  readonly facts: DurableFact[] = [];

  publish(fact: DurableFact): Promise<void> {
    this.facts.push(fact);
    return Promise.resolve();
  }
}

const fact = (type: JournalFact["type"], detail: object = {}): JournalFact => ({
  ...{ type, subjectId: "po-1", subjectType: "folie_shop_purchase_order" },
  payload: { subjectLabel: "PO-1", ...detail },
});
const reduced = fact(PURCHASE_ORDER_FACTS.lineReduced, {
  ...{ lineId: "li-1", sku: "TEE", from: 10, to: 8 },
});

function world(journal = new RecordingJournal()) {
  const outbox = new RecordingOutbox();
  const announcer = new PurchasingAnnouncer(outbox, new FixedIdGenerator("fact"));
  return { outbox, journal, announcing: announcer.alongside(journal) };
}

describe("PurchasingAnnouncer — ce que les achats annoncent au stock", () => {
  it("les faits écoutés sont ceux que les gestes inscrivent", () => {
    expect(PURCHASING_DURABLE_FACTS).toEqual({
      orderLineReduced: PURCHASE_ORDER_FACTS.lineReduced,
      orderClosed: PURCHASE_ORDER_FACTS.closed,
      orderCancelled: PURCHASE_ORDER_FACTS.cancelled,
      shipmentLost: SHIPMENT_FACTS.lost,
      shipmentCancelled: SHIPMENT_FACTS.cancelled,
      shipmentDestinationChanged: SHIPMENT_FACTS.destinationChanged,
    });
  });

  it("inscrit tout au journal, et n'annonce que les faits durables", async () => {
    const { outbox, journal, announcing } = world();
    await announcing.appendAll([fact(SHIPMENT_FACTS.detailsChanged), fact(SHIPMENT_FACTS.lost)]);
    await announcing.append(fact(PURCHASE_ORDER_FACTS.closed));
    expect(journal.facts).toHaveLength(3);
    expect(outbox.facts).toMatchObject([
      { type: SHIPMENT_FACTS.lost, payload: { subjectId: "po-1", subjectLabel: "PO-1" } },
      { type: PURCHASE_ORDER_FACTS.closed },
    ]);
  });

  it("deux réductions de la même ligne sont deux faits, pas un rejeu", async () => {
    const { outbox, announcing } = world();
    await announcing.append(reduced);
    await announcing.append(reduced);
    expect(new Set(outbox.facts.map(({ key }) => key)).size).toBe(2);
  });

  it("n'annonce rien quand le journal refuse : le geste s'annule avec lui", async () => {
    const { outbox, announcing } = world(new RecordingJournal(new Error("journal en panne")));
    await expect(announcing.append(fact(SHIPMENT_FACTS.lost))).rejects.toThrow("journal en panne");
    expect(outbox.facts).toEqual([]);
  });
});
