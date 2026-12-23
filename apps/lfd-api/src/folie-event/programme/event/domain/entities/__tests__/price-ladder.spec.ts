import { instantToLocal } from "@lfd/contracts";

import { InvalidPriceStepError } from "../../errors/pricing-errors.js";
import {
  priceAt,
  priceSlices,
  seatsLeftAtPrice,
  stepsFrom,
  type PriceLadder,
  type PriceStep,
} from "../price-ladder.js";

// Les dates ne se comparent qu'entre elles et à NOW, passé en argument : aucune horloge.
const NOW = new Date("2026-06-01T10:00:00.000Z");
const HOUR = 60 * 60 * 1000;
const at = (hours: number) => new Date(NOW.getTime() + hours * HOUR);

const rank = (id: string, fromRank: number, priceCents: number): PriceStep => ({
  id,
  fromRank,
  fromAt: null,
  priceCents,
  manualBy: null,
});
const dated = (id: string, fromAt: Date, priceCents: number, manualBy: string | null = null) => ({
  id,
  fromRank: null,
  fromAt,
  priceCents,
  manualBy,
});

/** 15 € pour les 100 premiers, puis 20 €, et 25 € dans deux jours. */
const LADDER: PriceLadder = {
  basePriceCents: 1500,
  steps: [rank("s1", 101, 2000), dated("s2", at(48), 2500)],
};

describe("priceAt — le prix de la place de rang N, à un instant donné", () => {
  it("rend le prix de départ avant toute marche", () => {
    expect(priceAt(LADDER, 1, NOW)).toEqual({ priceCents: 1500, rule: "base" });
    expect(priceAt(LADDER, 100, NOW)).toEqual({ priceCents: 1500, rule: "base" });
  });

  it("monte au seuil de la marche, place comprise", () => {
    expect(priceAt(LADDER, 101, NOW)).toEqual({ priceCents: 2000, rule: "step:s1" });
  });

  it("monte à la date de la marche, au premier des deux", () => {
    expect(priceAt(LADDER, 1, at(48))).toEqual({ priceCents: 2500, rule: "step:s2" });
    expect(priceAt(LADDER, 150, at(47))).toEqual({ priceCents: 2000, rule: "step:s1" });
  });

  it("donne la main au dernier changement à la main, daté et signé", () => {
    const ladder = { ...LADDER, steps: [...LADDER.steps, dated("m1", at(-1), 1200, "marie")] };
    expect(priceAt(ladder, 150, NOW)).toEqual({ priceCents: 1200, rule: "manual:m1" });
    expect(priceAt(ladder, 150, at(-2)).rule).toBe("step:s1");
  });

  it("ne dépend que du rang et de l'instant : la même place a le même prix pour tous", () => {
    expect(priceAt(LADDER, 42, NOW)).toEqual(priceAt(LADDER, 42, NOW));
  });
});

describe("priceSlices — une prise à cheval sur une marche", () => {
  it("paie les places d'avant la marche au prix bas, les suivantes au prix haut", () => {
    expect(priceSlices(LADDER, 98, 4, NOW)).toEqual([
      { count: 2, priceCents: 1500, rule: "base" },
      { count: 2, priceCents: 2000, rule: "step:s1" },
    ]);
  });

  it("lit le rang après le cliquet : 100 places déjà payées, la prise part du prix haut", () => {
    expect(priceSlices(LADDER, 100, 3, NOW)).toEqual([
      { count: 3, priceCents: 2000, rule: "step:s1" },
    ]);
  });

  it("ne rend rien pour une prise vide", () => {
    expect(priceSlices(LADDER, 0, 0, NOW)).toEqual([]);
  });
});

