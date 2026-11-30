import {
  DeliveredSupplementRefusedError,
  DeliveredSupplementSeenChangedError,
} from "../../../domain/errors/delivered-supplement-errors.js";
import { supplementOutcomeOf } from "../../../domain/services/supplement-outcome.js";
import {
  HANDED_OVER_AT,
  ORIGIN_LINE,
  originRecord,
  PLACED_AT,
  RECEIVED_ON,
  supplementDesk,
} from "../../__tests__/supplement-doubles.js";
import { DeliveredSupplementPlacingService } from "../delivered-supplement-placing.service.js";

/**
 * **Les deux moitiés du complément, sous le verrou de l'appelant**
 * (`le-pointage-et-les-rattrapages.md`, partie 7) : ce que le remplacement
 * d'un article appelle dans SON unité. Les règles du complément, sans verrou
 * ni intention à elles.
 */

const LINES = [{ sku: "CRO", quantity: 2 }] as const;

const BAGUETTE_FOR_CROISSANT = {
  replaced: { sku: "BAG", quantity: 2, saleUnit: "piece" as const },
  replacement: { sku: "CRO", quantity: 2, saleUnit: "piece" as const },
};

const SUBSTITUTION = {
  pairs: [BAGUETTE_FOR_CROISSANT],
  correctionId: "cor_1",
  ceilingCents: 40,
  pricing: "as_ordered" as const,
};

function harness() {
  const scene = supplementDesk();
  return { ...scene, placing: new DeliveredSupplementPlacingService(scene.judge, scene.writing) };
}

describe("DeliveredSupplementPlacing — tarifer, puis préparer sous le verrou", () => {
  it("🔴 tarife à la passation de l'origine, puis relit l'origine sans rien écrire", async () => {
    const h = harness();

    const quote = await h.placing.quote("ord_origin", LINES, "staff_constat");
    const prepared = await h.placing.prepareLocked(quote);

    expect(h.pricer.asks[0]?.origin.placedAt).toBe(PLACED_AT);
    expect(prepared).toMatchObject({
      record: { orderId: "ord_origin", orderNumber: "ORD-142", placedAt: PLACED_AT },
      handedOverAt: HANDED_OVER_AT,
      receivedOn: RECEIVED_ON,
      draft: { placedByStaffId: "staff_constat", pricing: quote.pricing },
    });
    expect(h.steps.seen).toEqual(["origin", "origin"]);
    expect(h.orders.placed).toEqual([]);
  });

  it("une origine changée entre le chiffrage et le verrou refuse", async () => {
    const h = harness();
    h.origins.answers.push(originRecord(), originRecord({ placedAt: new Date(0) }));

    const quote = await h.placing.quote("ord_origin", LINES, "staff_constat");

    await expect(h.placing.prepareLocked(quote)).rejects.toBeInstanceOf(
      DeliveredSupplementSeenChangedError,
    );
  });

  it("un article déjà sur l'origine à un autre taux refuse, comme pour le complément", async () => {
    const h = harness();
    h.pricer.lines = [{ ...ORIGIN_LINE, quantity: 2, vatRate: 10 }];

    const quote = await h.placing.quote("ord_origin", LINES, "staff_constat");

    await expect(h.placing.prepareLocked(quote)).rejects.toBeInstanceOf(
      DeliveredSupplementRefusedError,
    );
  });
});

describe("DeliveredSupplementPlacing — écrire un remplacement", () => {
  it("🔴 lie le complément juste après la commande, avant son bon né remis, et le dit au journal", async () => {
    const h = harness();
    const quote = await h.placing.quote("ord_origin", LINES, "staff_constat");
    const prepared = await h.placing.prepareLocked(quote);
    const outcome = supplementOutcomeOf(prepared.origin, prepared.draft);
    h.steps.seen.length = 0;

    const placed = await h.placing.placeLocked(prepared, outcome, {
      staffUserId: "staff_constat",
      proposalId: "prop_1",
      reasonCode: "substitution_not_declared",
      reason: "Article remplacé non saisi",
      substitution: SUBSTITUTION,
    });

    expect(placed).toEqual({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
    expect(h.steps.seen).toEqual(["place", "link", "fulfilled", "note:ord_supplement"]);
    expect(h.links.added[0]?.state).toMatchObject({
      kind: "substitution",
      originOrderId: "ord_origin",
      substitution: { pairs: [BAGUETTE_FOR_CROISSANT], correctionId: "cor_1" },
    });
    expect(h.events.traced.map((event) => event.journalFact().payload)).toEqual([
      expect.objectContaining({
        kind: "substitution",
        replaced: { sku: "BAG", quantity: 2, saleUnit: "piece" },
        pairs: [BAGUETTE_FOR_CROISSANT],
        correctionId: "cor_1",
        ceilingCents: 40,
        pricing: "as_ordered",
        reasonCode: "substitution_not_declared",
      }),
    ]);
  });
});
