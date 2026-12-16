import {
  draftOrder,
  STANDINGS,
} from "../../../../purchase-order/domain/entities/__tests__/purchase-order-fixtures.js";
import {
  NOW,
  purchasingWorld,
} from "../../../../purchase-order/application/__tests__/purchasing-doubles.js";
import { declaredSeason } from "../../../season/domain/entities/__tests__/season-fixtures.js";
import { SeasonArchivedError } from "../../../season/domain/errors/season-errors.js";
import {
  InMemoryBudgets,
  InMemorySeasons,
  PlannedCatalogue,
  RecordedAcceptances,
  SettablePurchases,
  SettableReceivedValues,
} from "../../../shared/application/__tests__/planning-doubles.js";
import {
  BudgetAcceptanceOutdatedError,
  BudgetCategoryUnknownError,
  BudgetMovedSinceReadError,
  NothingToAcceptError,
  OrderNotAcceptableError,
  SeasonBudgetExceededError,
  SeasonBudgetUnknownError,
} from "../../domain/errors/budget-errors.js";
import { AcceptOrderBudgetCommand, AcceptOrderBudgetHandler } from "../accept-order-budget.js";
import { GetOrderBudgetHandler, GetOrderBudgetQuery } from "../get-order-budget.js";
import { GetSeasonBudgetHandler, GetSeasonBudgetQuery } from "../get-season-budget.js";
import { SeasonBudgetControl } from "../season-budget-control.js";
import { SeasonSpendings } from "../season-spendings.js";
import { SetSeasonBudgetCommand, SetSeasonBudgetHandler } from "../set-season-budget.js";
import { SetSeasonPlanRateCommand, SetSeasonPlanRateHandler } from "../set-season-plan-rate.js";

async function world() {
  const w = purchasingWorld();
  const seasons = new InMemorySeasons();
  await seasons.save(declaredSeason());
  const catalogue = new PlannedCatalogue([
    { sku: "TEE-S", productId: "tee", categoryId: "tees", sizeCode: "S" },
    { sku: "MUG", productId: "mug", categoryId: "mugs" },
  ]);
  const budgets = new InMemoryBudgets();
  const purchases = new SettablePurchases();
  const received = new SettableReceivedValues();
  const acceptances = new RecordedAcceptances();
  const spendings = new SeasonSpendings(purchases, received, catalogue.classifications);
  const { categories } = catalogue;
  const setBudget = (categoryId: string, cents: number | null) =>
    new SetSeasonBudgetHandler(seasons, budgets, categories, w.journal, w.uow).execute(
      new SetSeasonBudgetCommand("se-1", categoryId, cents),
    );
  const setRate = (code: string, perEuro: string | null) =>
    new SetSeasonPlanRateHandler(seasons, budgets, w.journal, w.uow).execute(
      new SetSeasonPlanRateCommand("se-1", code, perEuro),
    );
  const control = new SeasonBudgetControl(seasons, budgets, spendings, acceptances, categories);
  let intents = 0;
  /** Ce que l'écran montre maintenant, tel qu'il le renvoie. */
  const seen = async () =>
    (await readOrder()).categories.flatMap(({ categoryId, overrunCents, uncounted, ...counted }) =>
      categoryId === null
        ? []
        : [
            {
              ...{ categoryId, overrunCents, uncounted },
              budgetCents: counted.budgetCents ?? 0,
              countedCents: counted.engagedCents + counted.receivedCents + counted.orderCents,
            },
          ],
    );
  const accept = async (
    key = `k-${String((intents += 1))}`,
    read?: Awaited<ReturnType<typeof seen>>,
  ) =>
    new AcceptOrderBudgetHandler(
      w.orders,
      seasons,
      budgets,
      spendings,
      acceptances,
      categories,
      w.journal,
      w.uow,
      w.ids,
      w.clock,
      w.intents,
    ).execute(new AcceptOrderBudgetCommand("po-1", read ?? (await seen()), "staff-1", key));
  const read = () =>
    new GetSeasonBudgetHandler(seasons.reader, budgets, spendings, categories).execute(
      new GetSeasonBudgetQuery("se-1"),
    );
  const readOrder = () =>
    new GetOrderBudgetHandler(
      w.orders,
      seasons.reader,
      budgets,
      spendings,
      acceptances,
      categories,
    ).execute(new GetOrderBudgetQuery("po-1"));
  const other = { purchases, received, acceptances, control, accept, seen, read, readOrder };
  return { ...w, seasons, budgets, setBudget, setRate, ...other };
}

