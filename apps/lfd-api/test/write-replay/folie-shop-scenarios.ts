import { addDays, instantToLocal } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../../src/folie-shop/stock/ledger/application/post-stock-movements.js";
import { OnlineSaleDesk } from "../../src/folie-shop/stock/channels/index.js";
import { jsonBody, type E2eContext } from "../e2e-harness.js";
import { INTENT_KEY, freshIntent } from "../intent-key.js";
import { routeKey, STAFF, type ScenarioSet } from "./scenario.js";

const SUPPLIERS = "/folie-shop/admin/purchasing/suppliers";
const ORDERS = "/folie-shop/admin/purchasing/orders";

const SHIPMENTS = "/folie-shop/admin/purchasing/shipments";

const SUPPLIER_BODY = {
  name: "Atelier Ningbo",
  countryCode: "CN",
  contact: null,
  currencyCode: "USD",
  manufacturingLeadDays: 30,
  transitLeadDays: 40,
};

/** Un fournisseur déclaré par la vraie route ; son identifiant. */
async function seededSupplier(ctx: E2eContext): Promise<string> {
  const created = await ctx
    .asSub(STAFF)
    .post(SUPPLIERS)
    .set(INTENT_KEY, freshIntent())
    .send(SUPPLIER_BODY)
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}

/** Une déclinaison d'un mug en brouillon, par les vraies routes du catalogue ; son SKU. */
async function seededSku(ctx: E2eContext): Promise<string> {
  const category = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/categories")
    .set(INTENT_KEY, freshIntent())
    .send({
      name: { fr: "Mugs" },
      parentId: null,
      slug: "mugs",
      template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
    })
    .expect(201);
  const product = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/products")
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr: "Mug Folie" }, categoryId: jsonBody<{ id: string }>(category).id })
    .expect(201);
  const read = await ctx
    .asSub(STAFF)
    .get(`/folie-shop/admin/products/${jsonBody<{ id: string }>(product).id}`)
    .expect(200);
  return jsonBody<{ variants: readonly { sku: string }[] }>(read).variants[0]?.sku ?? "";
}

/** Un brouillon de commande vers un entrepôt neuf ; son identifiant. */
async function seededOrder(ctx: E2eContext): Promise<string> {
  const warehouse = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/stock/locations")
    .set(INTENT_KEY, freshIntent())
    .send({ kind: "warehouse", name: "Entrepôt de Lyon" })
    .expect(201);
  const created = await ctx
    .asSub(STAFF)
    .post(ORDERS)
    .set(INTENT_KEY, freshIntent())
    .send({
      supplierId: await seededSupplier(ctx),
      destinationLocationId: jsonBody<{ id: string }>(warehouse).id,
      estimatedArrivalOn: null,
      supplierReference: null,
    })
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}

/** Un entrepôt neuf ; son identifiant. */
async function seededWarehouse(ctx: E2eContext): Promise<string> {
  const created = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/stock/locations")
    .set(INTENT_KEY, freshIntent())
    .send({ kind: "warehouse", name: "Entrepôt des conteneurs" })
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}

const shipmentBody = (destinationLocationId: string) => ({
  reference: "MSKU-1234565",
  carrier: null,
  destinationLocationId,
  expectedArrivalOn: null,
});

/** Un conteneur prévu, vide ; son identifiant. */
async function seededShipment(ctx: E2eContext): Promise<string> {
  const created = await ctx
    .asSub(STAFF)
    .post(SHIPMENTS)
    .set(INTENT_KEY, freshIntent())
    .send(shipmentBody(await seededWarehouse(ctx)))
    .expect(201);
  return jsonBody<{ id: string }>(created).id;
}

