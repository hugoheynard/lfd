import { OrderExternalNumberCorrectedEvent } from "../../../../orders/domain/events/order-external-number-corrected.event.js";
import type { DeliveryNoteOrderProgress } from "../../../../orders/domain/ports/order-progress-for-delivery-note.js";
import { DeliveryNote } from "../../../domain/entities/delivery-note.js";
import { ORDER_TERMS } from "../../../domain/value-objects/__tests__/delivery-note-terms.fixture.js";
import {
  InMemoryDeliveryNotes,
  InMemoryOrderProgress,
} from "../../__tests__/delivery-note-doubles.js";
import {
  REISSUE_NOTES_ON_EXTERNAL_NUMBER_CORRECTED,
  ReissueNotesOnExternalNumberCorrected,
} from "../reissue-notes-on-external-number-corrected.handler.js";

/**
 * X15 (plan `plan-numero-de-commande-externe.md`) : la référence de commande
 * du client corrigée fait rééditer chaque bon vivant de la commande — le
 * dépôt fige alors la version neuve. Instants comparés entre eux seulement.
 */
const PLANNED_AT = new Date(1_000);
const HANDED_OVER_AT = new Date(3_000);

const ORDER: DeliveryNoteOrderProgress = {
  orderId: "ord_a",
  orderNumber: "ORD-42",
  lines: [
    {
      sku: "PAIN-001",
      productName: "Pain",
      unitPriceMillicents: 100_000,
      vatRate: 5.5,
      quantity: 2,
      saleUnit: "piece",
      lineTotalCents: 200,
      unitPriceTtcCents: null,
      lineTotalTtcCents: null,
      pickupDiscountEligible: true,
    },
  ],
  status: "fulfilled",
  confirmedAt: PLANNED_AT,
  readyAt: PLANNED_AT,
  handedOverAt: HANDED_OVER_AT,
  receivedOn: "2030-01-10",
  terms: ORDER_TERMS,
};

function corrected(orderId = ORDER.orderId): {
  eventId: string;
  type: string;
  payload: Readonly<Record<string, unknown>>;
} {
  const fact = new OrderExternalNumberCorrectedEvent(
    "corr_1",
    orderId,
    "ORD-42",
    "usr_buyer",
    { kind: "staff", staffUserId: "staff_1" },
    "PO-777",
    "PO-778",
  ).durableFact();
  return { eventId: "evt_1", type: fact.type, payload: fact.payload };
}

async function scene(stage: (note: DeliveryNote) => void) {
  const notes = new InMemoryDeliveryNotes();
  const orders = new InMemoryOrderProgress();
  orders.put(ORDER);
  const note = DeliveryNote.planFromOrder("dn_1", ORDER, PLANNED_AT);
  stage(note);
  await notes.save(note);
  notes.saves = 0;
  const subscriber = new ReissueNotesOnExternalNumberCorrected(orders.scan, notes);
  return { notes, orders, subscriber };
}

describe("ReissueNotesOnExternalNumberCorrected", () => {
  it("garde son nom d'abonné : les livraisons en vol le retrouvent", () => {
    expect(REISSUE_NOTES_ON_EXTERNAL_NUMBER_CORRECTED).toBe(
      "b2b.delivery-notes.reissue-on-external-number-corrected",
    );
  });

  it("un bon remis prend une version neuve, sous le verrou de la commande", async () => {
    const { notes, orders, subscriber } = await scene((note) => {
      note.handOver(HANDED_OVER_AT, "2030-01-10");
    });

    await subscriber.handle(corrected());

    expect(orders.locked).toEqual(["ord_a"]);
    const [state] = notes.forOrder("ord_a");
    expect(state?.contentVersion).toBe(2);
    expect(state?.status).toBe("handed_over");
    expect(notes.saves).toBe(1);
  });

  it("un bon prévu aussi : son exemplaire figé dirait l'ancienne référence", async () => {
    const { notes, subscriber } = await scene(() => undefined);

    await subscriber.handle(corrected());

    expect(notes.forOrder("ord_a")[0]?.contentVersion).toBe(2);
  });

  it("un bon annulé ne part plus : il n'est pas réédité", async () => {
    const { notes, subscriber } = await scene((note) => {
      note.void(PLANNED_AT);
    });

    await subscriber.handle(corrected());

    expect(notes.forOrder("ord_a")[0]?.contentVersion).toBe(1);
    expect(notes.saves).toBe(0);
  });

  it("une commande sans bon : rien à rééditer, le bon naîtra avec la bonne référence", async () => {
    const notes = new InMemoryDeliveryNotes();
    const orders = new InMemoryOrderProgress();
    orders.put(ORDER);

    await new ReissueNotesOnExternalNumberCorrected(orders.scan, notes).handle(corrected());

    expect(notes.saves).toBe(0);
  });
});
