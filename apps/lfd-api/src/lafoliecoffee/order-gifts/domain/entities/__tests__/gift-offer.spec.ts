import {
  GiftMaximumBelowEngagedError,
  GiftOfferAlreadyPausedError,
  GiftOfferArchivedError,
  GiftOfferEngagedError,
  GiftOfferNotPausedError,
  GiftOrderLimitBelowEngagedError,
  InvalidGiftAudienceError,
  InvalidGiftLimitError,
  InvalidGiftReferenceError,
  InvalidGiftRuleError,
  InvalidGiftWindowError,
} from "../../errors/gift-offer-errors.js";
import { GiftOffer, NOTHING_ENGAGED, type GiftOfferTermsInput } from "../gift-offer.js";
import {
  AFTER,
  BEFORE,
  BREAD,
  CIDER,
  engaged,
  GALETTE,
  giftOffer,
  line,
  NOW,
  terms,
} from "./gift-offer.fixture.js";

const ELIGIBLE = [GALETTE, "GAL-2"];

describe("GiftOffer — la création", () => {
  it.each<[string, Partial<GiftOfferTermsInput>, new (...args: never[]) => Error]>([
    ["un article vide", { itemSku: " " }, InvalidGiftReferenceError],
    ["une opération vide", { operationKey: "" }, InvalidGiftReferenceError],
    ["une règle inconnue", { rule: "per_kilo" }, InvalidGiftRuleError],
    ["un seuil nul", { orderLimit: 0 }, InvalidGiftLimitError],
    ["un maximum nul", { maxGifts: 0 }, InvalidGiftLimitError],
    ["un maximum fractionnaire", { maxGifts: 1.5 }, InvalidGiftLimitError],
    ["une clientèle inconnue", { audience: "vip" }, InvalidGiftAudienceError],
    ["une fin égale au début", { endsAt: BEFORE }, InvalidGiftWindowError],
  ])("refuse %s", (_label, over, error) => {
    expect(() => giftOffer(over)).toThrow(error);
  });
});

describe("GiftOffer — ouverte à qui, et quand", () => {
  it("début compris, fin exclue", () => {
    const offer = giftOffer({ endsAt: AFTER });

    expect(offer.isOpenTo("public", BEFORE)).toBe(true);
    expect(offer.isOpenTo("public", new Date(BEFORE.getTime() - 1))).toBe(false);
    expect(offer.isOpenTo("public", AFTER)).toBe(false);
  });

  it("à sa clientèle seulement ; `both` sert les deux", () => {
    expect(giftOffer({ audience: "public" }).isOpenTo("pro", NOW)).toBe(false);
    expect(giftOffer({ audience: "pro" }).isOpenTo("public", NOW)).toBe(false);
    for (const clientele of ["pro", "public"] as const) {
      expect(giftOffer({ audience: "both" }).isOpenTo(clientele, NOW)).toBe(true);
    }
  });
});

describe("GiftOffer — ce qu'un panier reçoit", () => {
  const basket = [line(GALETTE, 2), line("GAL-2", 1), line(BREAD, 4)];

  it("une pièce par article éligible, ou une par commande", () => {
    expect(giftOffer().quantityFor(basket, ELIGIBLE, NOTHING_ENGAGED)).toBe(3);
    expect(giftOffer({ rule: "per_order" }).quantityFor(basket, ELIGIBLE, NOTHING_ENGAGED)).toBe(1);
  });

  it("un article au poids compte pour un, pas pour ses grammes", () => {
    const weighed = [line(GALETTE, 1500, "weight")];

    expect(giftOffer().quantityFor(weighed, ELIGIBLE, NOTHING_ENGAGED)).toBe(1);
  });

  it("rien sans article éligible : l'article offert, payé, n'y donne pas droit", () => {
    expect(giftOffer().quantityFor([line(BREAD, 1)], ELIGIBLE, NOTHING_ENGAGED)).toBe(0);
    expect(giftOffer().quantityFor([line(CIDER, 4)], ELIGIBLE, NOTHING_ENGAGED)).toBe(0);
  });

  it("l'article offert, payé dans le même panier, n'en retire rien", () => {
    const wanted = giftOffer().quantityFor(basket, ELIGIBLE, NOTHING_ENGAGED);
    expect(giftOffer().quantityFor([...basket, line(CIDER, 2)], ELIGIBLE, NOTHING_ENGAGED)).toBe(
      wanted,
    );
  });

  it("rien une fois le seuil atteint ; il compte des commandes, pas des pièces", () => {
    expect(giftOffer().quantityFor(basket, ELIGIBLE, engaged(1, 40))).toBe(3);
    expect(giftOffer().quantityFor(basket, ELIGIBLE, engaged(2, 2))).toBe(0);
  });

  it("ce qui reste du maximum, puis plus rien", () => {
    const offer = giftOffer({ maxGifts: 4 });

    expect(offer.quantityFor(basket, ELIGIBLE, engaged(1, 2))).toBe(2);
    expect(offer.quantityFor(basket, ELIGIBLE, engaged(1, 4))).toBe(0);
    expect(offer.isExhausted(engaged(1, 4))).toBe(true);
  });
});

