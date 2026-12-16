/**
 * E2E du **réassort des boutiques** et des **transferts en retard** de la
 * Folie Shop (`documentation/folie-shop/plan-stock.md`, § 10.1, § 10.2).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : la
 * lecture SQL compte une pièce une seule fois, quel que soit l'état du
 * transfert qui la porte ; deux personnes qui prennent la même proposition
 * ensemble n'ouvrent qu'un brouillon ; la base tient l'avis unique.
 */
import { addDays, instantToLocal } from "@lfd/contracts";

import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import {
  messageOf,
  statuses,
  STOCK,
  stockScene,
  TRANSFERS,
  type Place,
} from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";
import { TEST_RECOMPUTE_TOKEN } from "./setup-env.js";

const RULES = `${STOCK}/replenishment-rules`;
const PROPOSALS = `${STOCK}/replenishment-proposals`;
const SWEEP = "/folie-shop/admin/shipments/lateness-sweep";
const TODAY = instantToLocal(new Date()).day;

interface Proposal {
  readonly routes: readonly {
    readonly kind: string;
    readonly origin: { readonly id: string };
    readonly destination: { readonly id: string };
    readonly lines: readonly {
      readonly sku: string;
      readonly quantity: number;
      readonly available: number;
      readonly incoming: number;
      readonly drafted: number;
      readonly article: object | null;
    }[];
  }[];
  readonly unmet: readonly { readonly sku: string; readonly missing: number }[];
  readonly truncated: boolean;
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

const { category, onlineTee, wardrobe, onlineMug } = shelfScene(() => ctx);
const scene = stockScene(() => ctx);
const { admin, warehouse, shop, transit, online, stock, prepared, ship, reserve } = scene;
const { created, otherAdmin, expectBooksBalanced } = scene;

const mugSku = async () =>
  (await onlineMug(await category("mugs"), "mug", 1000)).variants[0]?.sku ?? "";

const setRule = (place: Place, sku: string, minimum: number, target: number) =>
  admin()
    .put(RULES)
    .send({ locationId: place.id, lines: [{ sku, minimum, target }] });

const proposal = async (): Promise<Proposal> =>
  jsonBody<Proposal>(await admin().get(PROPOSALS).expect(200));

const draft = (from: Place, to: Place, agent = admin()) =>
  agent
    .post(`${PROPOSALS}/draft`)
    .set(INTENT_KEY, freshIntent())
    .send({ originLocationId: from.id, destinationLocationId: to.id });

describe("Folie Shop — les seuils de réassort", () => {
  it("se posent pour un produit entier, se corrigent taille par taille, et se retirent", async () => {
    const bellecour = await shop();
    const room = await wardrobe(["S", "M"], ["Vert"]);
    const tee = await onlineTee(await category("tees", ["size", "colour"]), "tee", room, {
      ...{ sizes: ["S", "M"], colours: ["Vert"], priceCents: 2500 },
    });
    const [small = "", medium = ""] = tee.variants.map((variant) => variant.sku).sort();
    await admin()
      .put(`${RULES}/product`)
      .send({ locationId: bellecour.id, productId: tee.id, minimum: 2, target: 6 })
      .expect(204);
    await setRule(bellecour, small, 1, 3).expect(204);
    await admin()
      .post(`${RULES}/withdraw`)
      .send({ locationId: bellecour.id, skus: [medium] })
      .expect(204);
    const rules = await admin().get(`${RULES}?locationId=${bellecour.id}`).expect(200);
    expect(jsonBody<object>(rules)).toMatchObject([
      { locationId: bellecour.id, sku: small, minimum: 1, target: 3, article: {} },
    ]);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "folie_shop_stock.replenishment" } },
      orderBy: { occurredAt: "asc" },
    });
    expect(facts.map((fact) => fact.type)).toEqual([
      "folie_shop_stock.replenishment_set",
      "folie_shop_stock.replenishment_set",
      "folie_shop_stock.replenishment_withdrawn",
    ]);
  });

  it("refuse un entrepôt et un minimum au-dessus de la cible ; la base tient la même règle", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    const mug = await mugSku();
    expect(messageOf(await setRule(lyon, mug, 1, 2).expect(409))).toContain("Entrepôt de Lyon");
    expect(messageOf(await setRule(bellecour, mug, 3, 2).expect(400))).toContain(mug);
    await expect(
      ctx.prisma.folieShopStockReplenishmentRule.create({
        data: { locationId: bellecour.id, itemRef: mug, minimum: 3, target: 2 },
      }),
    ).rejects.toThrow(/stock_replenishment_rule_levels/);
  });
});

