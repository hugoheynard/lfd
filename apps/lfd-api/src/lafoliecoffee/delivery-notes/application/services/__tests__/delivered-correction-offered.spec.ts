import type { BillableAmounts } from "../../../../orders/domain/entities/billable-amounts.js";
import type { DeliveredCorrectionRequest } from "../../../domain/ports/delivered-correction.desk.js";
import {
  AMOUNTS,
  AUTHOR,
  correctionScene,
  remittedOrder,
  settledBilling,
} from "../../__tests__/delivered-correction-doubles.js";

/**
 * Le livré corrigé d'une commande **offerte ou interne**
 * (`plan-commandes-a-zero-et-offertes.md`, § 2.2 et § 2.3) : le juge l'admet,
 * le bon se réécrit et reste à zéro, le solde reste à zéro, et la valeur
 * offerte se recompose sur ce qui est vraiment parti. Aucun montant n'est dû.
 */

const SIX = [{ sku: "CRO", quantity: 6 }];
/** Une offerte ne doit rien : ses montants facturables sont nuls. */
const NOTHING: BillableAmounts = { ...AMOUNTS, vatCents: 0, vatShares: [], totalCents: 0 };

/** 10 croissants offerts, frais de 8,00 € compris : le bon dit tout, et un total nul. */
async function offeredScene(regime: "offered" | "in_house") {
  const base = remittedOrder();
  const order = remittedOrder({
    terms: { ...base.terms, vatShares: [], vatCents: 0, totalCents: 0 },
  });
  const scene = await correctionScene(order);
  scene.billings.put({ ...settledBilling(order), orderAmounts: NOTHING, billable: NOTHING });
  scene.subjects.subject = { ...scene.subjects.subject, settlementRegime: regime };
  return scene;
}

function request(overrides: Partial<DeliveredCorrectionRequest> = {}): DeliveredCorrectionRequest {
  return {
    orderId: "ord_1",
    departing: SIX,
    reasonCode: "shortfall_not_declared",
    reason: "Manque non déclaré au départ",
    staffUserId: AUTHOR,
    proposalId: "prop_1",
    seen: { billableBeforeCents: 0, billableAfterCents: 0 },
    intent: { actorId: "proposal:prop_1", key: "proposal:prop_1" },
    ...overrides,
  };
}

describe.each(["offered", "in_house"] as const)("le livré corrigé d'une commande %s", (regime) => {
  it("se corrige : l'aperçu dit deux totaux nuls, et les lignes", async () => {
    const scene = await offeredScene(regime);

    const preview = await scene.desk.preview("ord_1", SIX);

    expect(preview).toMatchObject({
      kind: "correctable",
      seen: { billableBeforeCents: 0, billableAfterCents: 0 },
      lines: [{ sku: "CRO", quantityBefore: 10, quantityAfter: 6, lineTotalAfterCents: 600 }],
    });
  });

  it("dit ce que vaut le bon, remis puis corrigé, au même calcul des deux côtés", async () => {
    const scene = await offeredScene(regime);

    const preview = await scene.desk.preview("ord_1", SIX);

    // 10 puis 6 croissants à 1,00 € (5,5 %), et 8,00 € de frais (20 %).
    expect(preview).toMatchObject({
      withoutMoney: { regime, valueBeforeCents: 2_015, valueAfterCents: 1_593 },
    });
  });

  it("réécrit le bon à zéro, laisse le solde à zéro, et recompose la valeur offerte", async () => {
    const scene = await offeredScene(regime);

    await scene.desk.close(request());

    const [note] = scene.notes.forOrder("ord_1");
    expect(note?.contentVersion).toBe(2);
    expect(note?.lines.map((line) => line.quantity)).toEqual([6]);
    expect(note?.terms).toMatchObject({
      subtotalCents: 600,
      deliveryFeeCents: 800,
      vatCents: 0,
      vatShares: [],
      totalCents: 0,
    });
    expect(scene.billings.rows.get("ord_1")?.billable).toMatchObject({
      subtotalCents: 600,
      vatCents: 0,
      totalCents: 0,
    });
    // Aucune ligne d'encaissement n'existe pour une offerte : rien que zéro.
    expect(scene.settlement.aligned).toEqual([{ orderId: "ord_1", amountCents: 0 }]);
    // 6 × 1,00 € à 5,5 % et 8,00 € de frais à 20 % : 33 + 160 de TVA.
    expect(scene.offers.written).toEqual([
      {
        orderId: "ord_1",
        value: {
          totalCents: 1_593,
          htCents: 1_400,
          vatCents: 193,
          vatShares: [
            { rate: 5.5, amountCents: 33 },
            { rate: 20, amountCents: 160 },
          ],
        },
      },
    ]);
    expect(scene.events.traced[0]?.journalFact().payload).toMatchObject({
      billableBeforeCents: 0,
      billableAfterCents: 0,
    });
  });
});

describe("le livré corrigé d'une commande au compte", () => {
  it("ne réécrit aucune valeur offerte", async () => {
    const scene = await correctionScene();

    await scene.desk.close(
      request({ seen: { billableBeforeCents: 2_015, billableAfterCents: 1_593 } }),
    );

    expect(scene.offers.written).toEqual([]);
  });

  it("ne dit aucune valeur à l'aperçu : la correction porte de l'argent", async () => {
    const scene = await correctionScene();

    const preview = await scene.desk.preview("ord_1", SIX);

    expect(preview).toMatchObject({ kind: "correctable", withoutMoney: null });
  });
});
