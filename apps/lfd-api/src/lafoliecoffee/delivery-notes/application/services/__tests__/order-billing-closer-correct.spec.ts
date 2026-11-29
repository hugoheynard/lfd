import { DeliveryNote } from "../../../domain/entities/delivery-note.js";
import {
  SettledBillingNotCorrectedError,
  SettledBillingVanishedError,
} from "../../../domain/errors/settled-billing-errors.js";
import {
  FixedEngagements,
  InMemoryDeliveryNotes,
  InMemoryOrderBillings,
  RecordingBillingFacts,
  RecordingSettlement,
  billingCloserOf,
} from "../../__tests__/delivery-note-doubles.js";
import {
  AMOUNTS,
  HANDED_OVER_AT,
  RECEIVED_ON,
  remittedOrder,
  settledBilling,
} from "../../__tests__/delivered-correction-doubles.js";
import { departingSourceOf } from "../../../domain/services/departing-source.js";
import { RULES } from "../../__tests__/delivered-correction-doubles.js";

/**
 * `correctLocked` — le solde suit le livré corrigé (`plan-pointage-avant-facture.md`,
 * § 33) : corrigé dans l'unité de la correction, et une levée quand rien ne
 * s'écrit sur une commande engagée, pour que le bon ne monte jamais de
 * version sous un solde resté faux.
 */

async function scene() {
  const order = remittedOrder();
  const notes = new InMemoryDeliveryNotes();
  const note = DeliveryNote.planFromOrder("dn_1", order, new Date(1_000));
  note.handOver(HANDED_OVER_AT, RECEIVED_ON);
  note.correctAfterHandover(
    departingSourceOf(order, { departing: [{ sku: "CRO", quantity: 6 }], adjustments: RULES }),
  );
  await notes.save(note);
  const billings = new InMemoryOrderBillings();
  // La correction vit : le dépôt lit « partiel » (`SETTLES_ON_NOTES_SELECT`).
  billings.put({ ...settledBilling(order), partial: true });
  const engagements = new FixedEngagements();
  const settlement = new RecordingSettlement();
  const facts = new RecordingBillingFacts();
  const closer = billingCloserOf(notes, billings, engagements, settlement, facts);
  return { billings, engagements, settlement, facts, closer };
}

describe("OrderBillingCloser.correctLocked", () => {
  it("corrige le solde sur le bon corrigé, recale l'encaissement et publie le solde corrigé", async () => {
    const { billings, settlement, facts, closer } = await scene();

    await closer.correctLocked("ord_1");

    expect(billings.rows.get("ord_1")?.billable).toMatchObject({
      subtotalCents: 600,
      totalCents: 1_593,
    });
    expect(settlement.aligned).toEqual([{ orderId: "ord_1", amountCents: 1_593 }]);
    expect(facts.published.map((fact) => fact.payload)).toEqual([
      { orderId: "ord_1", write: "corrected", billableTotalCents: 1_593, settledOn: RECEIVED_ON },
    ]);
  });

  it("lève sur une commande engagée : rien n'est écrit", async () => {
    const { billings, engagements, settlement, closer } = await scene();
    engagements.invoiced.add("ord_1");

    await expect(closer.correctLocked("ord_1")).rejects.toThrow(SettledBillingNotCorrectedError);

    expect(billings.rows.get("ord_1")?.billable).toEqual(AMOUNTS);
    expect(settlement.aligned).toEqual([]);
  });

  it("ne lève pas quand le solde dit déjà le bon, sur une commande libre", async () => {
    const { billings, closer } = await scene();
    await closer.correctLocked("ord_1");

    await closer.correctLocked("ord_1");

    expect(billings.writes).toEqual(["corrected:ord_1"]);
  });

  it("une commande disparue est une erreur technique", async () => {
    const { closer } = await scene();

    await expect(closer.correctLocked("ord_x")).rejects.toThrow(SettledBillingVanishedError);
  });
});
