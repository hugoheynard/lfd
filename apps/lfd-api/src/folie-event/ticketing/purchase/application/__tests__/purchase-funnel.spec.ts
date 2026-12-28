import { PaySelectionCommand } from "../pay-selection.js";
import { orderSubject } from "../purchase-subject.js";
import { purchaseScene } from "./purchase-scene.js";

async function paying(scene: ReturnType<typeof purchaseScene>) {
  const opened = await scene.holding(2);
  const { purchaseId } = await scene.payer.execute(
    new PaySelectionCommand(opened.id, opened.secret),
  );
  return { opened, subject: orderSubject(purchaseId) };
}

describe("Le parcours d'achat, compté par les gestes (plan-e4, § 5.7)", () => {
  it("garder, payer, encaisser : held, paying, paid — une fois chacun, rejeu compris", async () => {
    const scene = purchaseScene();
    const { subject } = await paying(scene);
    await scene.settlement.onPaid(subject, "pay", 3000, "first");
    await scene.settlement.onPaid(subject, "pay", 3000, "first");
    expect(scene.tally.steps()).toEqual(["held@s1", "paying@s1", "paid@s1"]);
    expect(scene.tally.passages[0]).toEqual({
      legalEntityId: "arcs",
      eventId: "e1",
      sessionId: "s1",
      step: "held",
      day: "2026-03-01",
    });
  });

  it("un refus de la banque compte failed, et l'essai suivant peut encore aboutir", async () => {
    const scene = purchaseScene();
    const { subject } = await paying(scene);
    await scene.settlement.onPaymentFailed(subject);
    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("applied");
    expect(scene.tally.steps()).toEqual(["held@s1", "paying@s1", "failed@s1", "paid@s1"]);
  });

  it("une sélection échue compte expired ; un paiement abandonné aussi", async () => {
    const left = purchaseScene();
    await left.holding(1);
    left.advance(11);
    await left.sweeper.execute();
    expect(left.tally.steps()).toEqual(["held@s1", "expired@s1"]);

    const abandoned = purchaseScene();
    await paying(abandoned);
    abandoned.advance(26);
    await abandoned.sweeper.execute();
    expect(abandoned.tally.steps()).toEqual(["held@s1", "paying@s1", "expired@s1"]);
  });

  it("un paiement tardif sans place à donner ne compte pas paid : la commande est à rendre", async () => {
    const scene = purchaseScene();
    const { subject } = await paying(scene);
    scene.advance(26);
    await scene.sweeper.execute();
    scene.paid.retakes = false;
    expect(await scene.settlement.onPaid(subject, "pay", 3000, "first")).toBe("refused");
    expect(scene.tally.steps()).not.toContain("paid@s1");
  });
});
