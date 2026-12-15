/**
 * E2E des **coûts connus après la réception** de la Folie Shop — factures
 * fournisseur, rapprochement, frais tardifs, revalorisations et écarts de coût
 * (`documentation/folie-shop/plan-stock.md`, § 4.5–4.7, § 9.2, § 11, lot S7).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : deux
 * validations lancées ensemble ne revalorisent qu'une fois ; deux factures de
 * la même commande validées ensemble ne recouvrent pas les mêmes pièces ; un
 * frais, une facture et une vente qui se croisent ne s'interbloquent pas ; la
 * base fige une facture validée et un écart écrit ; seul le droit de la valeur
 * voit une facture.
 *
 * Chaque scène finit par comparer la somme du registre à la valeur tenue.
 */
import { instantToLocal } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../src/folie-shop/stock/ledger/application/post-stock-movements.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { purchasingScene, PURCHASING, type OrderedItem } from "./folie-shop-purchasing-scene.js";
import { messageOf, statuses, stockScene } from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const INVOICES = `${PURCHASING}/supplier-invoices`;
const COSTS = `${PURCHASING}/shipment-costs`;
const TODAY = instantToLocal(new Date()).day;

interface InvoiceRead {
  readonly status: string;
  readonly totalMinor: number;
  readonly lines: readonly {
    readonly received: number;
    readonly invoicedBefore: number;
    readonly awaitsReceipt: boolean;
    readonly gaps: readonly {
      readonly kind: string;
      readonly pieces: number;
      readonly accepted: object | null;
    }[];
  }[];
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

const { admin, created, warehouse, expectBooksBalanced } = stockScene(() => ctx);
const { supplier, skus, placedOrder, received } = purchasingScene(() => ctx);

const draft = (supplierId: string, number = "NB-001", currencyCode = "USD") =>
  created(INVOICES, { supplierId, number, issuedOn: TODAY, currencyCode });

const setLine = (id: string, item: OrderedItem, pieces: number, unitPriceMinor: number) =>
  admin().put(`${INVOICES}/${id}/lines/${item.itemId}`).send({ pieces, unitPriceMinor });

const accept = (id: string, item: OrderedItem, kind: string, pieces: number) =>
  admin()
    .put(`${INVOICES}/${id}/lines/${item.itemId}/accepted-gap`)
    .send({ kind, pieces, reason: "Accord de Mme Li" });

const validate = (id: string) => admin().post(`${INVOICES}/${id}/validate`);

const read = async (id: string): Promise<InvoiceRead> =>
  jsonBody<InvoiceRead>(await admin().get(`${INVOICES}/${id}`).expect(200));

const late = (shipmentId: string, amountCents: number, allocation = "value") =>
  admin()
    .post(`${COSTS}/${shipmentId}/late`)
    .set(INTENT_KEY, freshIntent())
    .send({ kind: "forwarding", amountCents, invoiceReference: "TR-88", allocation });

/** Une facture d'une ligne dont chaque écart est accepté, prête à valider. */
async function ready(
  supplierId: string,
  number: string,
  item: OrderedItem,
  pieces: number,
  unitPriceMinor: number,
): Promise<string> {
  const id = await draft(supplierId, number);
  await setLine(id, item, pieces, unitPriceMinor).expect(204);
  for (const gap of (await read(id)).lines[0]?.gaps ?? []) {
    await accept(id, item, gap.kind, gap.pieces).expect(204);
  }
  return id;
}

/** Des pièces sorties par la porte unique du registre : une vente de boutique. */
const sell = (place: { id: string; bin: string }, sku: string, quantity: number) =>
  ctx.app.get(CommandBus).execute<PostStockMovementsCommand, void>(
    new PostStockMovementsCommand({ type: "e2e", id: freshIntent() }, [
      {
        kind: "exit",
        reason: "shop_sales",
        itemRef: sku,
        quantity,
        place: { locationId: place.id, binId: place.bin },
      },
    ]),
  );

const revaluations = () =>
  ctx.prisma.folieShopStockMovement.findMany({
    where: { reason: "revaluation" },
    orderBy: [{ itemRef: "asc" }, { valueMillicents: "desc" }],
  });
const variances = () =>
  ctx.prisma.folieShopStockCostVariance.findMany({ orderBy: [{ itemRef: "asc" }] });
const sum = (rows: readonly bigint[]) => rows.reduce((total, row) => total + row, 0n);

/** Dix mugs à 4,50 $, commandés et tous reçus au dollar à 1,0832. */
async function tenReceived() {
  const [supplierId, place] = [await supplier(), await warehouse()];
  const [sku = ""] = await skus(1);
  const item = await placedOrder(supplierId, place.id, { sku, pieces: 10, unitPriceMinor: 450 });
  const shipmentId = await received(place.id, [[item, 10]], { USD: "1.0832" });
  return { supplierId, place, sku, item, shipmentId };
}
/** 45,00 $ ÷ 1,0832. */
const TEN_MUGS = 4_154_357n;

describe("Folie Shop — un frais connu après la réception", () => {
  it("revalorise ce qui peut encore être en stock, laisse le reste en écart, au millicentime", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const [skuA = "", skuB = ""] = await skus(2);
    const line = { pieces: 10, unitPriceMinor: 450 };
    const first = await placedOrder(supplierId, place.id, { ...line, sku: skuA });
    const second = await placedOrder(supplierId, place.id, { ...line, sku: skuB });
    const shipmentId = await received(
      place.id,
      [
        [first, 10],
        [second, 5],
      ],
      { USD: "1.0832" },
    );
    const before = await expectBooksBalanced();
    await sell(place, skuA, 7);
    const sold = before - (await expectBooksBalanced());

    const id = jsonBody<{ id: string }>(await late(shipmentId, 10_001, "pieces").expect(201)).id;

    // 100,01 € sur 15 pièces : 66,67333 et 33,33667 ; il reste 3 des 10 mugs A.
    const moved = await revaluations();
    expect(moved).toMatchObject([
      { itemRef: skuA, delta: 0, valueMillicents: 2_000_200n, sourceId: id, binId: place.bin },
      { itemRef: skuB, delta: 0, valueMillicents: 3_333_667n, sourceId: id },
    ]);
    const left = await variances();
    expect(left).toMatchObject([
      { itemRef: skuA, amountMillicents: 4_667_133n, sourceType: "folie_shop_landed_cost" },
    ]);
    const spread = [
      ...moved.map((row) => row.valueMillicents),
      ...left.map((row) => row.amountMillicents),
    ];
    expect(sum(spread)).toBe(10_001_000n);
    expect(await expectBooksBalanced()).toBe(before - sold + 2_000_200n + 3_333_667n);

    const costs = await admin().get(`${COSTS}/${shipmentId}`).expect(200);
    expect(jsonBody<object>(costs)).toMatchObject({ totalCents: 10_001, costs: [{ late: true }] });
    await admin().post(`${COSTS}/${shipmentId}/${id}/withdraw`).expect(409);
    await expect(
      ctx.prisma.folieShopLandedCost.update({ where: { id }, data: { withdrawnAt: new Date() } }),
    ).rejects.toThrow(/ne change pas/);
  });

  it("se refuse avant la réception, et tout part en écart quand plus rien n'est en stock", async () => {
    const { place, sku, shipmentId } = await tenReceived();
    const planned = await created(`${PURCHASING}/shipments`, {
      reference: "MSKU-9",
      carrier: null,
      destinationLocationId: place.id,
      expectedArrivalOn: null,
    });
    expect(messageOf(await late(planned, 100).expect(409))).toContain("MSKU-9");
    await sell(place, sku, 10);
    await late(shipmentId, 333).expect(201);
    expect(await revaluations()).toEqual([]);
    expect(await variances()).toMatchObject([{ itemRef: sku, amountMillicents: 333_000n }]);
    expect(await expectBooksBalanced()).toBe(0n);
    await expect(
      ctx.prisma.folieShopStockCostVariance.updateMany({ data: { amountMillicents: 1n } }),
    ).rejects.toThrow(/ajout seul/);
  });
});