/** Une commande passée de dix pièces d'un SKU ; son fournisseur, ce SKU et son article. */
async function seededPlacedOrder(ctx: E2eContext): Promise<{
  supplierId: string;
  sku: string;
  itemId: string;
}> {
  const sku = await seededSku(ctx);
  const orderId = await seededOrder(ctx);
  const line = await ctx
    .asSub(STAFF)
    .post(`${ORDERS}/${orderId}/lines/pieces`)
    .set(INTENT_KEY, freshIntent())
    .send({ sku, pieces: 10 })
    .expect(201);
  await ctx
    .asSub(STAFF)
    .put(
      `/folie-shop/admin/purchasing/order-prices/${orderId}/lines/${jsonBody<{ id: string }>(line).id}`,
    )
    .send({ unitPriceMinor: 450 })
    .expect(204);
  await ctx.asSub(STAFF).post(`${ORDERS}/${orderId}/place`).expect(204);
  const order = await ctx.asSub(STAFF).get(`${ORDERS}/${orderId}`).expect(200);
  const { supplierId, lines } = jsonBody<{
    supplierId: string;
    lines: readonly { items: readonly { id: string }[] }[];
  }>(order);
  return { supplierId, sku, itemId: lines[0]?.items[0]?.id ?? "" };
}

/** Un conteneur arrivé, chargé des dix pièces d'une commande passée ; son identifiant. */
async function seededArrivedShipment(ctx: E2eContext): Promise<string> {
  const { itemId } = await seededPlacedOrder(ctx);
  const path = `${SHIPMENTS}/${await seededShipment(ctx)}`;
  const today = instantToLocal(new Date()).day;
  await ctx.asSub(STAFF).put(`${path}/lines/${itemId}`).send({ pieces: 10 }).expect(204);
  await ctx.asSub(STAFF).post(`${path}/depart`).send({ departedOn: today }).expect(204);
  await ctx.asSub(STAFF).post(`${path}/arrive`).send({ arrivedOn: today }).expect(204);
  return path.slice(SHIPMENTS.length + 1);
}

const SHIPMENT_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/purchasing/shipment/http/admin-shipments.controller.ts", "plan")]: async ({
    ctx,
  }) => ({ sub: STAFF, path: SHIPMENTS, body: shipmentBody(await seededWarehouse(ctx)) }),
  [routeKey("folie-shop/purchasing/landed-cost/http/admin-landed-costs.controller.ts", "add")]:
    async ({ ctx }) => ({
      sub: STAFF,
      path: `/folie-shop/admin/purchasing/shipment-costs/${await seededShipment(ctx)}`,
      body: { kind: "freight", amountCents: 125_000, invoiceReference: null },
    }),
  [routeKey("folie-shop/purchasing/packing-list/http/admin-packing-lists.controller.ts", "import")]:
    async ({ ctx }) => {
      const { supplierId, sku } = await seededPlacedOrder(ctx);
      return {
        sub: STAFF,
        path: `${SHIPMENTS}/${await seededShipment(ctx)}/packing-lists`,
        fields: {
          request: JSON.stringify({
            supplierId,
            columns: { carton: "CTN", pieces: "QTY", code: "SKU" },
          }),
        },
        files: [
          {
            field: "file",
            content: Buffer.from(`CTN,SKU,QTY\nC1,${sku},10\n`),
            filename: "liste.csv",
            contentType: "text/csv",
          },
        ],
      };
    },
};

/** Un conteneur reçu en entier, son dollar au taux du jour ; son identifiant. */
async function seededReceivedShipment(ctx: E2eContext): Promise<string> {
  const shipmentId = await seededArrivedShipment(ctx);
  const opened = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/stock/receipts")
    .set(INTENT_KEY, freshIntent())
    .send({ shipmentId, binId: null })
    .expect(201);
  const { id } = jsonBody<{ id: string }>(opened);
  const path = `/folie-shop/admin/stock/receipts/${id}`;
  const { lines } = jsonBody<{ lines: readonly { sku: string }[] }>(
    await ctx.asSub(STAFF).get(path).expect(200),
  );
  await ctx
    .asSub(STAFF)
    .put(`${path}/counts/${lines[0]?.sku ?? ""}`)
    .send({ good: 10, damaged: 0 })
    .expect(204);
  await ctx
    .asSub(STAFF)
    .put(`/folie-shop/admin/stock-value/receipts/${id}/rates/USD`)
    .send({ perEuro: "1.0832", ratedOn: instantToLocal(new Date()).day, source: "BCE" })
    .expect(204);
  await ctx.asSub(STAFF).post(`${path}/validate`).expect(204);
  return shipmentId;
}

