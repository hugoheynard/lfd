import {
  bread,
  SUPPLEMENT_ORIGIN,
  supplementDraft,
} from "../../../../orders/domain/entities/__tests__/supplement-origin.fixture.js";
import type { OrderLineInput } from "../../../../orders/domain/value-objects/order-line.js";
import { supplementOutcomeOf } from "../../../../orders/supplement/domain/services/supplement-outcome.js";
import {
  OfferedReplacementUnattachedError,
  SubstitutionRefusedError,
} from "../../errors/substitution-errors.js";
import { offeredPiecesOf, withOfferedReplacements } from "../offered-replacements.js";
import type { SubstitutedLine } from "../substitution-lines.js";

/** `documentation/promotions/plan-une-seule-bouteille.md`, « Le remplaçant d'une pièce offerte ». */

const ORIGIN = { ...SUPPLEMENT_ORIGIN, giftOfferId: "offer_1" };
const REPLACEMENT = bread(1).sku;

function replaced(paid: number, offered: number): SubstitutedLine {
  return {
    replaced: {
      sku: "CID",
      productName: "Cidre doux",
      quantity: paid + offered,
      saleUnit: "piece",
      vatRate: 20,
      ...(offered === 0 ? {} : { offered }),
    },
    replacementSku: REPLACEMENT,
  };
}

function cut(line: SubstitutedLine, asked: OrderLineInput, origin = ORIGIN) {
  const supplement = { origin, draft: supplementDraft([asked]) };
  return { supplement, ...withOfferedReplacements("ORD-548", [line], supplement) };
}

describe("offeredPiecesOf", () => {
  it.each([
    // [payées, offertes, remplaçantes, offertes parmi elles]
    [0, 3, 2, 2],
    [1, 2, 4, 2],
    [1, 2, 3, 2],
    [2, 3, 2, 0],
    [2, 3, 1, 0],
    [2, 3, 4, 2],
    [0, 3, 5, 3],
    [2, 0, 5, 0],
  ])("%i payées et %i offertes, remplacées par %i : %i offertes", (paid, offered, by, given) => {
    expect(offeredPiecesOf({ quantity: paid + offered, offered }, by)).toBe(given);
  });
});

describe("withOfferedReplacements", () => {
  it("1 payée et 2 offertes par 4 : 2 se facturent, 2 sont le cadeau, sous l'offre d'origine", () => {
    const { origin, draft } = cut(replaced(1, 2), bread(4));

    expect(draft.pricing.context.lines.map((line) => line.quantity)).toEqual([2]);
    expect(draft.gift).toMatchObject({
      offerId: "offer_1",
      sku: REPLACEMENT,
      quantity: 2,
      apart: true,
      value: { millicents: 200_000, ttcCents: null },
    });
    const outcome = supplementOutcomeOf(origin, draft);
    expect(outcome.lines.map((line) => [line.quantity, line.lineTotalCents, line.gift])).toEqual([
      [2, 400, undefined],
      [2, 0, true],
    ]);
    expect(outcome.seen).toMatchObject({
      totalHtCents: 400,
      unitPrices: [{ sku: REPLACEMENT, unitPriceMillicents: 200_000 }],
    });
  });

  it("🔴 3 offertes par 2 : un complément sans ligne payée, à 0 €, au compte", () => {
    const { origin, draft } = cut(replaced(0, 3), bread(2));

    const outcome = supplementOutcomeOf(origin, draft);

    expect(outcome.order.settlementRegime).toBe("account");
    expect(outcome.order.toPersistence()).toMatchObject({
      totalCents: 0,
      lines: [],
      gift: { sku: REPLACEMENT, quantity: 2 },
    });
    expect(outcome.seen).toEqual({
      totalHtCents: 0,
      totalCents: 0,
      unitPrices: [{ sku: REPLACEMENT, unitPriceMillicents: 0 }],
    });
  });

  it("rien d'offert : le complément est rendu tel quel", () => {
    const supplement = { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft([bread(2)]) };
    expect(withOfferedReplacements("ORD-548", [replaced(2, 0)], supplement)).toBe(supplement);
  });

  it("refuse un remplaçant au poids, et une origine sans offre", () => {
    const byWeight = { ...bread(500), saleUnit: "weight" as const };
    expect(() => cut(replaced(0, 3), byWeight)).toThrow(SubstitutionRefusedError);
    const supplement = { origin: SUPPLEMENT_ORIGIN, draft: supplementDraft([bread(2)]) };
    expect(() => withOfferedReplacements("ORD-548", [replaced(0, 3)], supplement)).toThrow(
      OfferedReplacementUnattachedError,
    );
  });
});
