/**
 * E2E des **kits** de la Folie Shop (`documentation/folie-shop/plan-stock.md`,
 * § 7.5, lot S10).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : le kit
 * vaut au registre, au millicentime, ce que ses composants ont perdu ; deux
 * paniers sur le dernier kit virtuel n'en laissent qu'un, et aucun composant à
 * moitié promis ; un assemblage et une réservation du même composant ne le
 * prennent pas tous les deux ; un article ne devient pas virtuel pendant que
 * des pièces entrent ; la base garde une recette telle qu'elle est déclarée.
 */
import { addDays, instantToLocal } from "@lfd/contracts";
import { CommandBus } from "@nestjs/cqrs";

import {
  EXIT_REASONS,
  type ExitReason,
} from "../src/folie-shop/stock/ledger/domain/movement-reasons.js";
import { ConsumeStockReservationsCommand } from "../src/folie-shop/stock/reservation/application/consume-stock-reservations.js";
import { PlaceStockReservationsCommand } from "../src/folie-shop/stock/reservation/application/place-stock-reservations.js";
import { ReleaseStockReservationsCommand } from "../src/folie-shop/stock/reservation/application/release-stock-reservations.js";
import { MediaStore } from "../src/platform/storage/media-store.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import { PURCHASING, purchasingScene } from "./folie-shop-purchasing-scene.js";
import {
  messageOf,
  STOCK,
  STOCK_VALUE,
  stockScene,
  TRANSFERS,
  type Place,
} from "./folie-shop-stock-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { freshIntent, INTENT_KEY } from "./intent-key.js";

const RECIPES = `${STOCK}/kit-recipes`;
const KIT_ORDERS = `${STOCK}/kit-orders`;
const RACE_ROUNDS = 6;
/** Lue sur le registre : `no-shelf-literals` prend ce mot, écrit ici, pour l'ancien rayon salé. */
const ONLINE_SALE: ExitReason = EXIT_REASONS[2];
const TODAY = instantToLocal(new Date()).day;
const YESTERDAY = addDays(TODAY, -1);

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
const { admin, created, warehouse, shop, online, stock, reserve, held, prepared } = scene;
const { expectBooksBalanced, threshold } = scene;
const { skus, supplier } = purchasingScene(() => ctx);

interface HeldView {
  readonly sku: string;
  readonly locationId: string;
  readonly onHand: number;
  readonly reserved: number;
  readonly available: number;
  readonly computed: boolean;
}

/** Un kit, ses deux composants, et une façon : un mug et deux t-shirts par kit. */
async function box(mode: "assembled" | "virtual") {
  const [kit = "", mug = "", tee = ""] = await skus(3);
  const components = [
    { sku: mug, quantity: 1 },
    { sku: tee, quantity: 2 },
  ];
  const recipeId = await created(RECIPES, { kitSku: kit, mode, components });
  return { kit, mug, tee, components, recipeId };
}

const onHand = async (sku: string, locationId: string): Promise<HeldView | undefined> =>
  jsonBody<readonly HeldView[]>(await admin().get(`${STOCK}/on-hand?sku=${sku}`).expect(200)).find(
    (row) => row.locationId === locationId,
  );

const write = (operation: "assemble" | "disassemble", recipeId: string, at: Place, quantity = 1) =>
  admin()
    .post(`${KIT_ORDERS}/${operation}`)
    .set(INTENT_KEY, freshIntent())
    .send({ recipeId, locationId: at.id, binId: at.bin, quantity });

const refusal = async (path: string, body: object, status: number): Promise<string> =>
  messageOf(await admin().post(path).set(INTENT_KEY, freshIntent()).send(body).expect(status));

const cart = (id: string) => ({ type: "cart", id });

/** Les issues d'une course : l'un des deux, jamais les deux. */
async function outcomes(...gestures: readonly Promise<unknown>[]): Promise<readonly string[]> {
  return (await Promise.allSettled(gestures)).map(({ status }) => status).sort();
}

