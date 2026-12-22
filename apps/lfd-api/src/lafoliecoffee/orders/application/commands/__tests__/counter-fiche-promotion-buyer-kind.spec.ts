import { PlaceOfferedParticularOrderCommand } from "../place-offered-particular-order.command.js";
import { PlaceParticularOrderAtCounterCommand } from "../place-particular-order-at-counter.command.js";
import { counterFichePromotionBuyer } from "../../services/__tests__/counter-fiche-promotion-buyer.doubles.js";
import { PARTICULAR, STAFF, counterPayload, counterScene } from "./counter-particular-scene.js";

/**
 * **Le public des promotions figé à la saisie d'une fiche**
 * (`plan-fiche-comptoir-et-promotions.md`, § 3, § 7) : la porte reste
 * `registered` pour toute saisie de l'équipe ; le public suit la fiche —
 * compte connectable, ou réglage des fiches du comptoir.
 */

const KEY = "3f2504e0-4f89-41d3-9a0c-0305e82c3311";

describe("la commande notée au comptoir fige le public des promotions", () => {
  it.each([
    ["registered", "registered"],
    ["guest", "guest"],
    ["none", "unknown"],
  ] as const)(
    "fiche sans compte, réglage « %s » : public %s, porte inchangée",
    async (audience, expected) => {
      const { handler, placed } = counterScene(counterFichePromotionBuyer({ audience }));

      await handler.execute(new PlaceParticularOrderAtCounterCommand(STAFF, counterPayload(), KEY));

      expect(placed[0]).toMatchObject({ buyerKind: "registered", promotionBuyerKind: expected });
    },
  );

  it("une fiche avec compte reste une inscrite, même sous « ni l'un ni l'autre »", async () => {
    const { handler, placed } = counterScene(
      counterFichePromotionBuyer({ withLogin: [PARTICULAR], audience: "none" }),
    );

    await handler.execute(new PlaceParticularOrderAtCounterCommand(STAFF, counterPayload(), KEY));

    expect(placed[0]).toMatchObject({ buyerKind: "registered", promotionBuyerKind: "registered" });
  });
});

describe("la commande offerte à une fiche suit la même règle (S4)", () => {
  it("fiche sans compte, réglage « invités » : public guest", async () => {
    const { offerer, placed } = counterScene(counterFichePromotionBuyer({ audience: "guest" }));

    await offerer.execute(
      new PlaceOfferedParticularOrderCommand(
        STAFF,
        {
          ...counterPayload(),
          offer: { nature: "event", note: "Dégustation", notifyCustomer: false },
          expectedTotalCents: 0,
        },
        KEY,
        true,
      ),
    );

    expect(placed[0]).toMatchObject({ buyerKind: "registered", promotionBuyerKind: "guest" });
  });
});