describe("GiftOffer.covers — à l'écriture", () => {
  it("refuse le seuil atteint, le maximum dépassé, et une offre qui ne court plus", () => {
    const offer = giftOffer({ maxGifts: 4 });
    expect(offer.covers(3, engaged(1, 1), NOW)).toBe(true);
    expect(offer.covers(3, engaged(1, 2), NOW)).toBe(false);
    expect(offer.covers(1, engaged(2, 2), NOW)).toBe(false);
    offer.pause(NOW);
    expect(offer.covers(1, NOTHING_ENGAGED, NOW)).toBe(false);
  });
});

describe("GiftOffer.revisedQuantity (C8)", () => {
  const revised = (offer: GiftOffer, after: number, counted = engaged(1, 3)) =>
    offer.revisedQuantity(
      { current: 3, before: [line(GALETTE, 3)], after: after === 0 ? [] : [line(GALETTE, after)] },
      ELIGIBLE,
      counted,
    );

  it("suit les galettes, en plus comme en moins, jusqu'à zéro", () => {
    expect([5, 2, 0].map((after) => revised(giftOffer(), after))).toEqual([5, 2, 0]);
  });

  it("ne lit ni le seuil, ni la pause : la place est prise", () => {
    const paused = giftOffer({ orderLimit: 1 });
    paused.pause(NOW);

    expect(revised(paused, 5)).toBe(5);
  });

  it("une hausse s'arrête à ce qui reste du maximum", () => {
    expect(revised(giftOffer({ maxGifts: 10 }), 9, engaged(4, 8))).toBe(5);
    expect(revised(giftOffer({ maxGifts: 10 }), 9, engaged(4, 10))).toBe(3);
  });

  it("le même nombre d'articles éligibles garde le cadeau, même si la sélection a changé", () => {
    expect(revised(giftOffer(), 3)).toBe(3);
    const offer = giftOffer();
    const before = [line("GAL-9", 3)];
    expect(offer.revisedQuantity({ current: 3, before, after: before }, [], engaged(1))).toBe(3);
  });

  it("par commande : une, tant qu'il reste un article éligible", () => {
    const offer = giftOffer({ rule: "per_order" });
    const from = (after: ReturnType<typeof line>[]) =>
      offer.revisedQuantity(
        { current: 1, before: [line(GALETTE, 3)], after },
        ELIGIBLE,
        engaged(1),
      );

    expect(from([line(GALETTE, 1)])).toBe(1);
    expect(from([line(BREAD, 1)])).toBe(0);
  });
});

describe("GiftOffer — la vie de l'offre", () => {
  it("ne descend ni le seuil ni le maximum sous l'engagé", () => {
    const offer = giftOffer({ orderLimit: 10 });
    offer.revise(terms({ orderLimit: 4, maxGifts: 9 }), engaged(4, 9));

    expect(() => {
      offer.revise(terms({ orderLimit: 3 }), engaged(4, 9));
    }).toThrow(GiftOrderLimitBelowEngagedError);
    expect(() => {
      offer.revise(terms({ orderLimit: 4, maxGifts: 8 }), engaged(4, 9));
    }).toThrow(GiftMaximumBelowEngagedError);
    expect(offer.snapshot()).toMatchObject({ orderLimit: 4, maxGifts: 9 });
  });

  it("fige l'article et la règle dès la première commande", () => {
    const offer = giftOffer();
    offer.revise(terms({ itemSku: "JUS-1" }), NOTHING_ENGAGED);

    for (const change of [{ itemSku: CIDER }, { itemSku: "JUS-1", rule: "per_order" }]) {
      expect(() => {
        offer.revise(terms(change), engaged(1));
      }).toThrow(GiftOfferEngagedError);
    }
  });

  it("se suspend et se reprend, une fois chacun", () => {
    const offer = giftOffer();
    expect(() => {
      offer.resume();
    }).toThrow(GiftOfferNotPausedError);
    offer.pause(NOW);
    expect(() => {
      offer.pause(NOW);
    }).toThrow(GiftOfferAlreadyPausedError);
    offer.resume();
    expect(offer.isOpenTo("public", NOW)).toBe(true);
  });

  it("archivée, elle refuse tout geste", () => {
    const offer = giftOffer();
    offer.archive(NOW);

    for (const gesture of [
      () => {
        offer.revise(terms(), NOTHING_ENGAGED);
      },
      () => {
        offer.pause(NOW);
      },
      () => {
        offer.resume();
      },
      () => {
        offer.archive(NOW);
      },
    ]) {
      expect(gesture).toThrow(GiftOfferArchivedError);
    }
  });

  it("se relit telle qu'elle a été écrite", () => {
    const offer = giftOffer({ endsAt: AFTER, maxGifts: 7 });
    offer.pause(NOW);

    expect(GiftOffer.reconstitute(offer.snapshot()).snapshot()).toEqual(offer.snapshot());
  });
});