describe("stepsFrom — l'échelle saisie par l'équipe", () => {
  const BOUNDS = { name: "Plein", floorCents: 1000, ceilingCents: 3000, basePriceCents: 1500 };
  let n = 0;
  const nextId = () => `n${String((n += 1))}`;

  it("garde l'identifiant d'une marche renvoyée et en donne un aux neuves", () => {
    const steps = stepsFrom(
      BOUNDS,
      [rank("s1", 101, 2000)],
      [
        { id: "s1", fromRank: 201, fromAt: null, priceCents: 2200 },
        { fromRank: null, fromAt: instantToLocal(at(24)), priceCents: 2500 },
      ],
      null,
      nextId,
    );
    expect(steps.map(({ id }) => id)).toEqual(["s1", expect.stringMatching(/^n/u)]);
    expect(steps[1]?.fromAt).toEqual(at(24));
  });

  it("refuse une marche sous le plancher ou au-dessus du plafond", () => {
    const step = { fromRank: 50, fromAt: null, priceCents: 900 };
    expect(() => stepsFrom(BOUNDS, [], [step], null, nextId)).toThrow(InvalidPriceStepError);
    expect(() => stepsFrom(BOUNDS, [], [{ ...step, priceCents: 3001 }], null, nextId)).toThrow(
      /sort des bornes/u,
    );
  });

  it("refuse une marche qui n'a ni seuil ni date, ou les deux", () => {
    const both = { fromRank: 5, fromAt: instantToLocal(at(1)), priceCents: 2000 };
    expect(() => stepsFrom(BOUNDS, [], [both], null, nextId)).toThrow(/l'un des deux/u);
    const none = { fromRank: null, fromAt: null, priceCents: 2000 };
    expect(() => stepsFrom(BOUNDS, [], [none], null, nextId)).toThrow(InvalidPriceStepError);
  });

  it("refuse une échelle sur un tarif gratuit", () => {
    const free = { ...BOUNDS, floorCents: null, basePriceCents: 0 };
    const step = { fromRank: 5, fromAt: null, priceCents: 500 };
    expect(() => stepsFrom(free, [], [step], null, nextId)).toThrow(/tarif gratuit/u);
  });

  it("un prix à la main, daté de maintenant, remplace celui d'avant", () => {
    const held = [rank("s1", 101, 2000), dated("m1", at(-5), 1800, "marie")];
    const manual = { priceCents: 1700, by: "paul", at: NOW };
    const steps = stepsFrom(BOUNDS, held, [], manual, nextId);
    expect(steps.map(({ priceCents, manualBy }) => [priceCents, manualBy])).toEqual([
      [1700, "paul"],
    ]);
    expect(steps[0]?.fromAt).toBe(NOW);
  });

  it("n'empile pas le même prix à la main rejoué", () => {
    const held = [dated("m1", at(-5), 1700, "paul")];
    const manual = { priceCents: 1700, by: "paul", at: NOW };
    expect(stepsFrom(BOUNDS, held, [], manual, nextId)).toEqual(held);
  });

  it("refuse un prix à la main hors des bornes", () => {
    const manual = { priceCents: 500, by: "paul", at: NOW };
    expect(() => stepsFrom(BOUNDS, [], [], manual, nextId)).toThrow(InvalidPriceStepError);
  });
});

describe("seatsLeftAtPrice — les places qui partent encore au prix affiché", () => {
  const ladder = (...steps: PriceStep[]): PriceLadder => ({ basePriceCents: 1000, steps });

  it("compte jusqu'à la marche suivante, celle qu'on va prendre comprise", () => {
    const early = ladder(rank("a", 101, 2000), rank("b", 201, 3000));
    expect(seatsLeftAtPrice(early, 0, NOW)).toBe(100);
    expect(seatsLeftAtPrice(early, 99, NOW)).toBe(1);
    expect(seatsLeftAtPrice(early, 100, NOW)).toBe(100);
    expect(seatsLeftAtPrice(early, 200, NOW)).toBeNull();
  });

  it("dit la même chose que la garde qui facture", () => {
    const early = ladder(rank("a", 5, 2000), rank("b", 9, 3000));
    for (let after = 0; after < 12; after += 1) {
      const [first] = priceSlices(early, after, 40, NOW);
      const left = seatsLeftAtPrice(early, after, NOW);
      expect(left ?? 40).toBe(first?.count);
      expect(first?.priceCents).toBe(priceAt(early, after + 1, NOW).priceCents);
    }
  });

  it("ignore une marche qu'un prix à la main recouvre, ou qui garde le même prix", () => {
    expect(
      seatsLeftAtPrice(ladder(rank("a", 5, 2000), dated("m", at(-1), 1500, "p")), 0, NOW),
    ).toBeNull();
    expect(seatsLeftAtPrice(ladder(rank("a", 5, 1000), rank("b", 9, 3000)), 0, NOW)).toBe(8);
  });
});