const INVOICE_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/purchasing/landed-cost/http/admin-landed-costs.controller.ts", "addLate")]:
    async ({ ctx }) => ({
      sub: STAFF,
      path: `/folie-shop/admin/purchasing/shipment-costs/${await seededReceivedShipment(ctx)}/late`,
      body: { kind: "forwarding", amountCents: 48_200, invoiceReference: null },
    }),
  [routeKey(
    "folie-shop/purchasing/supplier-invoice/http/admin-supplier-invoices.controller.ts",
    "draft",
  )]: async ({ ctx }) => ({
    sub: STAFF,
    path: "/folie-shop/admin/purchasing/supplier-invoices",
    body: {
      supplierId: await seededSupplier(ctx),
      number: "NB-001",
      issuedOn: instantToLocal(new Date()).day,
      currencyCode: "USD",
    },
  }),
  [routeKey(
    "folie-shop/purchasing/supplier-return/http/admin-supplier-returns.controller.ts",
    "draft",
  )]: async ({ ctx }) => ({
    sub: STAFF,
    path: "/folie-shop/admin/purchasing/supplier-returns",
    body: { supplierId: await seededSupplier(ctx), orderId: null },
  }),
};

const RECEIPT_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/stock/receipt/http/admin-stock-receipts.controller.ts", "open")]: async ({
    ctx,
  }) => ({
    sub: STAFF,
    path: "/folie-shop/admin/stock/receipts",
    body: { shipmentId: await seededArrivedShipment(ctx), binId: null },
  }),
};

const STOCK_LOCATIONS = "/folie-shop/admin/stock/locations";
const STOCKED_SKU = "TSH-001-M";

/** Une boutique neuve. */
async function seededShop(ctx: E2eContext) {
  const shop = await ctx
    .asSub(STAFF)
    .post(STOCK_LOCATIONS)
    .set(INTENT_KEY, freshIntent())
    .send({ kind: "shop", name: "Boutique Bellecour" })
    .expect(201);
  return { locationId: jsonBody<{ id: string }>(shop).id };
}

/** Le même stock, pour un article que le catalogue connaît : un seuil ne se pose que sur lui. */
async function seededCatalogueStock(ctx: E2eContext) {
  const sku = await seededSku(ctx);
  return { ...(await seededStock(ctx, sku)), sku };
}

/** Dix pièces à l'adresse de naissance d'un entrepôt neuf, et une seconde adresse. */
async function seededStock(ctx: E2eContext, sku = STOCKED_SKU) {
  const locationId = await seededWarehouse(ctx);
  const added = await ctx
    .asSub(STAFF)
    .post(`${STOCK_LOCATIONS}/${locationId}/bins`)
    .set(INTENT_KEY, freshIntent())
    .send({ code: "A-1" })
    .expect(201);
  const view = await ctx.asSub(STAFF).get(`${STOCK_LOCATIONS}/${locationId}`).expect(200);
  const { bins } = jsonBody<{ bins: readonly { id: string; founding: boolean }[] }>(view);
  const binId = bins.find((bin) => bin.founding)?.id ?? "";
  await ctx.app.get(CommandBus).execute<PostStockMovementsCommand, void>(
    new PostStockMovementsCommand({ type: "e2e", id: freshIntent() }, [
      {
        kind: "entry",
        reason: "receipt",
        itemRef: sku,
        unit: "piece",
        quantity: 10,
        valueMillicents: 10_000n,
        place: { locationId, binId },
      },
    ]),
  );
  return { locationId, binId, otherBinId: jsonBody<{ id: string }>(added).id };
}

