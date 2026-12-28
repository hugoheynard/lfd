import { promoCodeLookup, promoCodeText } from "../promo-code-text.js";
import { PromoCode, type PromoTermsInput } from "../promo-code.js";
import {
  InvalidPromoCodeError,
  PromoCodeArchivedError,
  PromoCodeMakesFreeError,
  PromoCodeMaxBelowUsedError,
  PromoCodeNotValidError,
} from "../promo-errors.js";

// Les dates ne se comparent qu'entre elles et à l'instant donné aux méthodes.
const T0 = new Date("2026-05-01T10:00:00.000Z");
const HOUR = 3_600_000;
const at = (hours: number) => new Date(T0.getTime() + hours * HOUR);

const TERMS: PromoTermsInput = {
  percentOff: 20,
  amountOffCents: null,
  ticketTypeIds: ["t2", "t1", "t1"],
  maxUses: 10,
  validFrom: at(1),
  validUntil: at(5),
};

function target(id: string, lowestPriceCents: number, floorCents: number | null = null) {
  return { id, name: id.toUpperCase(), lowestPriceCents, floorCents };
}

function declared(terms: Partial<PromoTermsInput> = {}, code = "  noel-25 ") {
  return PromoCode.declare({
    id: "pc1",
    legalEntityId: "arcs",
    eventId: "e1",
    code,
    terms: { ...TERMS, ...terms },
    eventTicketTypes: [target("t1", 1500), target("t2", 2000), target("t3", 0)],
    staffUserId: "staff",
    at: T0,
  });
}

describe("Les lettres d'un code — insensibles à la casse", () => {
  it("se rangent sans espaces autour, en majuscules", () => {
    expect(promoCodeText("  noel-25 ")).toBe("NOEL-25");
    expect(promoCodeText("Noel_25")).toBe(promoCodeText("NOEL_25"));
    expect(promoCodeLookup("noel-25")).toBe("NOEL-25");
  });

  it.each(["ab", "no el", "-NOEL", "NOËL", "x".repeat(33)])("refusent « %s »", (raw) => {
    expect(() => promoCodeText(raw)).toThrow(InvalidPromoCodeError);
    expect(promoCodeLookup(raw)).toBeNull();
  });
});

describe("PromoCode.declare", () => {
  it("range les lettres, les tarifs sans doublon, et part de zéro utilisation", () => {
    expect(declared().snapshot()).toMatchObject({
      code: "NOEL-25",
      discount: { kind: "percent", percent: 20 },
      ticketTypeIds: ["t1", "t2"],
      maxUses: 10,
      used: 0,
      overused: 0,
      archivedAt: null,
    });
  });

  it("refuse un code sans tarif, un tarif d'un autre événement, un maximum nul, une fenêtre à l'envers", () => {
    expect(() => declared({ ticketTypeIds: [] })).toThrow(InvalidPromoCodeError);
    expect(() => declared({ ticketTypeIds: ["autre"] })).toThrow(InvalidPromoCodeError);
    expect(() => declared({ maxUses: 0 })).toThrow(InvalidPromoCodeError);
    expect(() => declared({ validFrom: at(5), validUntil: at(5) })).toThrow(InvalidPromoCodeError);
    expect(() => declared({ percentOff: 20, amountOffCents: 100 })).toThrow(InvalidPromoCodeError);
  });
});

describe("PromoCode — la fenêtre de validité", () => {
  it("se pose dans sa fenêtre, début compris, fin exclue", () => {
    const code = declared();
    expect(() => code.termsForUseAt(at(0.5))).toThrow(PromoCodeNotValidError);
    expect(code.termsForUseAt(at(1))).toEqual({
      promoCodeId: "pc1",
      code: "NOEL-25",
      discount: { kind: "percent", percent: 20 },
      ticketTypeIds: ["t1", "t2"],
    });
    expect(() => code.termsForUseAt(at(5))).toThrow(PromoCodeNotValidError);
  });

  it("sans fenêtre, se pose toujours ; archivé, plus jamais", () => {
    const code = declared({ validFrom: null, validUntil: null });
    expect(() => code.termsForUseAt(at(1000))).not.toThrow();
    expect(code.archive("staff", at(2))).toBe(true);
    expect(code.archive("staff", at(3))).toBe(false);
    expect(() => code.termsForUseAt(at(2))).toThrow(PromoCodeNotValidError);
  });
});

describe("PromoCode.revise", () => {
  it("change les réglages, et ne fait rien rejoué à l'identique", () => {
    const code = declared();
    expect(
      code.revise({ ...TERMS, percentOff: null, amountOffCents: 500 }, [
        target("t1", 1500),
        target("t2", 2000),
      ]),
    ).toBe(true);
    expect(code.snapshot().discount).toEqual({ kind: "amount", cents: 500 });
    expect(
      code.revise({ ...TERMS, percentOff: null, amountOffCents: 500 }, [
        target("t1", 1500),
        target("t2", 2000),
      ]),
    ).toBe(false);
  });

  it("refuse un maximum sous les utilisations déjà prises", () => {
    const code = PromoCode.restore({ ...declared().snapshot(), used: 4 });
    expect(() =>
      code.revise({ ...TERMS, maxUses: 3 }, [target("t1", 1500), target("t2", 2000)]),
    ).toThrow(PromoCodeMaxBelowUsedError);
    expect(code.revise({ ...TERMS, maxUses: 4 }, [target("t1", 1500), target("t2", 2000)])).toBe(
      true,
    );
  });

  it("refuse de modifier un code archivé", () => {
    const code = declared();
    code.archive("staff", at(2));
    expect(() =>
      code.revise({ ...TERMS, maxUses: 20 }, [target("t1", 1500), target("t2", 2000)]),
    ).toThrow(PromoCodeArchivedError);
  });
});

describe("Un code ne rend aucun billet payant gratuit (plan-e4, § 13 — q9)", () => {
  it("refuse 100 %", () => {
    expect(() => declared({ percentOff: 100 })).toThrow(InvalidPromoCodeError);
  });

  it("refuse une remise qui atteint ou dépasse le prix le plus bas d'un tarif visé sans plancher", () => {
    expect(() => declared({ percentOff: null, amountOffCents: 1500 })).toThrow(
      PromoCodeMakesFreeError,
    );
    expect(() => declared({ percentOff: null, amountOffCents: 1500 })).toThrow(
      /rendrait gratuit « T1 ».*offrez le billet/,
    );
    expect(() => declared({ percentOff: null, amountOffCents: 1499 })).not.toThrow();
  });

  it("un plancher garde le tarif payant : la remise y est ramenée", () => {
    expect(() =>
      PromoCode.declare({
        id: "pc1",
        legalEntityId: "arcs",
        eventId: "e1",
        code: "GROS",
        terms: { ...TERMS, ticketTypeIds: ["t1"], percentOff: null, amountOffCents: 9000 },
        eventTicketTypes: [target("t1", 1500, 500)],
        staffUserId: "staff",
        at: T0,
      }),
    ).not.toThrow();
  });

  it("un tarif gratuit visé (caché, ouvert par le code) n'est pas « rendu gratuit »", () => {
    expect(() =>
      declared({ ticketTypeIds: ["t3"], percentOff: null, amountOffCents: 9000 }),
    ).not.toThrow();
  });

  it("se juge aussi à la modification", () => {
    const code = declared();
    expect(() =>
      code.revise({ ...TERMS, percentOff: null, amountOffCents: 2000 }, [
        target("t1", 1500),
        target("t2", 2000),
      ]),
    ).toThrow(PromoCodeMakesFreeError);
  });
});
