/**
 * E2E des **prévisions, du plan de ventes et des propositions de commande** de
 * la Folie Shop (`documentation/folie-shop/plan-stock.md`, § 10.3, § 10.3 bis).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : le
 * registre relu en SQL dit les ventes et les ruptures de chaque semaine de
 * Paris, celle du changement d'heure et la 53 comprises ; un rangement n'y
 * passe pas pour une rupture ; deux personnes qui prennent la même proposition
 * ensemble n'ouvrent qu'une commande.
 *
 * L'horloge est figée par le test : les dates ne sont comparées qu'à elle.
 */
import { WeeklySalesReader } from "../src/folie-shop/stock/channels/index.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { Clock } from "../src/platform/time/clock.js";
import { FixedClock } from "../src/platform/time/fixed-clock.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { purchasingScene, PURCHASING } from "./folie-shop-purchasing-scene.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { messageOf, statuses, STOCK, stockScene, type Place } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const FORECASTS = `${PURCHASING}/forecasts`;
const PROPOSALS = `${PURCHASING}/proposals`;
const SETTINGS = `${PURCHASING}/planning-settings/categories`;
const SEASONS = `${PURCHASING}/seasons`;
const START = new Date("2026-10-05T08:00:00.000Z");
const clock = new FixedClock(START);

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      ADMIN_VERIFIER_OVERRIDE,
      { token: MediaStore, value: new InMemoryMediaStore() },
      { token: Clock, value: clock },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  clock.set(START);
  await ctx.reset();
});

const { category, onlineMug, wardrobe, onlineTee } = shelfScene(() => ctx);
const { admin, created, warehouse, shop, addBin, stock, otherAdmin, expectBooksBalanced } =
  stockScene(() => ctx);
const { supplier } = purchasingScene(() => ctx);

const at = (instant: string) => {
  clock.set(new Date(instant));
};

async function mugs(): Promise<{ readonly categoryId: string; readonly sku: string }> {
  const categoryId = await category("mugs");
  return { categoryId, sku: (await onlineMug(categoryId, "mug", 1000)).variants[0]?.sku ?? "" };
}

const sell = (place: Place, sku: string, quantity: number, soldOn: string) =>
  created(`${STOCK}/shop-sales`, {
    ...{ locationId: place.id, soldOn, supplement: false, lines: [{ sku, quantity }] },
  });

const read = async <T>(path: string): Promise<T> =>
  jsonBody<T>(await admin().get(path).expect(200));

interface Proposal {
  readonly orders: readonly {
    readonly supplier: { readonly id: string } | null;
    readonly warehouse: { readonly id: string } | null;
    readonly packs: readonly { readonly packCount: number; readonly pieces: number }[];
    readonly loose: readonly { readonly sku: string; readonly pieces: number }[];
    readonly lines: readonly {
      readonly sku: string;
      readonly need: number;
      readonly orderedPieces: number;
      readonly roundingPieces: number;
      readonly basis: Readonly<Record<string, number | string | null>>;
    }[];
  }[];
  readonly undeterminedArticles: readonly { readonly missing: readonly string[] }[];
  readonly undeterminedProducts: readonly { readonly missing: string }[];
}

const draftProposal = (body: object, agent = admin()) =>
  agent.post(`${PROPOSALS}/draft`).set(INTENT_KEY, freshIntent()).send(body);