const STOCK_MOVE_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/stock/transfer/http/admin-stock-transfers.controller.ts", "draft")]:
    async ({ ctx }) => {
      const shop = await ctx
        .asSub(STAFF)
        .post(STOCK_LOCATIONS)
        .set(INTENT_KEY, freshIntent())
        .send({ kind: "shop", name: "Boutique Bellecour" })
        .expect(201);
      return {
        sub: STAFF,
        path: "/folie-shop/admin/stock/transfers",
        body: {
          originLocationId: await seededWarehouse(ctx),
          destinationLocationId: jsonBody<{ id: string }>(shop).id,
          expectedArrivalOn: null,
          lines: [{ sku: STOCKED_SKU, quantity: 1 }],
        },
      };
    },
  [routeKey("folie-shop/stock/allocation/http/admin-stock-allocations.controller.ts", "move")]:
    async ({ ctx }) => {
      const { locationId, binId } = await seededStock(ctx);
      const online = await ctx
        .asSub(STAFF)
        .post(`${STOCK_LOCATIONS}/online`)
        .set(INTENT_KEY, freshIntent())
        .send({ name: "En ligne", hostId: locationId })
        .expect(201);
      return {
        sub: STAFF,
        path: "/folie-shop/admin/stock/allocations",
        body: {
          onlineLocationId: jsonBody<{ id: string }>(online).id,
          direction: "allocate",
          lines: [{ binId, sku: STOCKED_SKU, quantity: 2 }],
        },
      };
    },
  [routeKey("folie-shop/stock/bin-move/http/admin-stock-bin-moves.controller.ts", "move")]: async ({
    ctx,
  }) => {
    const { locationId, binId, otherBinId } = await seededStock(ctx);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/stock/bin-moves",
      body: {
        locationId,
        lines: [{ sku: STOCKED_SKU, fromBinId: binId, toBinId: otherBinId, quantity: 2 }],
      },
    };
  },
};

/** Une boutique neuve qui a vendu une pièce de trop : un écart ouvert. Son identifiant. */
async function seededShopSales(ctx: E2eContext) {
  const shop = await ctx
    .asSub(STAFF)
    .post(STOCK_LOCATIONS)
    .set(INTENT_KEY, freshIntent())
    .send({ kind: "shop", name: "Boutique Bellecour" })
    .expect(201);
  const locationId = jsonBody<{ id: string }>(shop).id;
  return {
    locationId,
    soldOn: instantToLocal(new Date()).day,
    lines: [{ sku: await seededSku(ctx), quantity: 1 }],
  };
}

const STOCK_STATEMENT_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/stock/count/http/admin-stock-counts.controller.ts", "open")]: async ({
    ctx,
  }) => {
    const { locationId } = await seededStock(ctx);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/stock/counts",
      body: { locationId, scope: { kind: "all" } },
    };
  },
  [routeKey("folie-shop/stock/write-off/http/admin-stock-write-offs.controller.ts", "declare")]:
    async ({ ctx }) => {
      const { locationId, binId } = await seededStock(ctx);
      return {
        sub: STAFF,
        path: "/folie-shop/admin/stock/write-offs",
        body: {
          locationId,
          reason: "damaged",
          note: null,
          lines: [{ binId, sku: STOCKED_SKU, quantity: 1 }],
        },
      };
    },
  [routeKey("folie-shop/stock/shop-sales/http/admin-shop-sales.controller.ts", "record")]: async ({
    ctx,
  }) => ({
    sub: STAFF,
    path: "/folie-shop/admin/stock/shop-sales",
    body: await seededShopSales(ctx),
  }),
  [routeKey("folie-shop/stock/discrepancy/http/admin-stock-discrepancies.controller.ts", "count")]:
    async ({ ctx }) => {
      const sales = await seededShopSales(ctx);
      await ctx
        .asSub(STAFF)
        .post("/folie-shop/admin/stock/shop-sales")
        .set(INTENT_KEY, freshIntent())
        .send(sales)
        .expect(201);
      return {
        sub: STAFF,
        path: "/folie-shop/admin/stock/discrepancies/count",
        body: { locationId: sales.locationId, skus: null },
      };
    },
};

