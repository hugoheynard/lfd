import { input } from "../../../revision/domain/entities/__tests__/revisable-order.fixture.js";
import { Order } from "../order.js";
import { supplementDraftOf } from "../order-supplement.js";
import { bread, SUPPLEMENT_ORIGIN, supplementDraft } from "./supplement-origin.fixture.js";

describe("Order — le public des promotions, figé à côté de la porte", () => {
  it("écrit le public établi par la saisie, sans toucher à la porte", () => {
    const order = Order.draft({ ...input(), promotionBuyerKind: "guest" });
    order.deferPayment();

    expect(order.toPersistence()).toMatchObject({
      buyerKind: "registered",
      promotionBuyerKind: "guest",
    });
  });

  it("écrit NULL quand la saisie n'en a pas établi : la commande se lit avec sa porte", () => {
    const order = Order.draft(input());
    order.deferPayment();

    expect(order.toPersistence().promotionBuyerKind).toBeNull();
  });

  it("le complément recopie le public de son origine, jamais un réglage du jour", () => {
    const draft = supplementDraftOf(supplementDraft([bread(1)]), {
      ...SUPPLEMENT_ORIGIN,
      promotionBuyerKind: "unknown",
    });

    expect(draft).toMatchObject({ buyerKind: "registered", promotionBuyerKind: "unknown" });
  });

  it("le complément d'une commande sans public établi garde la colonne nulle", () => {
    const draft = supplementDraftOf(supplementDraft([bread(1)]), SUPPLEMENT_ORIGIN);

    expect(draft).not.toHaveProperty("promotionBuyerKind");
  });
});