describe("Folie Shop — une facture et son rapprochement", () => {
  it("chaque pièce facturée prend le taux de la réception où elle est entrée", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const [sku = ""] = await skus(1);
    const item = await placedOrder(supplierId, place.id, { sku, pieces: 10, unitPriceMinor: 450 });
    await received(place.id, [[item, 6]], { USD: "1.0832" });
    const first = await ready(supplierId, "NB-001", item, 8, 490);
    expect((await read(first)).lines).toMatchObject([{ received: 6, awaitsReceipt: true }]);
    const waiting = await validate(first).expect(409);
    expect(messageOf(waiting)).toMatch(/PO-.*Réceptionnez/);
    expect(await revaluations()).toEqual([]);

    await received(place.id, [[item, 4]], { USD: "1.10" });
    expect(messageOf(await validate(first).expect(409))).toContain("non facturée");
    await accept(first, item, "uninvoiced", 1).expect(409);
    await accept(first, item, "uninvoiced", 2).expect(204);
    await validate(first).expect(204);

    const second = await ready(supplierId, "NB-002", item, 2, 430);
    expect((await read(second)).lines).toMatchObject([{ invoicedBefore: 8, received: 10 }]);
    await validate(second).expect(204);

    // 6 × 0,40 $ à 1,0832, 2 × 0,40 $ à 1,10, puis les deux dernières à −0,20 $.
    expect((await revaluations()).map((row) => row.valueMillicents)).toEqual([
      221_566n,
      72_727n,
      -36_364n,
    ]);
    expect(await variances()).toEqual([]);
    // 27,00 $ à 1,0832 et 18,00 $ à 1,10.
    expect(await expectBooksBalanced()).toBe(2_492_614n + 1_636_364n + 257_929n);

    const due = await admin().get(`${INVOICES}/liabilities`).expect(200);
    expect(jsonBody<readonly object[]>(due)).toEqual([
      {
        supplierId,
        supplierName: "Atelier Ningbo",
        currencyCode: "USD",
        currencyExponent: 2,
        invoices: 2,
        invoicedMinor: "4780",
      },
    ]);
  });

  it("la commande soldée n'attend plus rien : seul le reçu revalorise", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const [sku = ""] = await skus(1);
    const item = await placedOrder(supplierId, place.id, { sku, pieces: 10, unitPriceMinor: 450 });
    await received(place.id, [[item, 6]], { USD: "1.0832" });
    const id = await ready(supplierId, "NB-001", item, 10, 490);
    await validate(id).expect(409);
    await admin().post(`${PURCHASING}/orders/${item.orderId}/close`).expect(204);
    await validate(id).expect(204);
    expect((await revaluations()).map((row) => row.valueMillicents)).toEqual([221_566n]);
    expect((await read(id)).lines).toMatchObject([
      {
        received: 6,
        gaps: [
          { kind: "unreceived", pieces: 4 },
          { kind: "price", pieces: 10 },
        ],
      },
    ]);
    await expectBooksBalanced();
  });

  it("une commande d'un autre fournisseur, d'une autre devise ou en brouillon ne s'y rattache pas", async () => {
    const { supplierId, place, sku, item } = await tenReceived();
    const osaka = await supplier("Osaka Print", "JPY");
    const foreign = await placedOrder(osaka, place.id, { sku, pieces: 1, unitPriceMinor: 900 });
    const id = await draft(supplierId);
    await setLine(id, foreign, 1, 900).expect(409);
    const euros = await draft(supplierId, "NB-002", "eur");
    expect(messageOf(await setLine(euros, item, 1, 450).expect(409))).toMatch(/USD.*EUR/);
    await setLine(id, item, 0, 450).expect(400);
    await validate(id).expect(409);
    await admin().get(`${INVOICES}/inconnue`).expect(404);
  });

  it("un fournisseur ne s'archive pas avec une facture non validée, qui se nomme", async () => {
    const supplierId = await supplier();
    const id = await draft(supplierId, "NB-404");
    const archive = () => admin().post(`${PURCHASING}/suppliers/${supplierId}/archive`);
    expect(messageOf(await archive().expect(409))).toContain("NB-404");
    await admin().post(`${INVOICES}/${id}/cancel`).expect(204);
    await admin().post(`${INVOICES}/${id}/cancel`).expect(204);
    await archive().expect(204);
  });

  it("validée, la base la fige, elle et ce qu'elle porte", async () => {
    const { supplierId, item } = await tenReceived();
    const id = await ready(supplierId, "NB-001", item, 10, 490);
    await validate(id).expect(204);
    await setLine(id, item, 9, 490).expect(409);
    await admin().post(`${INVOICES}/${id}/cancel`).expect(409);
    const writes = [
      ctx.prisma.folieShopSupplierInvoice.updateMany({ data: { number: "X" } }),
      ctx.prisma.folieShopSupplierInvoice.deleteMany(),
      ctx.prisma.folieShopSupplierInvoiceLine.updateMany({ data: { pieces: 1 } }),
      ctx.prisma.folieShopSupplierInvoiceGap.deleteMany(),
    ];
    for (const result of await Promise.allSettled(writes)) {
      expect(result.status).toBe("rejected");
    }
  });
});