/** Ce qui part d'une proposition calculée : un réassort, l'inventaire tournant (§ 10.1, § 10.4). */
const STOCK_PROPOSAL_SCENARIOS: ScenarioSet = {
  [routeKey(
    "folie-shop/stock/replenishment/http/admin-replenishment-proposals.controller.ts",
    "draft",
  )]: async ({ ctx }) => {
    const { locationId, sku } = await seededCatalogueStock(ctx);
    const { locationId: shopId } = await seededShop(ctx);
    await ctx
      .asSub(STAFF)
      .put("/folie-shop/admin/stock/replenishment-rules")
      .send({ locationId: shopId, lines: [{ sku, minimum: 1, target: 2 }] })
      .expect(204);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/stock/replenishment-proposals/draft",
      body: { originLocationId: locationId, destinationLocationId: shopId },
    };
  },
  [routeKey("folie-shop/stock/cycle-count/http/admin-cycle-counts.controller.ts", "open")]: async ({
    ctx,
  }) => {
    const { locationId } = await seededStock(ctx);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/stock/cycle-counts/open",
      body: { warehouseId: locationId, skus: [STOCKED_SKU] },
    };
  },
};

const SEASONS = "/folie-shop/admin/purchasing/seasons";
const SEASON_BUDGETS = "/folie-shop/admin/purchasing/season-budgets";

/** Une saison en vente dans un mois, achetée depuis un mois. */
function seasonBody() {
  const { day } = instantToLocal(new Date());
  return {
    code: "PE27",
    buyingFrom: addDays(day, -30),
    buyingTo: addDays(day, 30),
    salesFrom: addDays(day, 30),
    salesTo: addDays(day, 150),
  };
}

/** Une saison neuve ; son identifiant. */
async function seededSeason(ctx: E2eContext): Promise<string> {
  const season = await ctx
    .asSub(STAFF)
    .post(SEASONS)
    .set(INTENT_KEY, freshIntent())
    .send(seasonBody())
    .expect(201);
  return jsonBody<{ id: string }>(season).id;
}

/** Un brouillon chiffré d'une saison sans aucun budget à dépenser ; son identifiant. */
async function seededOverBudgetOrder(ctx: E2eContext): Promise<string> {
  const [sku, orderId, seasonId] = [
    await seededSku(ctx),
    await seededOrder(ctx),
    await seededSeason(ctx),
  ];
  const { product } = await ctx.prisma.folieShopVariant.findUniqueOrThrow({
    where: { sku },
    select: { product: { select: { categoryId: true } } },
  });
  const staff = () => ctx.asSub(STAFF);
  const line = await staff()
    .post(`${ORDERS}/${orderId}/lines/pieces`)
    .set(INTENT_KEY, freshIntent())
    .send({ sku, pieces: 10 })
    .expect(201);
  const lineId = jsonBody<{ id: string }>(line).id;
  await staff()
    .put(`/folie-shop/admin/purchasing/order-prices/${orderId}/lines/${lineId}`)
    .send({ unitPriceMinor: 450 })
    .expect(204);
  await staff().put(`${ORDERS}/${orderId}/season`).send({ seasonId }).expect(204);
  await staff()
    .put(`${SEASON_BUDGETS}/${seasonId}/categories/${product.categoryId}`)
    .send({ budgetCents: 0 })
    .expect(204);
  return orderId;
}

