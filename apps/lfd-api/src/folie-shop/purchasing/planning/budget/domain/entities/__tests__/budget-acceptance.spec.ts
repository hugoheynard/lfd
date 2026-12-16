import { BudgetMovedSinceReadError, NothingToAcceptError } from "../../errors/budget-errors.js";
import type { OrderImpact } from "../../services/budget-board.js";
import { BudgetAcceptance, type SeenCategory } from "../budget-acceptance.js";

/** Un dépassement de 100 sur un budget de 1000, sauf ce que le test change. */
const impact = (overrides: Partial<OrderImpact> = {}): OrderImpact => ({
  ...{ categoryId: "tees", budgetCents: 1_000, engagedCents: 600, receivedCents: 0 },
  ...{ orderCents: 500, overrunCents: 100, verdict: "exceeded", uncounted: [] },
  ...overrides,
});
const uncounted = (amountMinor: number, currencyCode = "CNY") => [{ currencyCode, amountMinor }];
const unknown = (overrides: Partial<OrderImpact> = {}) =>
  impact({
    ...{ orderCents: 0, overrunCents: null, verdict: "unknown", uncounted: uncounted(500) },
    ...overrides,
  });
/** Ce que l'écran montrait, tel que la lecture le rend. */
const seen = (...impacts: readonly OrderImpact[]): readonly SeenCategory[] =>
  impacts.flatMap(({ categoryId, overrunCents, uncounted: missing, ...counted }) =>
    categoryId === null
      ? []
      : [
          {
            ...{ categoryId, overrunCents, uncounted: missing },
            budgetCents: counted.budgetCents ?? 0,
            countedCents: counted.engagedCents + counted.receivedCents + counted.orderCents,
          },
        ],
  );
const giveSeen = (read: readonly SeenCategory[], ...impacts: readonly OrderImpact[]) =>
  BudgetAcceptance.give(
    {
      ...{ id: "ac-1", orderId: "po-1", orderReference: "PO-1", seasonId: "se-1" },
      seasonCode: "PE27",
      ...{ acceptedBy: "staff-1", acceptedAt: new Date(0) },
    },
    impacts,
    read,
  );
const give = (...impacts: readonly OrderImpact[]) => giveSeen(seen(...impacts), ...impacts);

describe("L'accord de dépasser un budget", () => {
  it("fige ce qui dépasse, et rien de ce qui tient", () => {
    const within = impact({ categoryId: "mugs", verdict: "within", overrunCents: 0 });
    const free = impact({ categoryId: null, budgetCents: null, verdict: "no_budget" });
    expect(give(impact(), within, free).toPersistence().categories).toEqual([
      {
        ...{ categoryId: "tees", budgetCents: 1_000, engagedCents: 600, receivedCents: 0 },
        ...{ orderCents: 500, overrunCents: 100, uncounted: [] },
      },
    ]);
    expect(() => give(within, free)).toThrow(NothingToAcceptError);
  });

  it("couvre le même dépassement ou un plus petit, jamais un centime de plus", () => {
    const given = give(impact());
    const covers = (overrunCents: number) => given.covers("se-1", [impact({ overrunCents })]);
    expect([covers(99), covers(100), covers(101)]).toEqual([true, true, false]);
    expect(given.covers("se-1", [])).toBe(true);
  });

  it("ne couvre ni une autre saison, ni une autre catégorie", () => {
    const given = give(impact());
    expect(given.covers("se-2", [impact()])).toBe(false);
    expect(given.covers("se-1", [impact(), impact({ categoryId: "mugs" })])).toBe(false);
  });

  it("non comparable : ni plus de devise sans taux, ni une devise de plus", () => {
    const given = give(unknown());
    const covers = (overrides: Partial<OrderImpact>) => given.covers("se-1", [unknown(overrides)]);
    expect(covers({})).toBe(true);
    expect(covers({ uncounted: uncounted(400) })).toBe(true);
    expect(covers({ uncounted: uncounted(501) })).toBe(false);
    expect(covers({ uncounted: uncounted(500, "USD") })).toBe(false);
    expect(covers({ uncounted: [...uncounted(500), ...uncounted(1, "USD")] })).toBe(false);
  });

  it("non comparable : ni un budget plus bas, ni plus d'engagé ou de reçu", () => {
    const given = give(unknown());
    const covers = (overrides: Partial<OrderImpact>) => given.covers("se-1", [unknown(overrides)]);
    expect(covers({ budgetCents: 1_001 })).toBe(true);
    expect(covers({ budgetCents: 999 })).toBe(false);
    expect(covers({ engagedCents: 601 })).toBe(false);
    expect(covers({ receivedCents: 1 })).toBe(false);
  });

  it("un chiffre que personne n'a vu n'est pas couvert, ni un inconnu apparu depuis", () => {
    expect(give(unknown()).covers("se-1", [impact({ overrunCents: 1 })])).toBe(false);
    expect(give(impact()).covers("se-1", [unknown()])).toBe(false);
  });
});

describe("On n'accepte que ce qu'on a lu", () => {
  it("égal ou meilleur passe, et c'est la situation réelle qui se fige", () => {
    const read = seen(impact({ overrunCents: 120 }));
    expect(giveSeen(read, impact()).toPersistence().categories).toMatchObject([
      { overrunCents: 100 },
    ]);
    expect(() => giveSeen(seen(impact()), impact())).not.toThrow();
    expect(() => giveSeen(seen(unknown()), unknown({ engagedCents: 599 }))).not.toThrow();
    expect(() => giveSeen(seen(unknown()), unknown({ budgetCents: 1_001 }))).not.toThrow();
  });

  it.each([
    ["un centime de plus", seen(impact()), impact({ overrunCents: 101 })],
    ["une catégorie que l'écran ne montrait pas", seen(), impact()],
    ["elle tenait, elle dépasse", seen(impact({ overrunCents: 0 })), impact({ overrunCents: 1 })],
    ["un chiffre que personne n'a vu", seen(unknown()), impact({ overrunCents: 1 })],
    ["un inconnu apparu depuis", seen(impact()), unknown()],
    ["une devise sans taux de plus", seen(unknown()), unknown({ uncounted: uncounted(1, "USD") })],
    ["la même devise, plus lourde", seen(unknown()), unknown({ uncounted: uncounted(501) })],
    // Régression : un budget baissé depuis la lecture passait, sans dépassement chiffré.
    ["non comparable, un budget plus bas", seen(unknown()), unknown({ budgetCents: 999 })],
    ["comparable, un budget plus bas", seen(impact()), impact({ budgetCents: 999 })],
    // Régression : sans dépassement chiffré, la part en euros grandissait sans refus.
    ["non comparable, un centime engagé de plus", seen(unknown()), unknown({ engagedCents: 601 })],
    ["non comparable, un centime reçu de plus", seen(unknown()), unknown({ receivedCents: 1 })],
    ["non comparable, une commande plus lourde", seen(unknown()), unknown({ orderCents: 1 })],
  ])("%s : refusé, sans montant", (_, read, now) => {
    const refused = () => giveSeen(read, now);
    expect(refused).toThrow(BudgetMovedSinceReadError);
    expect(refused).toThrow(/Relisez/u);
    expect(refused).not.toThrow(/\d{3}|€/u);
  });

  it("une catégorie lue qui ne dépasse plus ne retient rien", () => {
    expect(() => giveSeen(seen(impact(), impact({ categoryId: "mugs" })), impact())).not.toThrow();
  });
});