describe("Folie Shop — assembler des kits", () => {
  it("le kit vaut ce que ses composants ont perdu, au millicentime, et défait, tout revient", async () => {
    const lyon = await warehouse();
    const { kit, mug, tee, recipeId } = await box("assembled");
    await stock(lyon, mug, 3, 100n);
    await stock(lyon, tee, 7, 1_000n);
    const before = await expectBooksBalanced();
    const id = jsonBody<{ id: string }>(await write("assemble", recipeId, lyon, 2).expect(201)).id;
    expect(await held(lyon.id, kit)).toEqual({ onHand: 2, reserved: 0 });
    expect(await held(lyon.id, tee)).toEqual({ onHand: 3, reserved: 0 });
    expect(await expectBooksBalanced()).toBe(before);

    const order = jsonBody<object>(await admin().get(`${KIT_ORDERS}/${id}`).expect(200));
    expect(order).toMatchObject({
      ...{ operation: "assemble", kitSku: kit, quantity: 2, binCode: "GENERAL" },
      reference: expect.stringMatching(/^KIT-\d{4}-0001$/u) as string,
      location: { id: lyon.id },
    });
    expect(JSON.stringify(order)).not.toContain("illicents");
    const value = jsonBody<object>(
      await admin().get(`${STOCK_VALUE}/kit-orders/${id}`).expect(200),
    );
    // 2 × 100 ÷ 3 = 66,7 ; 4 × 1000 ÷ 7 = 571,4.
    expect(value).toMatchObject({
      valueMillicents: "638",
      lines: [
        { sku: mug, valueMillicents: "67" },
        { sku: tee, valueMillicents: "571" },
      ],
    });

    await write("disassemble", recipeId, lyon, 2).expect(201);
    expect(await held(lyon.id, kit)).toEqual({ onHand: 0, reserved: 0 });
    expect(await held(lyon.id, tee)).toEqual({ onHand: 7, reserved: 0 });
    expect(await expectBooksBalanced()).toBe(before);

    const period = jsonBody<{
      readonly totals: Readonly<Record<string, { readonly valueMillicents: string }>>;
    }>(await admin().get(`${STOCK_VALUE}/period?from=${TODAY}&to=${TODAY}`).expect(200)).totals;
    const amount = (part: string) => BigInt(period[part]?.valueMillicents ?? "x");
    expect(amount("losses")).toBe(0n);
    expect(amount("opening") + amount("entries") + amount("exits")).toBe(amount("closing"));
    expect(amount("closing")).toBe(before);
    const sold = await admin()
      .get(`${STOCK_VALUE}/sales-costs?from=${TODAY}&to=${TODAY}`)
      .expect(200);
    expect(jsonBody<object>(sold)).toMatchObject({ count: 0 });
  });

  it("ne consomme pas une pièce promise, et ne laisse ni document ni numéro", async () => {
    const lyon = await warehouse();
    const { mug, tee, recipeId } = await box("assembled");
    await stock(lyon, mug, 5);
    await stock(lyon, tee, 3);
    await reserve(lyon.id, tee, 2);
    expect(messageOf(await write("assemble", recipeId, lyon).expect(409))).toContain(`« ${tee} »`);
    expect(await ctx.prisma.folieShopStockKitOrder.count()).toBe(0);
    expect(await ctx.prisma.folieShopStockDocumentCounter.count()).toBe(0);
    expect(await held(lyon.id, mug)).toEqual({ onHand: 5, reserved: 0 });
    await expectBooksBalanced();
  });

  it("une course entre un assemblage et un panier sur le même composant : un seul le prend", async () => {
    const lyon = await warehouse();
    const { kit, mug, tee, recipeId } = await box("assembled");
    await stock(lyon, mug, RACE_ROUNDS * 2);
    for (let round = 1; round <= RACE_ROUNDS; round += 1) {
      await stock(lyon, tee, 2);
      const assembling = write("assemble", recipeId, lyon).then(({ status }) => {
        if (status !== 201) {
          expect(status).toBe(409);
          throw new Error("assemblage refusé");
        }
      });
      const reserving = reserve(lyon.id, tee, 1);
      expect(await outcomes(assembling, reserving)).toEqual(["fulfilled", "rejected"]);
      const won = await reserving.then(
        (id) => id,
        () => null,
      );
      if (won !== null) {
        await ctx.app.get(CommandBus).execute(new ReleaseStockReservationsCommand(cart(won)));
        await write("assemble", recipeId, lyon).expect(201);
      }
      expect(await held(lyon.id, tee)).toEqual({ onHand: 0, reserved: 0 });
    }
    expect((await held(lyon.id, kit)).onHand).toBe(RACE_ROUNDS);
    await expectBooksBalanced();
  });

  it("un assemblage et un désassemblage croisés ne s'interbloquent pas", async () => {
    const lyon = await warehouse();
    const { kit, mug, tee, recipeId } = await box("assembled");
    await stock(lyon, mug, 20);
    await stock(lyon, tee, 40);
    await write("assemble", recipeId, lyon, 10).expect(201);
    const before = await expectBooksBalanced();
    const crossed = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        write(index % 2 === 0 ? "assemble" : "disassemble", recipeId, lyon),
      ),
    );
    expect(crossed.map(({ status }) => status)).toEqual(Array.from({ length: 8 }, () => 201));
    expect((await held(lyon.id, kit)).onHand).toBe(10);
    expect(await expectBooksBalanced()).toBe(before);
  });
});

