import { budgetLines, budgetTotals, needsAcceptance, orderImpacts } from "../budget-board.js";
import { engagedByCategory, receivedByCategory, totalled } from "../season-spending.js";

const USD = new Map([["USD", 1_083_200n]]);
const categoryOf = (sku: string) =>
  sku.startsWith("TEE") ? "tees" : sku === "MUG" ? "mugs" : null;
const item = (sku: string, pieces: number, unitPriceMinor: number, currencyCode = "EUR") => ({
  ...{ sku, pieces, unitPriceMinor, currencyCode },
});

describe("Ce qu'une saison a dépensé", () => {
  it("convertit ligne par ligne au taux de plan, et additionne par catégorie", () => {
    const [tees] = engagedByCategory(
      [item("TEE-S", 3, 333, "USD"), item("TEE-M", 7, 333, "USD")],
      categoryOf,
      USD,
    );
    // 9,99 $ ÷ 1,0832 = 9,222673… € ; 23,31 $ ÷ 1,0832 = 21,519571… €.
    expect(tees).toEqual({
      ...{ categoryId: "tees", engagedMillicents: 922_267n + 2_151_957n },
      ...{ receivedMillicents: 0n, uncounted: new Map() },
    });
  });

  it("un yen n'a pas de décimale", () => {
    const [mugs] = engagedByCategory(
      [item("MUG", 2, 1_000, "JPY")],
      categoryOf,
      new Map([["JPY", 160_000_000n]]),
    );
    expect(mugs?.engagedMillicents).toBe(1_250_000n);
  });

  it("nomme une devise sans taux, une fois, et ne compte pas ses pièces", () => {
    const [mugs] = engagedByCategory(
      [item("MUG", 1, 100, "CNY"), item("MUG", 1, 100, "CNY"), item("MUG", 1, 100)],
      categoryOf,
      USD,
    );
    expect(mugs).toMatchObject({
      engagedMillicents: 100_000n,
      uncounted: new Map([["CNY", 200n]]),
    });
  });

  it("n'oublie pas un article que le catalogue ne range plus", () => {
    const spent = engagedByCategory([item("???", 1, 100)], categoryOf, USD);
    expect(spent).toMatchObject([{ categoryId: null, engagedMillicents: 100_000n }]);
  });

  it("le reçu s'ajoute sans taux de plan, et une quantité nulle n'ouvre pas de catégorie", () => {
    const totals = totalled(
      engagedByCategory([item("MUG", 0, 100, "CNY")], categoryOf, new Map()),
      receivedByCategory([{ sku: "TEE-S", millicents: 500n }], categoryOf),
      receivedByCategory([{ sku: "TEE-M", millicents: 700n }], categoryOf),
    );
    expect([...totals.keys()]).toEqual(["tees"]);
    expect(totals.get("tees")).toMatchObject({ receivedMillicents: 1_200n, uncounted: new Map() });
  });
});

const spent = (categoryId: string | null, engaged: bigint, received = 0n, missing: string[] = []) =>
  totalled([
    {
      ...{ categoryId, engagedMillicents: engaged, receivedMillicents: received },
      uncounted: new Map(missing.map((code) => [code, 500n])),
    },
  ]);

describe("Le budget d'une saison", () => {
  it("vide : des totaux à zéro, aucune ligne", () => {
    const lines = budgetLines(new Map(), new Map());
    expect(lines).toEqual([]);
    expect(budgetTotals(lines)).toEqual({
      ...{ budgetCents: 0, engagedCents: 0, receivedCents: 0, remainingCents: 0, missingRates: [] },
    });
  });

  it("reste = budget − engagé − reçu, négatif en dépassement", () => {
    const lines = budgetLines(new Map([["tees", 1_000]]), spent("tees", 700_000n, 400_000n));
    expect(lines).toMatchObject([{ engagedCents: 700, receivedCents: 400, remainingCents: -100 }]);
  });

  it("dit une catégorie qui dépense sans budget, et « sans catégorie », sans leur inventer un reste", () => {
    const spending = totalled(
      [...spent("mugs", 1_000n).values()],
      [...spent(null, 2_000n).values()],
    );
    const lines = budgetLines(new Map([["tees", 500]]), spending);
    expect(lines.map((line) => [line.categoryId, line.budgetCents, line.remainingCents])).toEqual([
      ["tees", 500, 500],
      ["mugs", null, null],
      [null, null, null],
    ]);
    expect(budgetTotals(lines)).toMatchObject({ budgetCents: 500, engagedCents: 3 });
  });

  it("arrondit une fois par catégorie, la moitié vers le haut, et la somme est celle des lignes", () => {
    const spending = totalled([...spent("a", 1_499n).values()], [...spent("b", 1_500n).values()]);
    const lines = budgetLines(new Map(), spending);
    expect(lines.map((line) => line.engagedCents)).toEqual([1, 2]);
    expect(budgetTotals(lines).engagedCents).toBe(3);
  });
});

describe("Ce qu'une commande fait au budget", () => {
  const budgets = new Map([["tees", 1_000]]);
  const order = (millicents: bigint, missing: string[] = []) => [
    ...spent("tees", millicents, 0n, missing).values(),
  ];
  const impact = (before: ReturnType<typeof spent>, added: ReturnType<typeof order>) =>
    orderImpacts(budgets, before, added)[0];

  it("tient au centime près, et dépasse au centime suivant", () => {
    const before = spent("tees", 300_000n, 200_000n);
    expect(impact(before, order(500_000n))).toMatchObject({
      ...{ verdict: "within", overrunCents: 0, orderCents: 500 },
    });
    expect(impact(before, order(501_000n))).toMatchObject({
      ...{ verdict: "exceeded", overrunCents: 1 },
    });
  });

  it("un taux manquant, à elle ou à une autre commande, rend la réponse inconnue", () => {
    const mine = impact(new Map(), order(0n, ["CNY"]));
    const theirs = impact(spent("tees", 0n, 0n, ["CNY"]), order(1_000n));
    expect([mine?.verdict, theirs?.verdict]).toEqual(["unknown", "unknown"]);
    expect(mine?.uncounted).toEqual([{ currencyCode: "CNY", amountMinor: 500 }]);
    expect([mine, theirs].every((one) => one !== undefined && needsAcceptance(one))).toBe(true);
  });

  it("dépasse déjà sans le taux manquant : c'est dit, sans montant faux", () => {
    expect(impact(spent("tees", 2_000_000n, 0n, ["CNY"]), order(1_000n))).toMatchObject({
      ...{ verdict: "exceeded", overrunCents: null },
    });
  });

  it("sans budget sur sa catégorie, rien à accepter", () => {
    const [mugs, none] = orderImpacts(budgets, new Map(), [
      ...spent("mugs", 9_000_000n).values(),
      ...spent(null, 9_000_000n, 0n, ["CNY"]).values(),
    ]);
    expect([mugs?.verdict, none?.verdict]).toEqual(["no_budget", "no_budget"]);
    expect([mugs, none].some((one) => one !== undefined && needsAcceptance(one))).toBe(false);
  });
});