type World = Awaited<ReturnType<typeof world>>;

/** Dix pièces à 5,00 $ de chaque article, pour la saison. */
function order(seasonId: string | null = "se-1", skus: readonly string[] = ["TEE-S"]) {
  const draft = draftOrder({ seasonId });
  for (const [index, sku] of skus.entries()) {
    const lineId = `li-${String(index)}`;
    draft.addPieceLine({
      ...{ lineId, itemId: `it-${String(index)}`, sku, pieces: 10, standings: STANDINGS },
    });
    draft.priceLine(lineId, 500);
  }
  return draft;
}

describe("Le budget d'une saison, lu", () => {
  it("rien de réglé, rien de commandé : vide, et pas de reste inventé", async () => {
    const w = await world();
    expect(await w.read()).toMatchObject({ code: "PE27", rates: [], categories: [] });
  });

  it("engagé au taux de plan, reçu au coût réel, sans compter deux fois ce qui est reçu", async () => {
    const w = await world();
    await w.setBudget("tees", 100_000);
    await w.setRate("USD", "1,25");
    w.purchases.rows.push({
      ...{ orderId: "po-9", orderItemId: "it-9", sku: "TEE-S", currencyCode: "USD" },
      ...{ unitPriceMinor: 500, awaitedPieces: 4 },
    });
    w.received.values.set("it-9", 2_900_000n);
    expect((await w.read()).categories).toMatchObject([
      {
        ...{ categoryId: "tees", categoryName: { fr: "Catégorie tees" }, budgetCents: 100_000 },
        ...{ engagedCents: 1_600, receivedCents: 2_900, remainingCents: 95_500 },
      },
    ]);
  });

  it("met un article inconnu du catalogue dans « sans catégorie », à la fin", async () => {
    const w = await world();
    await w.setBudget("tees", 1);
    w.purchases.rows.push({
      ...{ orderId: "po-9", orderItemId: "it-9", sku: "???", currencyCode: "EUR" },
      ...{ unitPriceMinor: 500, awaitedPieces: 2 },
    });
    expect((await w.read()).categories.at(-1)).toMatchObject({
      ...{ categoryId: null, categoryName: null, engagedCents: 1_000 },
    });
  });

  it("refuse une catégorie inconnue, mais laisse retirer son budget", async () => {
    const w = await world();
    await expect(w.setBudget("???", 1)).rejects.toThrow(BudgetCategoryUnknownError);
    await expect(w.setBudget("???", null)).resolves.toBeUndefined();
  });

  it("le journal ne dit ni montant ni taux", async () => {
    const w = await world();
    await w.setBudget("tees", 123_456);
    await w.setBudget("tees", null);
    await w.setRate("usd", "1.0832");
    expect(w.journal.facts.map(({ payload }) => payload)).toEqual([
      { subjectLabel: "PE27", categoryId: "tees", category: "Catégorie tees" },
      { subjectLabel: "PE27", categoryId: "tees", category: "Catégorie tees" },
      { subjectLabel: "PE27", currencyCode: "USD" },
    ]);
  });
});