describe("Folie Shop — les propositions de réassort", () => {
  it("comptent chaque pièce une fois, du brouillon à l'arrivée", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    const mug = await mugSku();
    await stock(lyon, mug, 20);
    await setRule(bellecour, mug, 3, 8).expect(204);
    expect(await proposal()).toMatchObject({
      routes: [
        {
          ...{ kind: "transfer", origin: { id: lyon.id }, destination: { id: bellecour.id } },
          lines: [{ sku: mug, quantity: 8, available: 0, incoming: 0, drafted: 0, article: {} }],
        },
      ],
      ...{ unmet: [], truncated: false },
    });

    // Deux pièces au brouillon, sous le minimum : il n'en manque plus que six.
    const id = await created(TRANSFERS, {
      ...{ originLocationId: lyon.id, destinationLocationId: bellecour.id },
      ...{ expectedArrivalOn: addDays(TODAY, 2), lines: [{ sku: mug, quantity: 2 }] },
    });
    const line = async () => (await proposal()).routes[0]?.lines[0];
    expect(await line()).toMatchObject({ quantity: 6, incoming: 0, drafted: 2 });
    await admin().post(`${TRANSFERS}/${id}/prepare`).expect(204);
    expect(await line()).toMatchObject({ quantity: 6, incoming: 0, drafted: 2 });
    await admin()
      .put(`${TRANSFERS}/${id}/picks`)
      .send({ picks: [{ binId: lyon.bin, sku: mug, quantity: 2 }] })
      .expect(204);
    await ship(id);
    expect(await line()).toMatchObject({ quantity: 6, incoming: 2, drafted: 0 });
    await admin().put(`${TRANSFERS}/${id}/counts/${mug}`).send({ counted: 2 }).expect(204);
    await admin().post(`${TRANSFERS}/${id}/receive`).send({}).expect(204);
    expect(await line()).toMatchObject({ quantity: 6, available: 2, incoming: 0, drafted: 0 });
    await expectBooksBalanced();
  });

  it("un stock rare : chacune à son minimum, sans promettre deux fois ce qu'un brouillon emporte", async () => {
    const lyon = await warehouse();
    const [bellecour, annecy] = [await shop(), await shop("Boutique Annecy")];
    const web = await online(lyon);
    const mug = await mugSku();
    await stock(lyon, mug, 12);
    await reserve(lyon.id, mug, 1);
    for (const place of [bellecour, annecy, web]) {
      await setRule(place, mug, 3, 10).expect(204);
    }
    const first = await proposal();
    const quantities = first.routes.flatMap((route) => route.lines.map((line) => line.quantity));
    expect(quantities.reduce((sum, pieces) => sum + pieces, 0)).toBe(11);
    expect(Math.min(...quantities)).toBe(3);
    expect(first.routes.map((route) => route.kind).sort()).toEqual([
      ...["allocation", "transfer", "transfer"],
    ]);

    await created(TRANSFERS, {
      ...{ originLocationId: lyon.id, destinationLocationId: bellecour.id },
      lines: [{ sku: mug, quantity: 9 }],
    });
    const left = (await proposal()).routes.flatMap((route) => route.lines);
    expect(left.reduce((sum, line) => sum + line.quantity, 0)).toBe(2);
  });

  it("deux personnes prennent la même proposition ensemble : un seul brouillon", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    const mug = await mugSku();
    await stock(lyon, mug, 20);
    await setRule(bellecour, mug, 3, 8).expect(204);
    const agents = [admin(), await otherAdmin("responsable"), await otherAdmin("magasinier")];
    const responses = await Promise.all(agents.map((agent) => draft(lyon, bellecour, agent)));
    expect(statuses(responses)).toEqual([201, 409, 409]);
    const transfers = await ctx.prisma.folieShopStockTransfer.findMany({
      include: { lines: true },
    });
    expect(transfers.map((row) => [row.status, row.lines.map((line) => line.quantity)])).toEqual([
      ["draft", [8]],
    ]);
    expect((await proposal()).routes).toEqual([]);
  });

  it("deux boutiques prennent le même stock rare ensemble : il n'est pas promis deux fois", async () => {
    const lyon = await warehouse();
    const [bellecour, annecy] = [await shop(), await shop("Boutique Annecy")];
    const mug = await mugSku();
    await stock(lyon, mug, 9);
    for (const place of [bellecour, annecy]) {
      await setRule(place, mug, 4, 10).expect(204);
    }
    const responses = await Promise.all([draft(lyon, bellecour), draft(lyon, annecy)]);
    expect(statuses(responses)).toEqual([201, 201]);
    const lines = await ctx.prisma.folieShopStockTransferLine.findMany();
    expect(lines.map((line) => line.quantity).sort()).toEqual([4, 5]);
  });

  it("lire ne donne pas le droit de poser, ni de créer un brouillon", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await admin()
      .post("/admin/staff-roles")
      .send({
        ...{ key: "lecture", label: "Lecture" },
        grants: [{ resource: "folie_shop_stock", action: "read" }],
      })
      .expect(201);
    const reader = (await staffWithRole(ctx, "lecteur", "lecture")).agent;
    await reader.get(PROPOSALS).expect(200);
    await draft(lyon, bellecour, reader).expect(403);
    await reader.put(RULES).send({}).expect(403);
    await ctx.http().get(PROPOSALS).expect(401);
  });
});

