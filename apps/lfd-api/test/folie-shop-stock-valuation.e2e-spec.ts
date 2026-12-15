/**
 * E2E de la **valeur du stock** de la Folie Shop — maintenant, à la fin d'un
 * jour passé, sur une période, et l'export d'un mois
 * (`documentation/folie-shop/plan-stock.md`, § 9.3, lot S7).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : les
 * bornes d'un mois tombent à minuit de Paris dans le vrai SQL ; l'ouverture
 * plus les mouvements redonnent la clôture, et la clôture la valeur tenue, au
 * millicentime ; chaque écart retrouve son document ; sans le droit de la
 * valeur, aucun montant ne sort.
 */
import { addDays, instantToLocal, localToInstant } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../src/folie-shop/stock/ledger/application/post-stock-movements.js";
import {
  EXIT_REASONS,
  type ExitReason,
} from "../src/folie-shop/stock/ledger/domain/movement-reasons.js";
import type { StockPostingLine } from "../src/folie-shop/stock/ledger/domain/stock-posting-line.js";
import { runWithRequestContext } from "../src/platform/context/request-context.store.js";
import { parseCsv } from "../src/platform/csv/csv-table.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { PURCHASING, purchasingScene } from "./folie-shop-purchasing-scene.js";
import { messageOf, STOCK, STOCK_VALUE, stockScene, type Place } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent } from "./intent-key.js";

const TODAY = instantToLocal(new Date()).day;
const THIS_MONTH = `${TODAY.slice(0, 7)}-01`;
const LAST_DAY = addDays(THIS_MONTH, -1);
const LAST_MONTH = LAST_DAY.slice(0, 7);
const FIRST_DAY = `${LAST_MONTH}-01`;
const BEFORE = addDays(FIRST_DAY, -1);

/** Lue sur le registre : `no-shelf-literals` prend ce mot, écrit ici, pour l'ancien rayon salé. */
const ONLINE_SALE: ExitReason = EXIT_REASONS[2];

