import { FixedIdGenerator } from "../../../../../platform/id/fixed-id-generator.js";
import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import type { DeliveryNoteOrderProgress } from "../../../../orders/domain/ports/order-progress-for-delivery-note.js";
import { DeliveryNote } from "../../../domain/entities/delivery-note.js";
import {
  SupplementBillingNotSettledError,
  SupplementNoteNotBornError,
} from "../../../domain/errors/supplement-note-errors.js";
import { ORDER_TERMS } from "../../../domain/value-objects/__tests__/delivery-note-terms.fixture.js";
import {
  billingCloserOf,
  FixedEngagements,
  InMemoryDeliveryNotes,
  InMemoryOrderBillings,
  InMemoryOrderProgress,
  InMemoryShortfallDecisions,
} from "../../__tests__/delivery-note-doubles.js";
import { departureRecorderOf, departureSourcesOf } from "../../__tests__/departure-doubles.js";
import { DeliveryNoteAligner } from "../delivery-note-aligner.js";
import { OrderEngagementAnswer } from "../order-engagement-answer.js";
import { SupplementNoteBirth } from "../supplement-note-birth.js";
import { SupplementOriginNotes } from "../supplement-origin-notes.js";

/**
 * **Ce que les bons de livraison répondent au complément constaté après coup**
 * (`le-pointage-et-les-rattrapages.md`) : le bon né remis puis le
 * solde, strictement ; le bon remis de l'origine ; son engagement, par la
 * règle même du solde.
 */

// Comparés entre eux seulement.
const HANDED_OVER_AT = new Date(3_000);
const NOW = new Date(9_000);
const RECEIVED_ON = "1970-01-01";

const LINE = {
  sku: "CRO",
  productName: "Croissant",
  unitPriceMillicents: 100_000,
  vatRate: 5.5,
  quantity: 2,
  saleUnit: "piece" as const,
  lineTotalCents: 200,
  unitPriceTtcCents: null,
  lineTotalTtcCents: null,
  pickupDiscountEligible: true,
};

function supplement(over: Partial<DeliveryNoteOrderProgress> = {}): DeliveryNoteOrderProgress {
  return {
    orderId: "ord_supplement",
    orderNumber: "ORD-160",
    lines: [LINE],
    status: "fulfilled",
    confirmedAt: null,
    readyAt: null,
    handedOverAt: HANDED_OVER_AT,
    receivedOn: RECEIVED_ON,
    terms: ORDER_TERMS,
    ...over,
  };
}

function scene() {
  const notes = new InMemoryDeliveryNotes();
  const progress = new InMemoryOrderProgress();
  const billings = new InMemoryOrderBillings();
  const engagements = new FixedEngagements();
  const closer = billingCloserOf(notes, billings, engagements);
  const birth = new SupplementNoteBirth(
    progress,
    new DeliveryNoteAligner(
      notes,
      new FixedIdGenerator("dn"),
      departureSourcesOf(new InMemoryShortfallDecisions()),
      departureRecorderOf(),
    ),
    closer,
    billings,
    new FixedClock(NOW),
  );
  billings.put({
    orderId: "ord_supplement",
    reference: "ORD-160",
    status: "fulfilled",
    partial: false,
    receivedOn: RECEIVED_ON,
    orderAmounts: {
      subtotalCents: ORDER_TERMS.subtotalCents,
      discountCents: ORDER_TERMS.discountCents,
      voucherDiscountCents: ORDER_TERMS.voucherDiscountCents,
      deliveryFeeCents: ORDER_TERMS.deliveryFeeCents,
      lateFeeCents: ORDER_TERMS.lateFeeCents,
      vatCents: ORDER_TERMS.vatCents,
      vatShares: [{ rate: 5.5, amountCents: ORDER_TERMS.vatCents }],
      totalCents: ORDER_TERMS.totalCents,
    },
    billable: null,
    settledOn: null,
  });
  return { notes, progress, billings, engagements, closer, birth };
}

describe("SupplementNoteBirth — le bon du complément naît remis, puis le solde", () => {
  it("🔴 crée le BL-1 remis à l'instant et au jour de la commande, puis pose le solde", async () => {
    const { notes, progress, billings, birth } = scene();
    progress.put(supplement());

    await birth.handOverBorn("ord_supplement");

    expect(notes.forOrder("ord_supplement")).toEqual([
      expect.objectContaining({
        number: "BL-160-1",
        status: "handed_over",
        handedOverAt: HANDED_OVER_AT,
        receivedOn: RECEIVED_ON,
      }),
    ]);
    expect(billings.rows.get("ord_supplement")).toMatchObject({ settledOn: RECEIVED_ON });
    expect(billings.rows.get("ord_supplement")?.billable).not.toBeNull();
  });

  it("🔴 strict : un bon qui existait déjà n'est pas « né », et lève", async () => {
    const { notes, progress, birth } = scene();
    progress.put(supplement());
    await notes.save(DeliveryNote.planFromOrder("dn_old", supplement(), HANDED_OVER_AT));

    await expect(birth.handOverBorn("ord_supplement")).rejects.toBeInstanceOf(
      SupplementNoteNotBornError,
    );
  });

  it("un solde qui ne se pose pas lève : jamais un complément remis sans solde", async () => {
    const { progress, billings, birth } = scene();
    progress.put(supplement());
    billings.rows.clear();

    await expect(birth.handOverBorn("ord_supplement")).rejects.toBeInstanceOf(
      SupplementBillingNotSettledError,
    );
  });
});

describe("SupplementOriginNotes — le bon remis de l'origine", () => {
  it("rend le bon remis du premier envoi, et dit s'il y a un envoi de rang supérieur", async () => {
    const { notes, progress, birth } = scene();
    progress.put(supplement());
    await birth.handOverBorn("ord_supplement");

    const answer = await new SupplementOriginNotes(notes).notesOf("ord_supplement");

    expect(answer).toEqual({
      beyondFirst: false,
      firstHandedOver: {
        receivedOn: RECEIVED_ON,
        lines: [{ sku: "CRO", quantity: 2, saleUnit: "piece" }],
      },
    });
  });

  it("rend les lignes remises des compléments demandés ; aucun complément, aucune lecture", async () => {
    const { notes, progress, birth } = scene();
    progress.put(supplement());
    await birth.handOverBorn("ord_supplement");
    const reader = new SupplementOriginNotes(notes);

    expect(await reader.handedOverLinesOf(["ord_supplement", "ord_x"])).toEqual([
      { sku: "CRO", quantity: 2, saleUnit: "piece" },
    ]);
    expect(await reader.handedOverLinesOf([])).toEqual([]);
  });

  it("sans bon remis, rien", async () => {
    expect(await new SupplementOriginNotes(new InMemoryDeliveryNotes()).notesOf("ord_x")).toEqual({
      beyondFirst: false,
      firstHandedOver: null,
    });
  });
});

describe("OrderEngagementAnswer — la règle du solde, sans copie", () => {
  it("une commande facturée est engagée ; une commande libre ne l'est pas", async () => {
    const { closer, engagements } = scene();
    engagements.invoiced.add("ord_invoiced");
    const answer = new OrderEngagementAnswer(closer);

    expect(await answer.isEngaged("ord_invoiced")).toBe(true);
    expect(await answer.isEngaged("ord_free")).toBe(false);
  });
});
