import type { BillableAmounts } from "../../../../orders/domain/entities/billable-amounts.js";
import {
  FixedEngagements,
  FixedRetailSales,
  FixedShortfallRefunds,
  InMemoryDeliveryNotes,
  InMemoryOrderBillings,
  RecordingBillingFacts,
  RecordingSettlement,
  billingCloserOf,
} from "../../__tests__/delivery-note-doubles.js";
import type { BillingTally } from "../order-billing-closer.js";

/**
 * **La vente enregistrée gèle le solde** : la comptabilité compte ce montant,
 * le corriger ferait diverger les deux. Les jours ne sont comparés qu'entre eux.
 */

const RECEIVED_ON = "2030-01-10";
const AMOUNTS: BillableAmounts = {
  subtotalCents: 1_000,
  discountCents: 0,
  voucherDiscountCents: 0,
  deliveryFeeCents: 0,
  lateFeeCents: 0,
  vatCents: 55,
  vatShares: [{ rate: 5.5, amountCents: 55 }],
  totalCents: 1_055,
};

function scene(recorded: ReadonlySet<string>) {
  const billings = new InMemoryOrderBillings();
  const closer = billingCloserOf(
    new InMemoryDeliveryNotes(),
    billings,
    new FixedEngagements(),
    new RecordingSettlement(),
    new RecordingBillingFacts(),
    new FixedShortfallRefunds(),
    new FixedRetailSales(recorded),
  );
  billings.put({
    orderId: "ord_1",
    reference: "ORD-7",
    status: "fulfilled",
    partial: false,
    receivedOn: RECEIVED_ON,
    orderAmounts: AMOUNTS,
    billable: { ...AMOUNTS, totalCents: 1 },
    settledOn: RECEIVED_ON,
  });
  const tally: BillingTally = { closed: 0, corrected: 0, compared: 0, gaps: [] };
  return { billings, closer, tally };
}

describe("OrderBillingCloser — la vente enregistrée gèle le solde", () => {
  it("l'écart est compté « engagé », rien n'est corrigé", async () => {
    const { billings, closer, tally } = scene(new Set(["ord_1"]));
    await closer.reconcile(["ord_1"], [], tally, 10);
    expect(tally).toMatchObject({ corrected: 0, gaps: [{ orderId: "ord_1", engaged: true }] });
    expect(billings.rows.get("ord_1")?.billable?.totalCents).toBe(1);
  });

  it("sans vente, la même commande se corrige", async () => {
    const { closer, tally } = scene(new Set());
    await closer.reconcile(["ord_1"], [], tally, 10);
    expect(tally.corrected).toBe(1);
  });
});