describe("Folie Shop — les gestes lancés ensemble", () => {
  it("deux validations de la même facture : une seule revalorise", async () => {
    const { supplierId, item } = await tenReceived();
    const id = await ready(supplierId, "NB-001", item, 10, 490);
    expect(statuses(await Promise.all([validate(id), validate(id)]))).toEqual([204, 409]);
    // 4,00 $ ÷ 1,0832.
    expect((await revaluations()).map((row) => row.valueMillicents)).toEqual([369_276n]);
    expect(await expectBooksBalanced()).toBe(TEN_MUGS + 369_276n);
  });

  it("deux factures de la même commande : chaque réception n'est couverte qu'une fois", async () => {
    const [supplierId, place] = [await supplier(), await warehouse()];
    const [sku = ""] = await skus(1);
    const item = await placedOrder(supplierId, place.id, { sku, pieces: 10, unitPriceMinor: 450 });
    await received(place.id, [[item, 5]], { USD: "1.0832" });
    await received(place.id, [[item, 5]], { USD: "1.10" });
    const first = await ready(supplierId, "NB-001", item, 5, 490);
    const second = await ready(supplierId, "NB-002", item, 5, 490);
    expect(statuses(await Promise.all([validate(first), validate(second)]))).toEqual([204, 204]);
    // 2,00 $ à chacun des deux taux, dans un ordre ou dans l'autre.
    expect((await revaluations()).map((row) => row.valueMillicents)).toEqual([184_638n, 181_818n]);
    await expectBooksBalanced();
  });

  it("une facture, un frais tardif et une vente se croisent sans s'interbloquer ni rien perdre", async () => {
    const { supplierId, place, sku, item, shipmentId } = await tenReceived();
    const id = await ready(supplierId, "NB-001", item, 10, 490);
    const [validated, added, sale] = await Promise.allSettled([
      validate(id),
      late(shipmentId, 1_234),
      sell(place, sku, 6),
    ]);
    expect(validated).toMatchObject({ status: "fulfilled", value: { status: 204 } });
    expect(added).toMatchObject({ status: "fulfilled", value: { status: 201 } });
    expect(sale.status).toBe("fulfilled");
    const spread = [
      ...(await revaluations()).map((row) => row.valueMillicents),
      ...(await variances()).map((row) => row.amountMillicents),
    ];
    expect(sum(spread)).toBe(369_276n + 1_234_000n);
    await expectBooksBalanced();
  });

  it("le même numéro saisi deux fois : une seule facture", async () => {
    const supplierId = await supplier();
    const open = (number: string) =>
      admin()
        .post(INVOICES)
        .set(INTENT_KEY, freshIntent())
        .send({ supplierId, number, issuedOn: TODAY, currencyCode: "USD" });
    expect(statuses(await Promise.all([open("NB-001"), open("nb-001")]))).toEqual([201, 409]);
    await expect(
      ctx.prisma.folieShopSupplierInvoice.create({
        data: {
          id: "x",
          supplierId,
          number: "Nb-001",
          issuedOn: new Date(),
          currencyCode: "USD",
          draftedAt: new Date(),
        },
      }),
    ).rejects.toThrow();
  });
});

