import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";
import { RegistrationClosedError } from "../../../registration/domain/registration-errors.js";
import { SelectionExpiredError } from "../../../selection/domain/selection-errors.js";
import {
  NoCardAccountForEventError,
  PurchaseWithoutPriceError,
} from "../../domain/purchase-errors.js";
import { PaySelectionCommand } from "../pay-selection.js";
import { LOCKED_EVENT } from "./purchase-doubles.js";
import { purchaseScene } from "./purchase-scene.js";

/** Les étapes à partir d'un point du journal, pour lire l'ordre d'un seul geste. */
function since(log: readonly string[], from: number): readonly string[] {
  return log.slice(from);
}

class AttachFailed extends BusinessError {
  constructor() {
    super("test.attach_failed", "La transaction du rattachement est tombée.");
  }
}

describe("PaySelectionHandler (plan-e4 § 5.3)", () => {
  it("transaction 1, prepare HORS transaction sur le compte nommé, puis transaction 2 attach", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(2);
    const from = scene.log.length;

    const view = await scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret));

    expect(since(scene.log, from)).toEqual([
      "événement verrouillé",
      "sélection verrouillée",
      "sélection écrite",
      "commande née",
      "prepare pi_1",
      "événement verrouillé",
      "commande verrouillée",
      "attach pi_1",
      "commande écrite",
    ]);
    expect(view).toMatchObject({ amountCents: 3000, collection: { token: "pi_1" } });
    expect(scene.cards.named).toEqual([{ account: "lfc-stripe", legalEntityId: "arcs" }]);
    expect(scene.purchaseOf(opened.id)).toMatchObject({
      totalCents: 3000,
      cardPaymentId: "pay_pi_1",
      state: "open",
    });
    expect(scene.selections.rows.get(opened.id)?.state).toBe("paying");
  });

  it("rejoué, rend l'intention déjà rattachée sans en créer une autre", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(2);
    await scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret));
    const from = scene.log.length;

    const again = await scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret));

    expect(since(scene.log, from)).toEqual(["retrieve pay_pi_1"]);
    expect(again.purchaseId).toBe(scene.purchaseOf(opened.id).id);
  });

  it("si la transaction 2 tombe, release annule l'intention ; le geste suivant en prépare une autre", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(2);
    scene.cards.attachFails = new AttachFailed();

    await expect(
      scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret)),
    ).rejects.toBeInstanceOf(AttachFailed);
    expect(scene.log.slice(-2)).toEqual(["attach pi_1", "release pi_1"]);

    scene.cards.attachFails = null;
    await scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret));
    expect(scene.purchaseOf(opened.id).cardPaymentId).toBe("pay_pi_2");
  });

  it("n'est permis qu'avant l'échéance", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(2);
    scene.advance(10);
    await expect(
      scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret)),
    ).rejects.toBeInstanceOf(SelectionExpiredError);
    expect(scene.log).not.toContain("prepare pi_1");
  });

  it("refuse des places gratuites, une soirée sans compte, une soirée annulée — sans rien préparer", async () => {
    const free = purchaseScene({});
    const gratis = await free.holding(1);
    await expect(
      free.payer.execute(new PaySelectionCommand(gratis.id, gratis.secret)),
    ).rejects.toBeInstanceOf(PurchaseWithoutPriceError);

    const noAccount = purchaseScene();
    noAccount.locks.event = { ...LOCKED_EVENT, cardAccount: null };
    const first = await noAccount.holding(1);
    await expect(
      noAccount.payer.execute(new PaySelectionCommand(first.id, first.secret)),
    ).rejects.toBeInstanceOf(NoCardAccountForEventError);
    expect(noAccount.selections.rows.get(first.id)?.state).toBe("open");

    const cancelled = purchaseScene();
    cancelled.locks.event = { ...LOCKED_EVENT, cancelled: true };
    const second = await cancelled.holding(1);
    await expect(
      cancelled.payer.execute(new PaySelectionCommand(second.id, second.secret)),
    ).rejects.toBeInstanceOf(RegistrationClosedError);

    for (const scene of [free, noAccount, cancelled]) {
      expect(scene.log.some((step) => step.startsWith("prepare"))).toBe(false);
    }
  });
});