describe("Folie Shop — les ventes semaine par semaine", () => {
  it("rangent chaque vente dans sa semaine de Paris, et marquent les ruptures", async () => {
    const bellecour = await shop();
    const { sku } = await mugs();
    at("2026-10-07T10:00:00.000Z");
    await stock(bellecour, sku, 30);
    // Dimanche 25 octobre, 23 h 30 à Paris : l'heure d'hiver vient de commencer.
    at("2026-10-25T22:30:00.000Z");
    await sell(bellecour, sku, 4, "2026-10-25");
    // Saisie le lundi, vendue le samedi : elle compte le samedi.
    at("2026-10-26T09:00:00.000Z");
    await sell(bellecour, sku, 3, "2026-10-24");
    // Un rangement vide une adresse et en remplit une autre au même instant.
    const aisle = await addBin(bellecour.id, "A-1");
    await admin()
      .post(`${STOCK}/bin-moves`)
      .set(INTENT_KEY, freshIntent())
      .send({
        locationId: bellecour.id,
        lines: [{ sku, fromBinId: bellecour.bin, toBinId: aisle, quantity: 23 }],
      })
      .expect(201);
    at("2026-11-04T09:00:00.000Z");
    await sell(bellecour, sku, 23, "2026-11-04");
    at("2026-11-18T09:00:00.000Z");
    await stock(bellecour, sku, 50);
    at("2026-12-31T09:00:00.000Z");
    await sell(bellecour, sku, 6, "2026-12-31");
    // Lundi 4 janvier, 0 h 30 à Paris : la semaine 1 a commencé, dimanche soir à Londres.
    at("2027-01-03T23:30:00.000Z");
    await sell(bellecour, sku, 1, "2027-01-04");

    const [sales, ...others] = await ctx.app
      .get(WeeklySalesReader)
      .weeksOf([sku], { first: "2026-10-05", last: "2027-01-04" });
    expect(others).toEqual([]);
    expect(sales?.weeks.map((week) => [week.monday, week.sold, week.stockedOut])).toEqual([
      ["2026-10-05", 0, true],
      ["2026-10-12", 0, false],
      ["2026-10-19", 7, false],
      ["2026-10-26", 0, false],
      ["2026-11-02", 23, true],
      ["2026-11-09", 0, true],
      ["2026-11-16", 0, true],
      ["2026-11-23", 0, false],
      ["2026-11-30", 0, false],
      ["2026-12-07", 0, false],
      ["2026-12-14", 0, false],
      ["2026-12-21", 0, false],
      ["2026-12-28", 6, false],
      ["2027-01-04", 1, false],
    ]);

    const view = await read<{ articles: readonly object[]; total: number; today: string }>(
      FORECASTS,
    );
    expect(view).toMatchObject({ today: "2027-01-04", total: 1 });
    expect(view.articles[0]).toMatchObject({
      ...{ sku, seasonalityLearned: false, reliability: { level: "fair", weeks: 9 } },
      locations: [
        {
          available: 43,
          // Douze semaines finies, du 12 octobre au 28 décembre, moins trois de rupture.
          velocities: [
            { window: 4, weeks: 4, pieces: 6, piecesPerWeek: 1.5 },
            { window: 12, weeks: 9, pieces: 13 },
            { window: 52, weeks: 9, pieces: 13 },
          ],
          referenceWindow: 12,
        },
      ],
    });
    await expectBooksBalanced();
  });

  it("sur une base vide, rien n'a de chiffre et rien ne se propose", async () => {
    await mugs();
    const { articles } = await read<{ articles: readonly object[] }>(FORECASTS);
    expect(articles).toMatchObject([
      { piecesPerWeek: null, reliability: { level: "none" }, locations: [] },
    ]);
    const proposal = await read<Proposal>(PROPOSALS);
    expect(proposal).toMatchObject({
      orders: [],
      undeterminedArticles: [{ missing: ["history", "coverage"], article: {} }],
    });
  });
});