interface Amount {
  readonly pieces: number;
  readonly valueMillicents: string;
}
interface Flow {
  readonly opening: Amount;
  readonly entries: Amount;
  readonly exits: Amount;
  readonly losses: Amount;
  readonly revaluationsMillicents: string;
  readonly closing: Amount;
  readonly variationMillicents: string;
  readonly costVariancesMillicents: string;
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [ADMIN_VERIFIER_OVERRIDE, { token: MediaStore, value: new InMemoryMediaStore() }],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const scene = stockScene(() => ctx);
const { admin, created, warehouse, shop, online, stock, expectBooksBalanced } = scene;
const { supplier, skus, placedOrder, received } = purchasingScene(() => ctx);

const read = async <T>(path: string): Promise<T> =>
  jsonBody<T>(await admin().get(`${STOCK_VALUE}/${path}`).expect(200));

/** L'instant d'une heure de Paris. */
function at(day: string, time: string, plusMs = 0): Date {
  const instant = localToInstant(day, time);
  if (instant === null) {
    throw new Error(`${day} ${time} n'existe pas à Paris`);
  }
  return new Date(instant.getTime() + plusMs);
}

/** Des mouvements écrits par la porte unique, à cet instant. */
const post = (now: Date, ...lines: readonly StockPostingLine[]) =>
  runWithRequestContext({ now, traceId: "e2e" }, () =>
    ctx.app
      .get(CommandBus)
      .execute<PostStockMovementsCommand, void>(
        new PostStockMovementsCommand({ type: "e2e", id: freshIntent() }, lines),
      ),
  );

const placeOf = ({ id, bin }: Place) => ({ locationId: id, binId: bin });
const entry = (
  to: Place,
  itemRef: string,
  quantity: number,
  valueMillicents: bigint,
): StockPostingLine => ({
  kind: "entry",
  reason: "receipt",
  unit: "piece",
  itemRef,
  quantity,
  valueMillicents,
  place: placeOf(to),
});
const exit = (
  from: Place,
  itemRef: string,
  quantity: number,
  reason: ExitReason,
): StockPostingLine => ({ kind: "exit", itemRef, quantity, reason, place: placeOf(from) });

const sumOf = (flow: Flow): bigint =>
  [flow.opening, flow.entries, flow.exits, flow.losses].reduce(
    (sum, { valueMillicents }) => sum + BigInt(valueMillicents),
    BigInt(flow.revaluationsMillicents),
  );

/** Un mois plein de mouvements, entre ce qui le précède et ce qui le suit. */
async function aMonth(): Promise<{ readonly lyon: Place; readonly web: Place }> {
  const lyon = await warehouse();
  const web = await online(lyon);
  const bellecour = await shop();
  await post(at(BEFORE, "23:59"), entry(lyon, "TEE", 10, 1_000_001n));
  // Le premier instant du mois, puis le dernier : tous deux dedans.
  await post(at(FIRST_DAY, "00:00"), entry(bellecour, "TEE", 3, 333_334n));
  await post(at(addDays(FIRST_DAY, 5), "12:00"), {
    kind: "move",
    reason: "allocate",
    itemRef: "TEE",
    quantity: 4,
    from: placeOf(lyon),
    to: placeOf(web),
  });
  await post(
    at(addDays(FIRST_DAY, 6), "12:00"),
    exit(web, "TEE", 2, ONLINE_SALE),
    exit(bellecour, "TEE", 1, "shop_sales"),
    exit(lyon, "TEE", 1, "write_off"),
  );
  await post(
    at(addDays(FIRST_DAY, 7), "12:00"),
    {
      kind: "entryAtAverage",
      reason: "count_adjust",
      unit: "piece",
      itemRef: "TEE",
      quantity: 2,
      place: placeOf(lyon),
    },
    {
      kind: "revaluation",
      reason: "revaluation",
      itemRef: "TEE",
      quantity: 20,
      amountMillicents: 7_001n,
      place: placeOf(lyon),
    },
  );
  await post(at(THIS_MONTH, "00:00", -1), exit(lyon, "TEE", 1, "count_adjust"));
  // La première seconde du mois suivant : dehors.
  await post(at(THIS_MONTH, "00:00"), entry(lyon, "CAP", 1, 41n));
  return { lyon, web };
}

describe("Folie Shop — la valeur du stock dans le temps", () => {
  it("ouverture + mouvements = clôture, aux bornes de Paris, et la suite s'enchaîne", async () => {
    await aMonth();
    const month = await read<{ totals: Flow; items: readonly (Flow & { sku: string })[] }>(
      `period?from=${FIRST_DAY}&to=${LAST_DAY}`,
    );
    const { totals } = month;
    expect(totals.opening).toEqual({ pieces: 10, valueMillicents: "1000001" });
    expect(totals.entries.pieces).toBe(5);
    expect(totals.exits.pieces).toBe(-3);
    expect(totals.losses.pieces).toBe(-2);
    expect(totals.closing.pieces).toBe(10);
    expect(sumOf(totals)).toBe(BigInt(totals.closing.valueMillicents));
    // Sept mille et un : onze pièces sur vingt peuvent encore être en stock.
    expect(totals.revaluationsMillicents).toBe("3851");
    expect(totals.costVariancesMillicents).toBe("3150");
    expect(month.items.map(({ sku }) => sku)).toEqual(["TEE"]);

    for (const [day, expected] of [
      [BEFORE, totals.opening],
      [LAST_DAY, totals.closing],
    ] as const) {
      expect(await read<{ total: Amount }>(`past?day=${day}`)).toMatchObject({ total: expected });
    }
    const since = await read<{ totals: Flow }>(`period?from=${THIS_MONTH}&to=${TODAY}`);
    expect(since.totals.opening).toEqual(totals.closing);
    const held = await expectBooksBalanced();
    expect(BigInt(since.totals.closing.valueMillicents)).toBe(held);
    expect(await read<{ total: Amount }>("current")).toMatchObject({
      total: { pieces: 11, valueMillicents: String(held) },
    });
  });

  it("le coût des ventes et les pertes sont ceux du registre, page par page", async () => {
    await aMonth();
    const days = `from=${FIRST_DAY}&to=${LAST_DAY}`;
    const costs = await read<{
      online: { pieces: number; costMillicents: string };
      shops: { pieces: number; costMillicents: string };
      total: { pieces: number; costMillicents: string };
    }>(`sales-costs?${days}`);
    const { totals } = await read<{ totals: Flow }>(`period?${days}`);
    expect([costs.online.pieces, costs.shops.pieces]).toEqual([2, 1]);
    expect(-BigInt(costs.total.costMillicents)).toBe(BigInt(totals.exits.valueMillicents));

    const [first, second] = [
      await read<{ count: number; total: Amount; items: readonly Amount[] }>(
        `losses?${days}&limit=1`,
      ),
      await read<{ items: readonly (Amount & { reason: string })[] }>(
        `losses?${days}&limit=1&offset=1`,
      ),
    ];
    expect(first).toMatchObject({ count: 2, total: totals.losses });
    expect(second.items).toMatchObject([{ reason: "count_adjust", pieces: -1 }]);
    const listed = [...first.items, ...second.items];
    expect(listed.reduce((sum, loss) => sum + BigInt(loss.valueMillicents), 0n)).toBe(
      BigInt(totals.losses.valueMillicents),
    );
  });

  it("la valeur par emplacement redonne celle de l'article, au millicentime", async () => {
    const { web } = await aMonth();
    const item = await read<{
      pieces: number;
      valueMillicents: string;
      averageMillicents: string;
      article: object | null;
      locations: readonly (Amount & { locationId: string })[];
    }>("items/TEE");
    expect(item).toMatchObject({ pieces: 10, article: null });
    expect(item.locations.reduce((sum, part) => sum + BigInt(part.valueMillicents), 0n)).toBe(
      BigInt(item.valueMillicents),
    );
    expect(item.locations.find(({ locationId }) => locationId === web.id)?.pieces).toBe(2);
    const current = await read<{ locations: readonly Amount[]; count: number }>("current?limit=1");
    expect(current.count).toBe(2);
    expect(current.locations.reduce((sum, part) => sum + BigInt(part.valueMillicents), 0n)).toBe(
      await expectBooksBalanced(),
    );
    expect(await read<object>("items/JAMAIS")).toEqual({
      ...{ sku: "JAMAIS", article: null, pieces: 0, valueMillicents: "0" },
      ...{ averageMillicents: null, locations: [] },
    });
  });

  it("exporte le mois fini, dont les totaux sont ceux de la période", async () => {
    await aMonth();
    const response = await admin()
      .get(`${STOCK_VALUE}/month-export?month=${LAST_MONTH}`)
      .expect(200)
      .expect("Content-Type", /text\/csv; charset=utf-8/)
      .expect("Content-Disposition", new RegExp(`folie-shop-stock-${LAST_MONTH}\\.csv`));
    expect(response.text.startsWith("﻿")).toBe(true);
    const rows = parseCsv(response.text.slice(1)).records.map(({ cells }) => cells);
    const opening = rows.find((row) => row[3] === "Stock au début du mois");
    expect(opening?.slice(8)).toEqual(["10", "10,00"]);
    expect(rows.filter((row) => row[2] === "Arrondi")).toHaveLength(6);

    const refused = await admin()
      .get(`${STOCK_VALUE}/month-export?month=${TODAY.slice(0, 7)}`)
      .expect(400);
    expect(messageOf(refused)).toMatch(/n'est pas fini/);
    await admin().get(`${STOCK_VALUE}/past?day=${TODAY}`).expect(400);
    await admin()
      .get(`${STOCK_VALUE}/period?from=${TODAY}&to=${addDays(TODAY, 1)}`)
      .expect(400);
  });
});

describe("Folie Shop — les écarts de coût et leur document", () => {
  const cost = (shipmentId: string, late: boolean) =>
    created(`${PURCHASING}/shipment-costs/${shipmentId}${late ? "/late" : ""}`, {
      ...{ kind: "freight", amountCents: 1_000, invoiceReference: null, allocation: "pieces" },
    });

  /** Un conteneur dont rien de commandé n'arrive : ses frais n'ont aucun article. */
  async function nothingOrdered(supplierId: string, place: Place, sku: string, other: string) {
    const item = await placedOrder(supplierId, place.id, { sku, pieces: 5, unitPriceMinor: 450 });
    const shipmentId = await created(`${PURCHASING}/shipments`, {
      ...{ reference: "VIDE-1", carrier: null, destinationLocationId: place.id },
      expectedArrivalOn: null,
    });
    const path = `${PURCHASING}/shipments/${shipmentId}`;
    await admin().put(`${path}/lines/${item.itemId}`).send({ pieces: 5 }).expect(204);
    await cost(shipmentId, false);
    await admin().post(`${path}/depart`).send({ departedOn: TODAY }).expect(204);
    await admin().post(`${path}/arrive`).send({ arrivedOn: TODAY }).expect(204);
    const receiptId = await created(`${STOCK}/receipts`, { shipmentId });
    const receipt = `${STOCK}/receipts/${receiptId}`;
    await admin().put(`${receipt}/counts/${other}`).send({ good: 1, damaged: 0 }).expect(204);
    await admin().post(`${receipt}/unexpected/${other}/off-order`).expect(204);
    await admin()
      .put(`${STOCK_VALUE}/receipts/${receiptId}/rates/USD`)
      .send({ perEuro: "1.0832", ratedOn: TODAY, source: "BNP" })
      .expect(204);
    await admin().post(`${receipt}/validate`).expect(204);
    return receiptId;
  }

  it("réunit les écarts écrits et les frais sans article d'une réception, sans les recopier", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const [sku = "", other = ""] = await skus(2);
    const item = await placedOrder(supplierId, place.id, { sku, pieces: 4, unitPriceMinor: 450 });
    const shipmentId = await received(place.id, [[item, 4]], { USD: "1.0832" });

    // Tout repart chez le fournisseur, qui refuse : la valeur sortie est perdue.
    const returnId = await created(`${PURCHASING}/supplier-returns`, { supplierId, orderId: null });
    const back = `${PURCHASING}/supplier-returns/${returnId}`;
    await admin()
      .put(`${back}/lines`)
      .send({ sku, pieces: 4, reason: "defect", locationId: place.id, binId: place.bin })
      .expect(204);
    await admin().post(`${back}/ship`).expect(204);
    await admin().post(`${back}/refuse`).send({ reason: "Hors délai" }).expect(204);
    // Plus une pièce : le frais tardif va tout entier en écart.
    await cost(shipmentId, true);
    const receiptId = await nothingOrdered(supplierId, place, sku, other);

    const written = await ctx.prisma.folieShopStockCostVariance.findMany();
    const listed = await read<{
      count: number;
      totalMillicents: string;
      items: readonly {
        sku: string | null;
        article: { productId: string } | null;
        amountMillicents: string;
        source: { document: object | null };
      }[];
    }>(`variances?from=${TODAY}&to=${TODAY}`);
    expect(listed.items.map(({ source }) => source.document)).toEqual([
      { kind: "supplier_return", id: returnId, reference: expect.stringMatching(/^RF-/) as string },
      { kind: "shipment", id: shipmentId, reference: "MSKU-1" },
      { kind: "receipt", id: receiptId, reference: "VIDE-1" },
    ]);
    expect(listed.items.map((item_) => item_.sku)).toEqual([sku, sku, null]);
    expect(listed.items[0]?.article).not.toBeNull();
    expect(listed.items[2]).toMatchObject({ article: null, amountMillicents: "1000000" });
    // La réception garde son montant seule : la table des écarts ne l'a pas.
    expect([listed.count, written.length]).toEqual([3, 2]);
    expect(BigInt(listed.totalMillicents)).toBe(
      written.reduce((sum, row) => sum + row.amountMillicents, 1_000_000n),
    );
    const { totals } = await read<{ totals: Flow }>(`period?from=${TODAY}&to=${TODAY}`);
    expect(totals.costVariancesMillicents).toBe(listed.totalMillicents);
    expect(sumOf(totals)).toBe(BigInt(totals.closing.valueMillicents));
    await expectBooksBalanced();
  });
});

describe("Folie Shop — sans le droit de la valeur, aucun montant", () => {
  it("le dépôt et les achats lisent tout le reste, et sont refusés partout où c'est valorisé", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const [sku = ""] = await skus(1);
    const item = await placedOrder(supplierId, place.id, { sku, pieces: 4, unitPriceMinor: 7_919 });
    await received(place.id, [[item, 4]], { USD: "1.0832" });
    await stock(place, "TEE", 3, 7_919_003n);
    for (const [key, resource] of [
      ["depot", "folie_shop_stock"],
      ["achats", "folie_shop_purchasing"],
    ] as const) {
      const grants = [{ resource, action: "write" }];
      await admin().post("/admin/staff-roles").send({ key, label: key, grants }).expect(201);
    }
    const keeper = (await staffWithRole(ctx, "magasinier", "depot")).agent;
    const buyer = (await staffWithRole(ctx, "acheteuse", "achats")).agent;
    const days = `from=${TODAY}&to=${TODAY}`;
    for (const path of [
      ...["current", `items/${sku}`, `past?day=${BEFORE}`, `period?${days}`],
      ...[`sales-costs?${days}`, `losses?${days}`, `variances?${days}`],
      `month-export?month=${LAST_MONTH}`,
    ]) {
      await keeper.get(`${STOCK_VALUE}/${path}`).expect(403);
      await buyer.get(`${STOCK_VALUE}/${path}`).expect(403);
    }
    // 79,19 $ à 1,0832 la pièce, et la valeur posée : aucune des deux ne sort.
    const amounts = /illicents|7919|7310|rice"|alue"/;
    const { id: receiptId } =
      jsonBody<readonly { id: string }[]>(
        await keeper.get(`${STOCK}/receipts?status=validated`).expect(200),
      )[0] ?? {};
    for (const path of [
      ...[`items/${sku}`, `on-hand?sku=${sku}`, `locations/${place.id}/items`],
      `receipts/${receiptId ?? ""}`,
    ]) {
      const body = JSON.stringify(
        jsonBody<object>(await keeper.get(`${STOCK}/${path}`).expect(200)),
      );
      expect(body).toContain("mug-0");
      expect(body).not.toMatch(amounts);
    }
    const order = jsonBody<object>(
      await buyer.get(`${PURCHASING}/orders/${item.orderId}`).expect(200),
    );
    expect(JSON.stringify(order)).not.toMatch(amounts);
  });
});