describe("Passer une commande qui dépasse", () => {
  const otherOrder = (awaitedPieces: number) => ({
    ...{ orderId: "po-9", orderItemId: "it-9", sku: "TEE-S", currencyCode: "USD" },
    ...{ unitPriceMinor: 500, awaitedPieces },
  });

  /** Quarante euros de commande, en brouillon, sur ce budget. */
  async function drafted(budgetCents: number, perEuro: string | null = "1.25") {
    const w = await world();
    await w.setBudget("tees", budgetCents);
    if (perEuro !== null) {
      await w.setRate("USD", perEuro);
    }
    await w.orders.save(order());
    return w;
  }

  it("sans saison, ou dans le budget, rien n'est demandé, et rien ne s'accepte", async () => {
    const w = await drafted(4_000);
    await w.control.clear(order(null));
    await w.control.clear(order());
    await expect(w.accept()).rejects.toThrow(NothingToAcceptError);
    await w.orders.save(order(null));
    await expect(w.accept()).rejects.toThrow(NothingToAcceptError);
    expect(w.acceptances.rows).toEqual([]);
  });

  it("refuse en nommant la saison et la catégorie, jamais le montant ; un accord la laisse passer", async () => {
    const w = await drafted(3_999);
    const refused = await w.control.clear(order()).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(SeasonBudgetExceededError);
    expect(String(refused)).toMatch(/PE27 pour « Catégorie tees »/u);
    expect(String(refused)).not.toMatch(/3 ?999|4 ?000|39,99/u);
    await w.accept();
    await w.control.clear(order());
    expect(w.acceptances.rows).toMatchObject([
      {
        ...{ orderId: "po-1", seasonId: "se-1", acceptedBy: "staff-1", acceptedAt: NOW },
        categories: [
          {
            ...{ categoryId: "tees", budgetCents: 3_999, engagedCents: 0, receivedCents: 0 },
            ...{ orderCents: 4_000, overrunCents: 1, uncounted: [] },
          },
        ],
      },
    ]);
    expect(w.journal.facts.at(-1)?.payload).toEqual({
      ...{ subjectLabel: "PO-2000-0001", seasonId: "se-1", season: "PE27" },
      categories: ["Catégorie tees"],
    });
  });

  it("un accord qui couvre encore ne se redonne pas ; un dépassement plus petit reste couvert", async () => {
    const w = await drafted(3_000);
    await w.accept();
    await w.setBudget("tees", 3_500);
    await w.accept();
    expect(w.acceptances.rows).toHaveLength(1);
    await w.control.clear(order());
  });

  it.each([
    ["le budget a baissé", (w: World) => w.setBudget("tees", 2_999)],
    ["le taux a changé", (w: World) => w.setRate("USD", "1.2")],
    ["le taux a disparu", (w: World) => w.setRate("USD", null)],
    [
      "une autre commande est passée",
      (w: World) => Promise.resolve(w.purchases.rows.push(otherOrder(1))),
    ],
  ])("%s : l'accord ne vaut plus, et se redonne", async (_, change) => {
    const w = await drafted(3_000);
    await w.accept();
    await change(w);
    const refused = await w.control.clear(order()).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(BudgetAcceptanceOutdatedError);
    expect(String(refused).replace("PO-2000-0001", "")).not.toMatch(/\d{3}|€/u);
    await w.accept();
    await w.control.clear(order());
    expect(w.acceptances.rows).toHaveLength(2);
  });

  it("un envoi rejoué plus tard n'accepte pas ce qui a grandi entre-temps", async () => {
    const w = await drafted(3_000);
    const read = await w.seen();
    await w.accept("k-rejoue", read);
    await w.setBudget("tees", 1);
    await w.accept("k-rejoue", read);
    expect(w.acceptances.rows).toHaveLength(1);
    await expect(w.control.clear(order())).rejects.toThrow(BudgetAcceptanceOutdatedError);
  });

  /** Régression : l'accord figeait la situation de l'envoi, pire que celle de l'écran. */
  it("le budget a baissé entre la lecture et l'envoi : rien n'est accepté, et rien ne s'inscrit", async () => {
    const w = await drafted(3_000);
    const read = await w.seen();
    await w.setBudget("tees", 2_999);
    const facts = w.journal.facts.length;
    await expect(w.accept("k", read)).rejects.toThrow(BudgetMovedSinceReadError);
    expect(w.acceptances.rows).toEqual([]);
    expect(w.journal.facts).toHaveLength(facts);
    await w.accept();
    expect(w.acceptances.rows).toMatchObject([{ categories: [{ overrunCents: 1_001 }] }]);
  });

  it("la commande elle-même a grandi : l'accord ne vaut plus", async () => {
    const w = await drafted(3_000);
    await w.accept();
    const grown = order();
    grown.priceLine("li-0", 501);
    await expect(w.control.clear(grown)).rejects.toThrow(BudgetAcceptanceOutdatedError);
  });

  it("une commande déjà passée compte avant elle", async () => {
    const w = await drafted(5_000);
    w.purchases.rows.push(otherOrder(10));
    await expect(w.control.clear(order())).rejects.toThrow(SeasonBudgetExceededError);
  });

  it("sans taux de plan, dit lequel manque ; l'accord fige la devise, et tombe si elle pèse plus", async () => {
    const w = await drafted(1_000_000, null);
    await expect(w.control.clear(order())).rejects.toThrow(SeasonBudgetUnknownError);
    await expect(w.control.clear(order())).rejects.toThrow(/USD/u);
    await w.accept();
    expect(w.acceptances.rows[0]?.categories).toMatchObject([
      { overrunCents: null, uncounted: [{ currencyCode: "USD", amountMinor: 5_000 }] },
    ]);
    await w.control.clear(order());
    const grown = order();
    grown.priceLine("li-0", 501);
    await expect(w.control.clear(grown)).rejects.toThrow(BudgetAcceptanceOutdatedError);
  });

  it("ne demande rien pour une catégorie sans budget", async () => {
    const w = await world();
    await w.setBudget("mugs", 0);
    await w.control.clear(order());
    await expect(w.control.clear(order("se-1", ["TEE-S", "MUG"]))).rejects.toThrow(
      SeasonBudgetUnknownError,
    );
  });

  it("une saison archivée ne laisse ni accepter ni passer ; une commande passée ne s'accepte plus", async () => {
    const w = await drafted(0);
    const placed = order();
    placed.place(NOW);
    await w.orders.save(placed);
    await expect(w.accept()).rejects.toThrow(OrderNotAcceptableError);
    await w.orders.save(order());
    const season = declaredSeason();
    season.archive();
    await w.seasons.save(season);
    await expect(w.accept()).rejects.toThrow(SeasonArchivedError);
    await expect(w.control.clear(order())).rejects.toThrow(SeasonArchivedError);
  });

  it("se lit avant de décider, puis avec l'accord en cours et s'il couvre encore", async () => {
    const w = await drafted(3_000);
    const draft = order();
    draft.addPieceLine({
      ...{ lineId: "li-9", itemId: "it-9", sku: "MUG", pieces: 1, standings: STANDINGS },
    });
    await w.orders.save(draft);
    expect(await w.readOrder()).toMatchObject({
      ...{ season: { code: "PE27" }, unpricedLines: 1, acceptanceNeeded: true, acceptance: null },
      categories: [{ categoryId: "tees", orderCents: 4_000, overrunCents: 1_000 }],
    });
    await w.accept();
    expect(await w.readOrder()).toMatchObject({
      acceptanceNeeded: false,
      acceptance: {
        ...{ acceptedAt: NOW, covers: true },
        categories: [{ overrunCents: 1_000, categoryName: { fr: "Catégorie tees" } }],
      },
    });
    await w.setBudget("tees", 2_000);
    expect(await w.readOrder()).toMatchObject({
      ...{ acceptanceNeeded: true, acceptance: { covers: false } },
      categories: [{ overrunCents: 2_000 }],
    });
  });

  it("sans saison, la lecture le dit", async () => {
    const w = await world();
    await w.orders.save(order(null));
    expect(await w.readOrder()).toMatchObject({ season: null, acceptanceNeeded: false });
  });
});
