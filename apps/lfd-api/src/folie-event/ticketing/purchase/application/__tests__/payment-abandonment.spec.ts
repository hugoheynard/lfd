import { PaySelectionCommand } from "../pay-selection.js";
import { purchaseScene } from "./purchase-scene.js";

async function payingThenDue(scene: ReturnType<typeof purchaseScene>) {
  const opened = await scene.holding(2);
  await scene.payer.execute(new PaySelectionCommand(opened.id, opened.secret));
  scene.advance(24);
  expect(await scene.sweeper.execute()).toEqual({ expired: 0, abandoned: 0, settled: 0 });
  scene.advance(1);
  return opened;
}

describe("Le balayage des paiements échus (plan-e4 § 5.2, § 13 point 1)", () => {
  it("annule l'intention HORS transaction, puis seulement rend les places", async () => {
    const scene = purchaseScene();
    const opened = await payingThenDue(scene);
    const from = scene.log.length;

    expect(await scene.sweeper.execute()).toEqual({ expired: 0, abandoned: 1, settled: 0 });

    expect(scene.log.slice(from)).toEqual([
      "cancel pay_pi_1",
      "événement verrouillé",
      "commande verrouillée",
      "sélection verrouillée",
      "places rendues",
      "sélection écrite",
    ]);
    expect(scene.stock.taken).toBe(0);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("expired");
    expect(await scene.sweeper.execute()).toEqual({ expired: 0, abandoned: 0, settled: 0 });
  });

  it("une intention déjà encaissée : le webhook est rejoué, aucune place rendue", async () => {
    const scene = purchaseScene();
    const opened = await payingThenDue(scene);
    scene.cards.cancellation = { kind: "already_paid" };

    expect(await scene.sweeper.execute()).toEqual({ expired: 0, abandoned: 0, settled: 1 });
    expect(scene.log.slice(-2)).toEqual(["cancel pay_pi_1", "settleFromProvider pay_pi_1"]);
    expect(scene.stock.taken).toBe(2);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("paying");
  });

  it("une intention que le prestataire n'a pas pu annuler reste en cours : le passage suivant réessaie", async () => {
    const scene = purchaseScene();
    const opened = await payingThenDue(scene);
    scene.cards.cancellation = { kind: "unavailable", reason: "réseau" };

    expect(await scene.sweeper.execute()).toEqual({ expired: 0, abandoned: 0, settled: 0 });
    expect(scene.stock.taken).toBe(2);
    expect(scene.selections.rows.get(opened.id)?.state).toBe("paying");
  });
});