/** Une saison, son budget, et la commande que son plan de ventes propose (§ 10.3, § 10.3 bis). */
const PLANNING_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/purchasing/planning/season/http/admin-seasons.controller.ts", "declare")]:
    () => Promise.resolve({ sub: STAFF, path: SEASONS, body: seasonBody() }),
  [routeKey(
    "folie-shop/purchasing/planning/budget/http/admin-season-budgets.controller.ts",
    "accept",
  )]: async ({ ctx }) => ({
    sub: STAFF,
    path: `${SEASON_BUDGETS}/orders/${await seededOverBudgetOrder(ctx)}/accept`,
    // Dix pièces à 4,50 $, sans taux de plan : ce que l'écran montre ne se compare pas.
    body: {
      seen: [
        {
          categoryId: (await ctx.prisma.folieShopProduct.findFirstOrThrow()).categoryId,
          budgetCents: 0,
          overrunCents: null,
          countedCents: 0,
          uncounted: [{ currencyCode: "USD", amountMinor: 4_500 }],
        },
      ],
    },
  }),
  [routeKey(
    "folie-shop/purchasing/planning/proposal/http/admin-purchase-proposals.controller.ts",
    "draft",
  )]: async ({ ctx }) => {
    const sku = await seededSku(ctx);
    const { productId } = await ctx.prisma.folieShopVariant.findUniqueOrThrow({ where: { sku } });
    const seasonId = await seededSeason(ctx);
    await ctx
      .asSub(STAFF)
      .put(`${SEASONS}/${seasonId}/products/${productId}`)
      .send({ carryOver: false, targetPieces: 10, referenceProductIds: [] })
      .expect(204);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/purchasing/proposals/draft",
      body: {
        seasonId,
        supplierId: await seededSupplier(ctx),
        warehouseId: await seededWarehouse(ctx),
        skus: [sku],
      },
    };
  },
};

const PURCHASING_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/purchasing/supplier/http/admin-suppliers.controller.ts", "declare")]: () =>
    Promise.resolve({ sub: STAFF, path: SUPPLIERS, body: SUPPLIER_BODY }),
  [routeKey(
    "folie-shop/purchasing/supplier-pack/http/admin-supplier-packs.controller.ts",
    "declare",
  )]: async ({ ctx }) => ({
    sub: STAFF,
    path: "/folie-shop/admin/purchasing/supplier-packs",
    body: {
      supplierId: await seededSupplier(ctx),
      reference: "UNI-MUG-12",
      barcode: null,
      lines: [{ sku: await seededSku(ctx), pieces: 12 }],
    },
  }),
  [routeKey(
    "folie-shop/purchasing/purchase-order/http/admin-purchase-orders.controller.ts",
    "draft",
  )]: async ({ ctx }) => {
    const warehouse = await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/stock/locations")
      .set(INTENT_KEY, freshIntent())
      .send({ kind: "warehouse", name: "Entrepôt de Lyon" })
      .expect(201);
    return {
      sub: STAFF,
      path: ORDERS,
      body: {
        supplierId: await seededSupplier(ctx),
        destinationLocationId: jsonBody<{ id: string }>(warehouse).id,
        estimatedArrivalOn: null,
        supplierReference: null,
      },
    };
  },
  [routeKey(
    "folie-shop/purchasing/purchase-order/http/admin-purchase-orders.controller.ts",
    "addPieceLine",
  )]: async ({ ctx }) => {
    const sku = await seededSku(ctx);
    return {
      sub: STAFF,
      path: `${ORDERS}/${await seededOrder(ctx)}/lines/pieces`,
      body: { sku, pieces: 10 },
    };
  },
  [routeKey(
    "folie-shop/purchasing/purchase-order/http/admin-purchase-orders.controller.ts",
    "addPackLine",
  )]: async ({ ctx }) => {
    const sku = await seededSku(ctx);
    const orderId = await seededOrder(ctx);
    const order = await ctx.asSub(STAFF).get(`${ORDERS}/${orderId}`).expect(200);
    const pack = await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/purchasing/supplier-packs")
      .set(INTENT_KEY, freshIntent())
      .send({
        supplierId: jsonBody<{ supplierId: string }>(order).supplierId,
        reference: "UNI-MUG-12",
        barcode: null,
        lines: [{ sku, pieces: 12 }],
      })
      .expect(201);
    return {
      sub: STAFF,
      path: `${ORDERS}/${orderId}/lines/packs`,
      body: { packId: jsonBody<{ id: string }>(pack).id, packCount: 2 },
    };
  },
};

const KIT_RECIPES = "/folie-shop/admin/stock/kit-recipes";
const KIT_ORDERS = "/folie-shop/admin/stock/kit-orders";