describe("Folie Shop — les droits de la facture", () => {
  it("ni le dépôt ni les achats n'en voient une, et le journal ne dit aucun montant", async () => {
    const { supplierId, item, shipmentId } = await tenReceived();
    const id = await ready(supplierId, "NB-001", item, 10, 7_919);
    await validate(id).expect(204);
    await late(shipmentId, 6_143).expect(201);
    const role = (key: string, resource: string) =>
      admin()
        .post("/admin/staff-roles")
        .send({ key, label: key, grants: [{ resource, action: "write" }] })
        .expect(201);
    await role("depot", "folie_shop_stock");
    await role("achats", "folie_shop_purchasing");
    for (const [sub, key] of [
      ["magasinier", "depot"],
      ["acheteuse", "achats"],
    ] as const) {
      const { agent } = await staffWithRole(ctx, sub, key);
      await agent.get(INVOICES).expect(403);
      await agent.get(`${INVOICES}/${id}`).expect(403);
      await agent.get(`${INVOICES}/liabilities`).expect(403);
      await agent.post(`${INVOICES}/${id}/validate`).expect(403);
      await agent
        .post(`${COSTS}/${shipmentId}/late`)
        .set(INTENT_KEY, freshIntent())
        .send({ kind: "other", amountCents: 1, invoiceReference: null })
        .expect(403);
    }
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "folie_shop_s" } },
    });
    expect(facts.map((fact) => fact.type)).toEqual(
      expect.arrayContaining([
        "folie_shop_supplier_invoice.validated",
        "folie_shop_shipment.late_cost_added",
      ]),
    );
    expect(JSON.stringify(facts.map((fact) => fact.payload))).not.toMatch(/7919|6143|Mme Li/);
  });
});
