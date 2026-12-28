import { TeamPurchaseNotFoundError } from "../../../purchase/domain/purchase-errors.js";
import { wishScene } from "./wish-scene.js";

function two(ids: readonly string[]): readonly [string, string] {
  const [a, b] = ids;
  if (a === undefined || b === undefined) throw new RangeError("deux billets attendus");
  return [a, b];
}

describe("PreviewRefundHandler — l'aperçu avant de rembourser (plan-e5 § 6.2, § 7)", () => {
  it("chaque billet, son prix payé, ce qui le retient, et la demande de l'acheteur", async () => {
    const scene = await wishScene(2);
    const [a, b] = two(scene.ticketIds);
    await scene.refund([a]);
    await scene.ask(b);

    const view = await scene.preview();

    expect(view).toMatchObject({
      purchaseId: scene.purchaseId,
      state: "paid",
      cardAccount: "lfc-stripe",
      refundable: true,
      rendersRemainder: false,
    });
    expect(view.tickets).toEqual([
      expect.objectContaining({ id: a, priceCents: 1500, block: "refunded", pendingWish: false }),
      expect.objectContaining({ id: b, priceCents: 1500, block: null, pendingWish: true }),
    ]);
  });

  it("une commande rendue en entier ne se rembourse plus", async () => {
    const scene = await wishScene(2);
    await scene.refund(scene.ticketIds);
    expect((await scene.preview()).refundable).toBe(false);
  });

  it("une commande inconnue, ou hors du mur, répond comme inconnue", async () => {
    const scene = await wishScene(2, { companies: ["isere"] });
    await expect(scene.preview()).rejects.toThrow(TeamPurchaseNotFoundError);
    await expect(scene.preview("inconnue")).rejects.toThrow(TeamPurchaseNotFoundError);
  });
});
