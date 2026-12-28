import { TermsChangedError } from "../../../terms/domain/terms-errors.js";
import { BuyerNotInvoiceableError } from "../../../invoices/domain/invoice-errors.js";
import { BillingDetailsRequiredError } from "../../../selection/domain/selection-errors.js";
import { PaySelectionCommand } from "../pay-selection.js";
import { FOLIE_EVENT_PURCHASE_PAID } from "../purchase-paid-fact.js";
import { orderSubject } from "../purchase-subject.js";
import { LOCKED_EVENT } from "./purchase-doubles.js";
import { purchaseScene } from "./purchase-scene.js";

/**
 * Ce que la facture demande à l'achat (`plan-e5.md`, § 12.5) : une adresse
 * avant de payer, un acheteur facturable, et un fait à l'encaissement — la
 * facture elle-même se demande ailleurs, hors de la transaction de `payment`.
 */
describe("Payer : la facture de l'acheteur se juge avant d'engager l'argent", () => {
  it("sans adresse de facturation, « payer » refuse sans rien préparer", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(1);
    const row = scene.selections.rows.get(opened.id);
    if (row === undefined) throw new RangeError("sélection absente");
    scene.selections.rows.set(opened.id, { ...row, billing: null });

    await expect(
      scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret)),
    ).rejects.toBeInstanceOf(BillingDetailsRequiredError);
    expect(scene.log.some((step) => step.startsWith("prepare"))).toBe(false);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("open");
  });

  it("un acheteur que la facture refuserait : « payer » le dit, rien n'est engagé", async () => {
    const scene = purchaseScene();
    scene.buyers.refusals = ["La société « X » n'a pas donné son SIREN."];
    const opened = await scene.holding(1);

    await expect(
      scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret)),
    ).rejects.toThrow(BuyerNotInvoiceableError);
    expect(scene.buyers.judged).toEqual([expect.objectContaining({ kind: "one_off_person" })]);
    expect(scene.log.some((step) => step.startsWith("prepare"))).toBe(false);
  });
});

describe("Payer : les conditions acceptées se confrontent tant qu'aucun paiement n'est rattaché", () => {
  it("changées depuis la case : rien n'est engagé ; relues, la commande porte la version relue", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(1);
    scene.terms.sales = "cgv-2";
    const pay = () => scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret));
    await expect(pay()).rejects.toThrow(TermsChangedError);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("open");

    await scene.tick(opened);
    await pay();
    expect(scene.purchaseOf(opened.id).terms?.versionId).toBe("cgv-2");

    // Recharger l'écran de la carte rappelle « payer » : une version neuve n'y change rien.
    scene.terms.sales = "cgv-3";
    await expect(pay()).resolves.toBeDefined();
  });
});

describe("Encaisser : le fait folie_event_purchase.paid part avec les billets", () => {
  it("payée avec ses billets : un fait, une fois, même rejoué", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(2);
    const { purchaseId } = await scene.payer.execute(
      new PaySelectionCommand(opened.id, opened.secret),
    );

    await scene.settlement.onPaid(orderSubject(purchaseId), "pay", 3000, "first");
    await scene.settlement.onPaid(orderSubject(purchaseId), "pay", 3000, "first");

    expect(scene.durableFacts.facts).toEqual([
      {
        type: FOLIE_EVENT_PURCHASE_PAID,
        key: `${FOLIE_EVENT_PURCHASE_PAID}:${purchaseId}`,
        payload: { purchaseId },
      },
    ]);
  });

  it("refusée (soirée annulée) : aucun fait, aucune facture à demander", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(1);
    const { purchaseId } = await scene.payer.execute(
      new PaySelectionCommand(opened.id, opened.secret),
    );
    scene.locks.event = { ...LOCKED_EVENT, cancelled: true };

    expect(await scene.settlement.onPaid(orderSubject(purchaseId), "pay", 1500, "first")).toBe(
      "refused",
    );
    expect(scene.durableFacts.facts).toEqual([]);
  });
});