describe("Folie Shop — la recette d'un kit", () => {
  it("ne change pas, s'archive, et la base le tient aussi", async () => {
    const { kit, components, recipeId } = await box("assembled");
    const again = { kitSku: kit, mode: "assembled", components };
    expect(await refusal(RECIPES, again, 409)).toContain("ne change pas");
    const { prisma } = ctx;
    const recipe = { recipeId };
    await expect(
      prisma.folieShopStockKitRecipeComponent.updateMany({ where: recipe, data: { quantity: 9 } }),
    ).rejects.toThrow(/constat/u);
    await expect(
      prisma.folieShopStockKitRecipe.update({ where: { id: recipeId }, data: { mode: "virtual" } }),
    ).rejects.toThrow(/garde son contenu/u);
    await admin().post(`${RECIPES}/${recipeId}/archive`).expect(204);
    await admin().post(`${RECIPES}/${recipeId}/archive`).expect(204);
    await created(RECIPES, again);
    const listed = async (status: string) =>
      jsonBody<readonly object[]>(await admin().get(`${RECIPES}?status=${status}`).expect(200));
    expect(await listed("archived")).toMatchObject([{ id: recipeId, kitSku: kit }]);
    expect(await listed("active")).toHaveLength(1);
  });

  it("deux recettes déclarées ensemble ne s'emboîtent pas, et un kit n'en a qu'une", async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      await ctx.reset();
      const [a = "", b = "", c = ""] = await skus(3);
      const inside = (kitSku: string, sku: string) =>
        admin()
          .post(RECIPES)
          .set(INTENT_KEY, freshIntent())
          .send({ kitSku, mode: "assembled", components: [{ sku, quantity: 1 }] });
      const both = await Promise.all([inside(a, b), inside(b, c)]);
      expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
    }
  });

  it("un article qui a du stock, une promesse ou un seuil ne devient pas virtuel : le refus nomme quoi", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    const [kit = "", mug = ""] = await skus(2);
    const body = { kitSku: kit, mode: "virtual", components: [{ sku: mug, quantity: 1 }] };
    await stock(lyon, kit, 3);
    await reserve(lyon.id, kit, 1);
    await admin()
      .put(`${STOCK}/replenishment-rules`)
      .send({ locationId: bellecour.id, lines: [{ sku: kit, minimum: 1, target: 2 }] })
      .expect(204);
    const refused = await refusal(RECIPES, body, 409);
    expect(refused).toContain("3 pièces à « Entrepôt de Lyon », dont 1 réservées");
    expect(refused).toContain("« Boutique Bellecour »");
  });

  it("des pièces n'entrent pas sous un SKU qui devient virtuel au même moment", async () => {
    for (let round = 0; round < RACE_ROUNDS; round += 1) {
      await ctx.reset();
      const lyon = await warehouse();
      const [kit = "", mug = ""] = await skus(2);
      const declaring = created(RECIPES, {
        ...{ kitSku: kit, mode: "virtual", components: [{ sku: mug, quantity: 1 }] },
      });
      expect(await outcomes(declaring, stock(lyon, kit, 1))).toEqual(["fulfilled", "rejected"]);
      await expectBooksBalanced();
    }
  });
});