describe("Folie Shop — la proposition de commande", () => {
  /** Cinq mugs par semaine pendant quatre semaines, une couverture et un carton de douze. */
  async function sold() {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    const { categoryId, sku } = await mugs();
    await stock(bellecour, sku, 100);
    for (const week of ["2026-10-14", "2026-10-21", "2026-10-28", "2026-11-04"]) {
      at(`${week}T12:00:00.000Z`);
      await sell(bellecour, sku, 5, week);
    }
    at("2026-11-09T08:00:00.000Z");
    const supplierId = await supplier();
    await admin().put(`${SETTINGS}/${categoryId}/coverage`).send({ weeks: 12 }).expect(204);
    await created(`${PURCHASING}/supplier-packs`, {
      ...{ supplierId, reference: "MUG-12", barcode: null, lines: [{ sku, pieces: 12 }] },
    });
    return { lyon, sku, categoryId, supplierId };
  }

  it("vient de la vitesse, se ramène aux cartons, et devient un brouillon qu'on ne propose plus", async () => {
    const { lyon, sku, supplierId } = await sold();
    const [order] = (await read<Proposal>(PROPOSALS)).orders;
    // 5 × (70 jours + 12 semaines) = 110, moins 80 en boutique.
    expect(order).toMatchObject({
      ...{ supplier: { id: supplierId }, warehouse: { id: lyon.id }, loose: [] },
      packs: [{ packCount: 3, pieces: 36 }],
      lines: [{ sku, need: 30, orderedPieces: 36, roundingPieces: 6 }],
    });
    const body = { seasonId: null, supplierId, warehouseId: lyon.id, skus: [sku] };
    const other = await otherAdmin("acheteuse");
    const both = await Promise.all([draftProposal(body), draftProposal(body, other)]);
    expect(statuses(both)).toEqual([201, 409]);
    const orders = await ctx.prisma.folieShopPurchaseOrder.findMany({
      include: { lines: { include: { items: true } } },
    });
    expect(orders).toMatchObject([
      {
        ...{ status: "draft", supplierId, seasonId: null },
        lines: [{ packCount: 3, unitPriceMinor: null, items: [{ itemRef: sku, pieces: 36 }] }],
      },
    ]);
    expect((await read<Proposal>(PROPOSALS)).orders).toEqual([]);
  });

  it("sans la couverture voulue, ne propose plus et le dit", async () => {
    const { categoryId } = await sold();
    await admin().post(`${SETTINGS}/${categoryId}/coverage/withdraw`).expect(204);
    await admin().post(`${SETTINGS}/${categoryId}/coverage/withdraw`).expect(204);
    expect(await read<Proposal>(PROPOSALS)).toMatchObject({
      ...{ orders: [], undeterminedArticles: [{ missing: ["coverage"] }] },
    });
  });

  it("une saison se commande par son plan, taille par taille, avec sa saison sur le brouillon", async () => {
    const lyon = await warehouse();
    const room = await wardrobe(["S", "M", "L"], ["Vert"]);
    const categoryId = await category("tees", ["size", "colour"]);
    const tee = await onlineTee(categoryId, "tee", room, {
      ...{ sizes: ["S", "M", "L"], colours: ["Vert"], priceCents: 2500 },
    });
    const seasonId = await created(SEASONS, {
      ...{ code: "PE27", buyingFrom: "2026-09-01", buyingTo: "2027-02-28" },
      ...{ salesFrom: "2027-02-01", salesTo: "2027-07-31" },
    });
    await admin()
      .put(`${SEASONS}/${seasonId}/products/${tee.id}`)
      .send({ carryOver: false, targetPieces: 10, referenceProductIds: [] })
      .expect(204);
    const bySeason = `${PROPOSALS}?seasonId=${seasonId}`;
    expect(await read<Proposal>(bySeason)).toMatchObject({
      ...{ orders: [], undeterminedProducts: [{ productId: tee.id, missing: "size_curve" }] },
    });
    const weights = [
      { sizeCode: "S", weight: 1 },
      { sizeCode: "M", weight: 2 },
      { sizeCode: "L", weight: 1 },
    ];
    await admin().put(`${SETTINGS}/${categoryId}/size-curve`).send({ weights }).expect(204);
    const plan = await read<{
      products: readonly { lines: readonly { sku: string; planned: number; need: number }[] }[];
    }>(`${SEASONS}/${seasonId}/sales-plan`);
    const lines = plan.products[0]?.lines ?? [];
    expect(lines.map(({ planned, need }) => [planned, need])).toEqual([
      [3, 3],
      [5, 5],
      [2, 2],
    ]);
    const [order] = (await read<Proposal>(bySeason)).orders;
    expect(order).toMatchObject({ supplier: null, warehouse: { id: lyon.id } });

    const supplierId = await supplier();
    const skus = lines.map(({ sku }) => sku);
    const body = { seasonId, supplierId, warehouseId: lyon.id, skus };
    const id = jsonBody<{ id: string }>(await draftProposal(body).expect(201)).id;
    expect(await read<object>(`${PURCHASING}/orders/${id}`)).toMatchObject({
      ...{ seasonId, seasonCode: "PE27", pieces: 10 },
    });
    expect(messageOf(await draftProposal(body).expect(409))).toContain("brouillon");
    expect(await read<object>(`${SEASONS}/${seasonId}/sell-through`)).toMatchObject({
      products: [{ productId: tee.id, sold: 0, received: 0, permille: null, weeks: [] }],
    });
  });

  it("se lit et se prend avec le droit des achats, pas celui du stock", async () => {
    await mugs();
    for (const [key, resource] of [
      ["achats", "folie_shop_purchasing"],
      ["depot", "folie_shop_stock"],
    ] as const) {
      const grants = [{ resource, action: "write" }];
      await admin().post("/admin/staff-roles").send({ key, label: key, grants }).expect(201);
    }
    const buyer = (await staffWithRole(ctx, "acheteuse", "achats")).agent;
    const keeper = (await staffWithRole(ctx, "magasinier", "depot")).agent;
    for (const path of [FORECASTS, PROPOSALS, SEASONS, `${PURCHASING}/planning-settings`]) {
      await buyer.get(path).expect(200);
      await keeper.get(path).expect(403);
    }
  });
});
