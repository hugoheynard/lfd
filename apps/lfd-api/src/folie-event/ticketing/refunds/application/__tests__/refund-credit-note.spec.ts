import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";
import { refundScene } from "./refund-scene.js";

class CreditRefused extends BusinessError {
  constructor() {
    super("test.credit_refused", "L'avoir est refusé : rien n'est rendu.");
  }
}

/**
 * L'avoir dans la transaction du remboursement (`plan-e5.md`, § 12.5) :
 * billets annulés → demande à `payment` → décision → avoir. Un refus de
 * l'avoir défait tout.
 */
describe("Rembourser une commande facturée : son avoir, du montant rendu", () => {
  it("demande l'avoir de la décision, après la demande à payment, du montant des billets", async () => {
    const scene = await refundScene(2);

    await scene.refund([scene.ticketIds[0] ?? ""]);

    expect(scene.cardRefunds.amounts.map(({ amountCents }) => amountCents)).toEqual([1500]);
    expect(scene.creditNotes.credited).toEqual([
      expect.objectContaining({
        purchaseId: scene.purchaseId,
        decisionId: scene.decisions.rows[0]?.id,
        amount: 1500,
        reason: "team_gesture",
      }),
    ]);
  });

  it("un avoir refusé fait échouer le geste, nommé — la transaction est défaite", async () => {
    const scene = await refundScene(2);
    scene.creditNotes.refusal = new CreditRefused();

    await expect(scene.refund([scene.ticketIds[0] ?? ""])).rejects.toThrow(/rien n'est rendu/u);
    expect(scene.creditNotes.credited).toEqual([]);
  });
});