describe("Folie Shop — un kit virtuel", () => {
  it("a un disponible calculé par emplacement, marqué, sans physique ni valeur", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    const { kit, mug, tee } = await box("virtual");
    await stock(lyon, mug, 5);
    await stock(lyon, tee, 7);
    await stock(bellecour, mug, 5);
    await reserve(lyon.id, tee, 2);
    const computed = { sku: kit, onHand: 0, reserved: 0, available: 2, computed: true };
    expect(await onHand(kit, lyon.id)).toMatchObject(computed);
    expect(await onHand(kit, bellecour.id)).toBeUndefined();
    expect(await onHand(mug, lyon.id)).toMatchObject({ onHand: 5, computed: false });
    const item = await admin().get(`${STOCK}/items/${kit}`).expect(200);
    expect(jsonBody<object>(item)).toMatchObject({ locations: [{ ...computed, bins: [] }] });
    const here = await admin().get(`${STOCK}/locations/${lyon.id}/items`).expect(200);
    const rows = jsonBody<readonly HeldView[]>(here);
    expect(rows.find(({ sku }) => sku === kit)).toMatchObject(computed);
    const value = await admin().get(`${STOCK_VALUE}/items/${kit}`).expect(200);
    expect(jsonBody<object>(value)).toMatchObject({ pieces: 0, valueMillicents: "0" });
    const without = await admin().get(`${STOCK}/catalogue/without-stock`).expect(200);
    expect(jsonBody<readonly HeldView[]>(without).map(({ sku }) => sku)).not.toContain(kit);
  });

  it("deux paniers sur le dernier kit : un seul l'a, et l'autre ne promet aucun composant", async () => {
    const lyon = await warehouse();
    const web = await online(lyon);
    const { kit, mug, tee } = await box("virtual");
    // Des mugs pour les deux, des t-shirts pour un seul : le perdant a déjà promis un mug quand il échoue.
    await stock(web, mug, 2 * RACE_ROUNDS);
    for (let round = 1; round <= RACE_ROUNDS; round += 1) {
      await stock(web, tee, 2);
      const both = [reserve(web.id, kit, 1), reserve(web.id, kit, 1)];
      expect(await outcomes(...both)).toEqual(["fulfilled", "rejected"]);
      expect((await held(web.id, mug)).reserved).toBe(1);
      expect(await held(web.id, tee)).toEqual({ onHand: 2, reserved: 2 });
      const [winner = ""] = (await Promise.allSettled(both)).flatMap((one) =>
        one.status === "fulfilled" ? [one.value] : [],
      );
      const exit = (itemRef: string, quantity: number) => ({
        ...{ kind: "exit" as const, reason: ONLINE_SALE, itemRef, quantity },
        place: { locationId: web.id, binId: web.bin },
      });
      // Le détenteur porte tous les composants : en oublier un fait refuser la sortie.
      const consume = (...lines: readonly ReturnType<typeof exit>[]) =>
        ctx.app
          .get(CommandBus)
          .execute(
            new ConsumeStockReservationsCommand(cart(winner), { type: "order", id: winner }, lines),
          );
      await expect(consume(exit(mug, 1))).rejects.toThrow(/exactement/u);
      await consume(exit(mug, 1), exit(tee, 2));
      await expectBooksBalanced();
    }
  });

  it("des paniers croisés, kit et composant, ne s'interbloquent pas ; relâcher rend tout", async () => {
    const lyon = await warehouse();
    const { kit, mug, tee } = await box("virtual");
    const carts = 40;
    await stock(lyon, mug, 2 * carts);
    await stock(lyon, tee, 4 * carts);
    const bus = ctx.app.get(CommandBus);
    const line = (itemRef: string) => ({ locationId: lyon.id, itemRef, quantity: 1 });
    // Le t-shirt avant le kit, et le kit seul : sans l'ordre des SKU après développement, ils se croisent.
    const ids = Array.from({ length: carts }, () => freshIntent());
    await Promise.all(
      ids.map((id, index) =>
        bus.execute(
          new PlaceStockReservationsCommand(
            cart(id),
            index % 2 === 0 ? [line(tee), line(kit)] : [line(kit), line(mug)],
            null,
            "web",
          ),
        ),
      ),
    );
    expect((await held(lyon.id, tee)).reserved).toBe(2 * carts + carts / 2);
    expect((await held(lyon.id, mug)).reserved).toBe(carts + carts / 2);
    await Promise.all(ids.map((id) => bus.execute(new ReleaseStockReservationsCommand(cart(id)))));
    expect((await held(lyon.id, mug)).reserved).toBe(0);
    await expectBooksBalanced();
  });

  it("une vente de boutique sort ses composants, et se relit comme le kit", async () => {
    const bellecour = await shop();
    const { kit, mug, tee } = await box("virtual");
    await stock(bellecour, mug, 2, 301n);
    await stock(bellecour, tee, 3, 1_000n);
    const id = await created(`${STOCK}/shop-sales`, {
      ...{ locationId: bellecour.id, soldOn: YESTERDAY, supplement: false },
      lines: [{ sku: kit, quantity: 2 }],
    });
    const sales = await admin().get(`${STOCK}/shop-sales/${id}`).expect(200);
    const [line] = jsonBody<{ lines: readonly { components: readonly object[] }[] }>(sales).lines;
    expect(line).toMatchObject({ sku: kit, quantity: 2, posted: 1, missing: 1 });
    expect(line?.components).toHaveLength(2);
    expect(line?.components).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ sku: mug, quantity: 2, posted: 2, missing: 0 }),
        expect.objectContaining({ sku: tee, quantity: 4, posted: 3, missing: 1 }),
      ]),
    );
    const moved = await ctx.prisma.folieShopStockMovement.findMany({ where: { sourceId: id } });
    expect(new Map(moved.map((row) => [row.itemRef, row.delta]))).toEqual(
      new Map([
        [mug, -2],
        [tee, -3],
      ]),
    );
    const gaps = await admin().get(`${STOCK}/discrepancies`).expect(200);
    expect(jsonBody<object>(gaps)).toMatchObject([{ sku: tee, pieces: 1 }]);
    expect(await expectBooksBalanced()).toBe(0n);
  });

  it("ne se commande, ne se transfère, ne se compte, et n'a pas de seuil", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await threshold(1_000_000);
    const { kit, mug, tee } = await box("virtual");
    await stock(lyon, mug, 5);
    await stock(lyon, tee, 10);
    const intent = (path: string, body: object) => refusal(path, body, 409);
    const supplierId = await supplier();
    const orderId = await created(`${PURCHASING}/orders`, {
      ...{ supplierId, destinationLocationId: lyon.id },
      ...{ estimatedArrivalOn: null, supplierReference: null },
    });
    const route = { originLocationId: lyon.id, destinationLocationId: bellecour.id };
    const refused = [
      await intent(`${PURCHASING}/orders/${orderId}/lines/pieces`, { sku: kit, pieces: 1 }),
      await intent(`${PURCHASING}/supplier-packs`, {
        ...{ supplierId, reference: "C-1", barcode: null, lines: [{ sku: kit, pieces: 12 }] },
      }),
      await intent(TRANSFERS, {
        ...{ ...route, expectedArrivalOn: null, lines: [{ sku: kit, quantity: 1 }] },
      }),
      await intent(`${STOCK}/counts`, {
        ...{ locationId: lyon.id, scope: { kind: "items", skus: [kit] } },
      }),
      await intent(`${STOCK}/bin-moves`, {
        locationId: lyon.id,
        lines: [
          {
            ...{ sku: kit, quantity: 1, fromBinId: lyon.bin },
            toBinId: await scene.addBin(lyon.id, "A-1"),
          },
        ],
      }),
    ];
    const rules = await admin()
      .put(`${STOCK}/replenishment-rules`)
      .send({ locationId: bellecour.id, lines: [{ sku: kit, minimum: 1, target: 2 }] })
      .expect(409);
    for (const message of [...refused, messageOf(rules)]) {
      expect(message).toContain("kit virtuel");
      expect(message).toContain(kit);
    }
    const countId = await scene.openCount(lyon.id);
    const counting = await scene.counted(countId, lyon.bin, kit, 1).expect(409);
    expect(messageOf(counting)).toContain("comptez ses composants");
    await admin()
      .post(`${STOCK}/counts/${countId}/scans`)
      .send({ scans: [{ scanId: freshIntent(), binId: lyon.bin, code: kit }] })
      .expect(204);
    const count = await admin().get(`${STOCK}/counts/${countId}`).expect(200);
    expect(jsonBody<object>(count)).toMatchObject({ setAside: [{ code: kit }] });
    await expectBooksBalanced();
  });

  it("un transfert au brouillon dont l'article devient virtuel ne se prépare plus", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    const [kit = "", mug = ""] = await skus(2);
    const id = await created(TRANSFERS, {
      ...{ originLocationId: lyon.id, destinationLocationId: bellecour.id },
      ...{ expectedArrivalOn: null, lines: [{ sku: kit, quantity: 1 }] },
    });
    await stock(lyon, mug, 5);
    await created(RECIPES, {
      ...{ kitSku: kit, mode: "virtual", components: [{ sku: mug, quantity: 1 }] },
    });
    const refused = await admin().post(`${TRANSFERS}/${id}/prepare`).expect(409);
    expect(messageOf(refused)).toContain("kit virtuel");
    expect(await held(lyon.id, mug)).toEqual({ onHand: 5, reserved: 0 });
    await prepared(lyon, bellecour, { [mug]: 1 }, false);
    await expectBooksBalanced();
  });

  it("sans le droit du stock, ni recette ni assemblage ; sans celui de la valeur, aucun montant", async () => {
    const { recipeId } = await box("assembled");
    const stranger = ctx.asSub("personne-inconnue");
    await stranger.get(`${RECIPES}/${recipeId}`).expect(403);
    await stranger.get(`${STOCK_VALUE}/kit-orders/x`).expect(403);
  });
});