/** Un second mug, dans la catégorie du premier ; son SKU. */
async function seededOtherSku(ctx: E2eContext): Promise<string> {
  const { categoryId } = await ctx.prisma.folieShopProduct.findFirstOrThrow();
  const product = await ctx
    .asSub(STAFF)
    .post("/folie-shop/admin/products")
    .set(INTENT_KEY, freshIntent())
    .send({ name: { fr: "Coffret Folie" }, categoryId })
    .expect(201);
  const { variants } = jsonBody<{ variants: readonly { sku: string }[] }>(
    await ctx
      .asSub(STAFF)
      .get(`/folie-shop/admin/products/${jsonBody<{ id: string }>(product).id}`)
      .expect(200),
  );
  return variants[0]?.sku ?? "";
}

/** La recette d'un kit de deux mugs, pas encore déclarée. */
async function kitRecipeBody(ctx: E2eContext) {
  const component = await seededSku(ctx);
  const kitSku = await seededOtherSku(ctx);
  return { kitSku, mode: "assembled", components: [{ sku: component, quantity: 2 }] };
}

/** Un kit à assembler ou à défaire, les pièces qu'il faut à une adresse. */
async function seededKitOrder(ctx: E2eContext, operation: "assemble" | "disassemble") {
  const body = await kitRecipeBody(ctx);
  const recipe = await ctx
    .asSub(STAFF)
    .post(KIT_RECIPES)
    .set(INTENT_KEY, freshIntent())
    .send(body)
    .expect(201);
  const leaving = operation === "assemble" ? body.components[0]?.sku : body.kitSku;
  const { locationId, binId } = await seededStock(ctx, leaving);
  return {
    sub: STAFF,
    path: `${KIT_ORDERS}/${operation}`,
    body: { recipeId: jsonBody<{ id: string }>(recipe).id, locationId, binId, quantity: 1 },
  };
}

const KIT_SCENARIOS: ScenarioSet = {
  [routeKey("folie-shop/stock/kit/http/admin-kit-recipes.controller.ts", "declare")]: async ({
    ctx,
  }) => ({ sub: STAFF, path: KIT_RECIPES, body: await kitRecipeBody(ctx) }),
  [routeKey("folie-shop/stock/kit/http/admin-kit-orders.controller.ts", "assemble")]: ({ ctx }) =>
    seededKitOrder(ctx, "assemble"),
  [routeKey("folie-shop/stock/kit/http/admin-kit-orders.controller.ts", "disassemble")]: ({
    ctx,
  }) => seededKitOrder(ctx, "disassemble"),
};

/** Une ligne de commande partie d'un en-ligne, par les portes du stock : la boutique n'existe pas encore. */
const ONLINE_SCENARIOS: ScenarioSet = {
  [routeKey(
    "folie-shop/stock/customer-return/http/admin-customer-returns.controller.ts",
    "record",
  )]: async ({ ctx }) => {
    const sku = STOCKED_SKU;
    const { locationId: warehouseId, binId } = await seededStock(ctx, sku);
    const online = await ctx
      .asSub(STAFF)
      .post(`${STOCK_LOCATIONS}/online`)
      .set(INTENT_KEY, freshIntent())
      .send({ name: "En ligne", hostId: warehouseId })
      .expect(201);
    const sourceId = jsonBody<{ id: string }>(online).id;
    await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/stock/allocations")
      .set(INTENT_KEY, freshIntent())
      .send({
        onlineLocationId: sourceId,
        direction: "allocate",
        lines: [{ binId, sku, quantity: 2 }],
      })
      .expect(201);
    const orderLineRef = "line-replay";
    const desk = ctx.app.get(OnlineSaleDesk);
    const line = { orderLineRef, sourceId, delivery: "shipping", sku, quantity: 2 } as const;
    await desk.reserve([line], null);
    await desk.sell(orderLineRef);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/stock/customer-returns",
      body: { orderLineRef, warehouseId, pieces: [{ sku, verdict: "restocked", quantity: 1 }] },
    };
  },
};