describe("Folie Shop — les transferts en retard", () => {
  const sweep = async (): Promise<object> => {
    const response = await ctx
      .http()
      .post(SWEEP)
      .set("x-lfc-recompute-token", TEST_RECOMPUTE_TOKEN)
      .expect(200);
    return jsonBody<object>(response);
  };
  const notices = () =>
    ctx.prisma.staffNotification.findMany({ where: { kind: "folie_shop.transfer_late" } });
  const expectOn = (id: string, day: string) =>
    admin().put(`${TRANSFERS}/${id}/expected-arrival`).send({ expectedArrivalOn: day }).expect(204);

  it("la passe des conteneurs les signale aussi, une fois par date prévue, même lancée deux fois", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await stock(lyon, "TEE", 10);
    const late = await prepared(lyon, bellecour, { TEE: 2 }, true);
    const onTime = await prepared(lyon, bellecour, { TEE: 2 }, true);
    const atHome = await prepared(lyon, bellecour, { TEE: 2 }, true);
    await ship(late);
    await ship(onTime);
    await expectOn(late, addDays(TODAY, -3));
    await expectOn(onTime, TODAY);
    await expectOn(atHome, addDays(TODAY, -3));

    const reports = await Promise.all([sweep(), sweep()]);
    expect(reports).toContainEqual({ noticed: 0, transfersNoticed: 1 });
    expect(await sweep()).toEqual({ noticed: 0, transfersNoticed: 0 });
    const [notice, ...others] = await notices();
    expect(others).toEqual([]);
    expect(notice).toMatchObject({
      audience: "folie_shop_stock:write",
      link: `/folie-shop/stock/transferts/${late}`,
    });

    await expectOn(late, addDays(TODAY, -1));
    expect(await sweep()).toEqual({ noticed: 0, transfersNoticed: 1 });
    expect(await notices()).toHaveLength(2);
  });
});
