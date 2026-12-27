import { BusinessError } from "../../../../../platform/shared/errors/app-error.js";
import { RegistrationClosedError } from "../../../registration/domain/registration-errors.js";
import { SelectionExpiredError } from "../../../selection/domain/selection-errors.js";
import { HoldSeatsCommand } from "../../../selection/application/hold-seats.js";
import {
  CardAccountNotReadyForEventError,
  NoCardAccountForEventError,
  PurchaseWithoutPriceError,
} from "../../domain/purchase-errors.js";
import { TicketingKeysMissingError } from "../../../keys/domain/key-errors.js";
import { PaySelectionCommand } from "../pay-selection.js";
import { LOCKED_EVENT } from "./purchase-doubles.js";
import { purchaseScene } from "./purchase-scene.js";

/** Les étapes à partir d'un point du journal, pour lire l'ordre d'un seul geste. */
function since(log: readonly string[], from: number): readonly string[] {
  return log.slice(from);
}

class PrepareRefused extends BusinessError {
  constructor() {
    super("test.prepare_refused", "Le compte n'est pas rattaché à la société.");
  }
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

  it("sans clé pour signer les billets, rien ne se prépare : personne n'est débité", async () => {
    const scene = purchaseScene(undefined, { signerReady: false });
    const opened = await scene.holding(2);
    const from = scene.log.length;

    await expect(
      scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret)),
    ).rejects.toBeInstanceOf(TicketingKeysMissingError);

    expect(since(scene.log, from)).toEqual([]);
    expect([...scene.purchases.rows.values()]).toEqual([]);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("open");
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

  it("refuse un compte que payment ne dit pas prêt pour la société, avant toute écriture", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(2);
    scene.accounts.ready = [];
    const from = scene.log.length;

    await expect(
      scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret)),
    ).rejects.toBeInstanceOf(CardAccountNotReadyForEventError);

    expect(scene.accounts.asked).toEqual(["arcs"]);
    expect(since(scene.log, from)).toEqual(["événement verrouillé", "sélection verrouillée"]);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("open");
    expect([...scene.purchases.rows.values()]).toEqual([]);
  });

  it("prepare refusé malgré tout : la sélection rouvre, ses gardes repassent held, la commande attend sans paiement", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(2);
    scene.cards.prepareFails = new PrepareRefused();
    const from = scene.log.length;

    await expect(
      scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret)),
    ).rejects.toBeInstanceOf(PrepareRefused);

    expect(since(scene.log, from).slice(-5)).toEqual([
      "prepare refusé",
      "événement verrouillé",
      "commande verrouillée",
      "sélection verrouillée",
      "sélection écrite",
    ]);
    const selection = scene.selections.rows.get(opened.id);
    expect(selection?.state).toBe("open");
    expect(selection?.payingUntil).toBeNull();
    expect(selection?.holds.map(({ state }) => state)).toEqual(["held"]);
    expect(scene.purchaseOf(opened.id)).toMatchObject({ cardPaymentId: null, state: "open" });
  });

  it("après un refus, la sélection se modifie et le paiement suivant reprend son nouveau total", async () => {
    const scene = purchaseScene();
    const opened = await scene.holding(2);
    scene.cards.prepareFails = new PrepareRefused();
    await expect(
      scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret)),
    ).rejects.toBeInstanceOf(PrepareRefused);
    await scene.holder.execute(
      new HoldSeatsCommand(opened.id, opened.secret, "s1", [{ ticketTypeId: "t1", count: 1 }]),
    );
    scene.cards.prepareFails = null;

    const view = await scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret));

    expect(view.amountCents).toBe(4500);
    expect(scene.purchaseOf(opened.id)).toMatchObject({
      totalCents: 4500,
      cardPaymentId: "pay_pi_1",
    });
    expect(scene.selections.rows.get(opened.id)?.state).toBe("paying");
  });
});