/**
 * Le catalogue de la Folie Shop : la déclaration d'une grille de tailles, d'une catégorie, d'une
 * collection, et le brouillon d'un produit. Le stock : l'ouverture d'un emplacement, d'une quarantaine,
 * d'une réception, un transfert en brouillon, une allocation, un rangement, un inventaire, une
 * perte, un lot de ventes, l'inventaire de ses écarts, la recette d'un kit, son assemblage et son
 * inverse, un retour client.
 * Les achats : la déclaration d'un fournisseur, d'un carton, le brouillon d'une commande et ses
 * deux ajouts de ligne ; un conteneur, un frais d'approche, l'import d'une liste de colisage, un frais
 * tardif, une facture fournisseur ; une saison, la commande que son plan propose.
 */
export const FOLIE_SHOP_SCENARIOS: ScenarioSet = {
  ...KIT_SCENARIOS,
  ...ONLINE_SCENARIOS,
  [routeKey(
    "folie-shop/catalogue/reference/size-chart/http/admin-size-charts.controller.ts",
    "declare",
  )]: () =>
    Promise.resolve({
      sub: STAFF,
      path: "/folie-shop/admin/size-charts",
      body: { name: { fr: "Adulte" }, sizes: [{ code: "S" }, { code: "M" }] },
    }),
  [routeKey("folie-shop/catalogue/category/http/admin-categories.controller.ts", "declare")]: () =>
    Promise.resolve({
      sub: STAFF,
      path: "/folie-shop/admin/categories",
      body: {
        name: { fr: "Textile" },
        parentId: null,
        slug: "textile",
        template: { requiredAxes: ["size"], requiresComposition: true, defaultParcel: null },
      },
    }),
  [routeKey("folie-shop/catalogue/collection/http/admin-collections.controller.ts", "declare")]:
    () =>
      Promise.resolve({
        sub: STAFF,
        path: "/folie-shop/admin/collections",
        body: { name: { fr: "Nouveautés" }, slug: "nouveautes" },
      }),
  [routeKey("folie-shop/catalogue/product/http/admin-products.controller.ts", "draft")]: async ({
    ctx,
  }) => {
    const created = await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/categories")
      .set(INTENT_KEY, freshIntent())
      .send({
        name: { fr: "Mugs" },
        parentId: null,
        slug: "mugs",
        template: { requiredAxes: [], requiresComposition: false, defaultParcel: null },
      })
      .expect(201);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/products",
      body: { name: { fr: "Mug Folie" }, categoryId: jsonBody<{ id: string }>(created).id },
    };
  },
  [routeKey("folie-shop/stock/location/http/admin-stock-locations.controller.ts", "openPhysical")]:
    () =>
      Promise.resolve({
        sub: STAFF,
        path: "/folie-shop/admin/stock/locations",
        body: { kind: "warehouse", name: "Entrepôt de Lyon" },
      }),
  [routeKey(
    "folie-shop/stock/location/http/admin-stock-locations.controller.ts",
    "openQuarantine",
  )]: async ({ ctx }) => {
    const created = await ctx
      .asSub(STAFF)
      .post("/folie-shop/admin/stock/locations")
      .set(INTENT_KEY, freshIntent())
      .send({ kind: "warehouse", name: "Entrepôt de Lyon" })
      .expect(201);
    return {
      sub: STAFF,
      path: "/folie-shop/admin/stock/locations/quarantine",
      body: { name: "Quarantaine", hostId: jsonBody<{ id: string }>(created).id },
    };
  },
  ...PURCHASING_SCENARIOS,
  ...PLANNING_SCENARIOS,
  ...SHIPMENT_SCENARIOS,
  ...INVOICE_SCENARIOS,
  ...RECEIPT_SCENARIOS,
  ...STOCK_MOVE_SCENARIOS,
  ...STOCK_STATEMENT_SCENARIOS,
  ...STOCK_PROPOSAL_SCENARIOS,
};
