/**
 * E2E des **inventaires et des pertes du stock de la Folie Shop**
 * (`documentation/folie-shop/plan-stock.md`, § 5.3, § 5.8, lot S6).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : un
 * transfert qui part pendant l'inventaire n'est jamais retiré deux fois, que
 * la ligne soit comptée avant ou après lui ; deux approbations lancées
 * ensemble n'ont qu'un gagnant ; un compté sous les promesses les relâche
 * sans s'interbloquer avec une préparation ; la base tient les quatre yeux.
 *
 * Chaque scène finit par confronter le registre aux soldes et à la valeur.
 */
import { MediaStore } from "../src/platform/storage/media-store.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { bootstrapE2e, jsonBody, type E2eContext } from "./e2e-harness.js";
import {
  COUNTS,
  messageOf,
  statuses,
  STOCK,
  STOCK_VALUE,
  stockScene,
  TRANSFERS,
} from "./folie-shop-stock-scene.js";
import { shelfScene } from "./folie-shop-shelf-scene.js";
import { InMemoryMediaStore } from "./in-memory-media-store.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/** Au-dessus de tout ce qu'une scène écrit : rien n'attend d'approbation. */
const HIGH_THRESHOLD_CENTS = 1_000_000;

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

const { category, onlineMug } = shelfScene(() => ctx);
const scene = stockScene(() => ctx);
const { admin, warehouse, shop, transit, online, addBin, stock, prepared, ship } = scene;
const { openCount, counted, finish, readCount, threshold, otherAdmin, held } = scene;
const { expectBooksBalanced, transferStatus, created, reserve } = scene;

const approve = (id: string, agent = admin()) => agent.post(`${STOCK_VALUE}/counts/${id}/approve`);

describe("Folie Shop — un transfert part pendant l'inventaire", () => {
  it("parti AVANT que la ligne soit comptée : aucun écart inventé", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 10);
    const before = await expectBooksBalanced();
    const id = await openCount(lyon.id);
    expect((await readCount(id)).lines).toMatchObject([{ sku: "TEE", expected: 10, gap: null }]);

    await ship(await prepared(lyon, bellecour, { TEE: 4 }, true));
    await counted(id, lyon.bin, "TEE", 6).expect(204);
    await finish(id).expect(204);

    expect(await readCount(id)).toMatchObject({
      status: "validated",
      lines: [{ sku: "TEE", expected: 10, counted: 6, gap: 0 }],
    });
    expect((await held(lyon.id, "TEE")).onHand).toBe(6);
    expect(await expectBooksBalanced()).toBe(before);
  });

  it("parti APRÈS : l'écart constaté s'applique au solde du moment, une seule fois", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 10);
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 9).expect(204);
    await ship(await prepared(lyon, bellecour, { TEE: 4 }, true));
    await finish(id).expect(204);

    expect((await held(lyon.id, "TEE")).onHand).toBe(5);
    const adjusted = await ctx.prisma.folieShopStockMovement.findMany({
      where: { reason: "count_adjust" },
    });
    expect(adjusted.map((row) => [row.delta, row.sourceType, row.sourceId])).toEqual([
      [-1, "stock_count", id],
    ]);
    await expectBooksBalanced();
  });

  it("parti PENDANT la ligne, au scan : terminer la nomme, et elle se recompte de zéro", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await threshold(HIGH_THRESHOLD_CENTS);
    const mug = (await onlineMug(await category("mugs"), "mug", 1000)).variants[0]?.sku ?? "";
    await stock(lyon, mug, 3);
    await stock(lyon, "TEE", 1);
    const id = await openCount(lyon.id, { kind: "items", skus: [mug] });
    const scan = (scans: Readonly<Record<string, string>>) =>
      admin()
        .post(`${COUNTS}/${id}/scans`)
        .send({
          scans: Object.entries(scans).map(([scanId, code]) => ({ scanId, binId: lyon.bin, code })),
        });
    await scan({ a: mug, x: "INCONNU" }).expect(204);
    await ship(await prepared(lyon, bellecour, { [mug]: 1 }, true));
    const resent = await Promise.all([scan({ a: mug, b: mug }), scan({ b: mug, c: mug })]);
    expect(statuses(resent)).toEqual([204, 204]);
    expect((await readCount(id)).lines).toMatchObject([{ counted: 3, toRecount: true }]);

    expect(messageOf(await finish(id).expect(409))).toContain("INCONNU");
    await admin().post(`${COUNTS}/${id}/scans/x/dismiss`).expect(204);
    expect(messageOf(await finish(id).expect(409))).toContain(`${mug} (GENERAL)`);
    const restart = { entryId: "r1", binId: lyon.bin, sku: mug };
    await admin().post(`${COUNTS}/${id}/recount`).send(restart).expect(204);
    await scan({ d: mug, e: mug }).expect(204);
    // Le renvoi tardif de la remise à zéro n'efface pas le nouveau comptage.
    await admin().post(`${COUNTS}/${id}/recount`).send(restart).expect(204);
    expect(messageOf(await counted(id, lyon.bin, "TEE", 1).expect(409))).toContain("d'articles");
    await finish(id).expect(204);
    expect((await held(lyon.id, mug)).onHand).toBe(2);
    await expectBooksBalanced();
  });

  it("un compté renvoyé après un départ ne relit pas le solde", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 10);
    const id = await openCount(lyon.id);
    const body = { entryId: "m1", binId: lyon.bin, sku: "TEE", counted: 10 };
    await admin().post(`${COUNTS}/${id}/counted`).send(body).expect(204);
    await ship(await prepared(lyon, bellecour, { TEE: 4 }, true));
    await admin().post(`${COUNTS}/${id}/counted`).send(body).expect(204);
    await finish(id).expect(204);
    expect((await held(lyon.id, "TEE")).onHand).toBe(6);
    await expectBooksBalanced();
  });

  it("des pièces dans un carton ne sont pas sur l'étagère, et le carton part ensuite entier", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 10);
    const transfer = await prepared(lyon, bellecour, { TEE: 4 }, true);
    const id = await openCount(lyon.id);
    expect((await readCount(id)).lines).toMatchObject([{ sku: "TEE", expected: 6 }]);
    await counted(id, lyon.bin, "TEE", 5).expect(204);
    await finish(id).expect(204);
    expect(await held(lyon.id, "TEE")).toEqual({ onHand: 9, reserved: 4 });
    await ship(transfer);
    expect((await held(lyon.id, "TEE")).onHand).toBe(5);
    await expectBooksBalanced();
  });
});

describe("Folie Shop — l'écart d'une étagère partagée", () => {
  it("se prend à l'entrepôt, puis à l'en-ligne ; une pièce trouvée va à l'entrepôt", async () => {
    const lyon = await warehouse();
    const web = await online(lyon);
    const aisle = await addBin(lyon.id, "A-1");
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 2);
    await stock(web, "TEE", 5);
    await stock(lyon, "CAP", 1);
    const id = await openCount(lyon.id);
    expect((await readCount(id)).lines).toMatchObject([
      { sku: "CAP", expected: 1 },
      { sku: "TEE", expected: 7 },
    ]);
    await counted(id, lyon.bin, "TEE", 4).expect(204);
    await counted(id, lyon.bin, "CAP", 0).expect(204);
    await counted(id, aisle, "CAP", 3).expect(204);
    await finish(id).expect(204);

    expect((await held(lyon.id, "TEE")).onHand).toBe(0);
    expect((await held(web.id, "TEE")).onHand).toBe(4);
    expect((await held(lyon.id, "CAP")).onHand).toBe(3);
    await expectBooksBalanced();
  });

  it("l'en-ligne et le transit ne se comptent pas, et le refus dit où aller", async () => {
    const lyon = await warehouse();
    const web = await online(lyon);
    const road = await transit();
    for (const [place, word] of [
      [web, "Entrepôt de Lyon"],
      [road, "transit"],
    ] as const) {
      const refused = await admin()
        .post(COUNTS)
        .set(INTENT_KEY, freshIntent())
        .send({ locationId: place.id, scope: { kind: "all" } })
        .expect(409);
      expect(messageOf(refused)).toContain(word);
    }
  });

  it("une ligne oubliée retient la fin ; « le reste est absent » la met à zéro", async () => {
    const lyon = await warehouse();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 2);
    const id = await openCount(lyon.id);
    expect(messageOf(await finish(id).expect(409))).toContain("TEE (GENERAL)");
    await finish(id, { missingIsAbsent: true }).expect(204);
    expect((await held(lyon.id, "TEE")).onHand).toBe(0);
    expect(await expectBooksBalanced()).toBe(0n);
  });

  it("deux inventaires de la même étagère : le second se recompte", async () => {
    const lyon = await warehouse();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 10);
    const ids = [await openCount(lyon.id), await openCount(lyon.id)];
    for (const id of ids) {
      await counted(id, lyon.bin, "TEE", 8).expect(204);
    }
    const responses = await Promise.all(ids.map((id) => finish(id)));
    expect(statuses(responses)).toEqual([204, 409]);
    expect((await held(lyon.id, "TEE")).onHand).toBe(8);
    await expectBooksBalanced();
  });
});

describe("Folie Shop — les promesses qu'un inventaire ne tient plus", () => {
  it("le transfert préparé revient au brouillon, et la cloche le nomme", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 10);
    await stock(lyon, "CAP", 5);
    const kept = await prepared(lyon, bellecour, { TEE: 3 }, false);
    const lost = await prepared(lyon, bellecour, { TEE: 4, CAP: 5 }, false);
    const id = await openCount(lyon.id, { kind: "items", skus: ["TEE"] });
    await counted(id, lyon.bin, "TEE", 5).expect(204);
    await finish(id).expect(204);

    expect([await transferStatus(kept), await transferStatus(lost)]).toEqual(["prepared", "draft"]);
    expect(await held(lyon.id, "TEE")).toEqual({ onHand: 5, reserved: 3 });
    expect(await held(lyon.id, "CAP")).toEqual({ onHand: 5, reserved: 0 });
    const { reference } = jsonBody<{ reference: string }>(
      await admin().get(`${TRANSFERS}/${lost}`).expect(200),
    );
    expect((await readCount(id)).releasedHolders).toEqual([reference]);
    await ctx.drain();
    const notices = await ctx.prisma.staffNotification.findMany({
      where: { kind: "folie_shop.stock_promise_released" },
    });
    expect(notices.map((notice) => notice.subject)).toEqual([expect.stringContaining(reference)]);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: "folie_shop_stock_count.validated" },
    });
    expect(facts[0]?.payload).toMatchObject({
      removedPieces: 5,
      released: [{ holderType: "transfer", holderId: lost, holderName: reference }],
    });
    await expectBooksBalanced();
  });

  it("un panier de l'en-ligne perd sa pièce, les plus récents d'abord", async () => {
    const lyon = await warehouse();
    const web = await online(lyon);
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(web, "TEE", 3);
    const first = await reserve(web.id, "TEE", 1);
    const last = await reserve(web.id, "TEE", 2);
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 2).expect(204);
    await finish(id).expect(204);
    const states = await ctx.prisma.folieShopStockReservation.findMany({
      orderBy: { placedAt: "asc" },
    });
    expect(states.map((row) => [row.holderId, row.state])).toEqual([
      [first, "live"],
      [last, "released"],
    ]);
    await expectBooksBalanced();
  });

  it("un inventaire et des gestes sur les mêmes pièces, lancés ensemble : jamais d'erreur technique", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await threshold(HIGH_THRESHOLD_CENTS);
    for (const sku of ["CAP", "TEE"]) {
      await stock(lyon, sku, 10);
    }
    const toShip = await prepared(lyon, bellecour, { TEE: 2, CAP: 2 }, true);
    const toReopen = await prepared(lyon, bellecour, { TEE: 4, CAP: 4 }, false);
    const toPrepare = await prepared(lyon, bellecour, { TEE: 1 }, false);
    await admin().post(`${TRANSFERS}/${toPrepare}/reopen`).expect(204);
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 3).expect(204);
    await counted(id, lyon.bin, "CAP", 3).expect(204);
    const responses = await Promise.all([
      finish(id),
      admin().post(`${TRANSFERS}/${toShip}/ship`),
      admin().post(`${TRANSFERS}/${toReopen}/reopen`),
      admin().post(`${TRANSFERS}/${toPrepare}/prepare`),
    ]);
    for (const response of responses) {
      expect([204, 409]).toContain(response.status);
    }
    await expectBooksBalanced();
  });
});

describe("Folie Shop — les quatre yeux", () => {
  it("sans seuil réglé tout écart attend ; qui a compté ne l'approuve pas, une autre personne oui", async () => {
    const lyon = await warehouse();
    await stock(lyon, "TEE", 10, 1_000_000n);
    const [counter, director] = [await otherAdmin("compteuse"), await otherAdmin("directrice")];
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 8, counter).expect(204);
    await finish(id).expect(204);
    expect((await readCount(id)).status).toBe("pending_approval");
    expect((await held(lyon.id, "TEE")).onHand).toBe(10);

    for (const agent of [admin(), counter]) {
      const refused = await approve(id, agent).expect(409);
      expect(messageOf(refused)).toContain("une autre personne");
    }
    const pending = await director.get(`${STOCK_VALUE}/approvals`).expect(200);
    expect(jsonBody<object>(pending)).toMatchObject({
      counts: [{ id, lines: 1, valueMillicents: "200000" }],
      writeOffs: [],
    });
    await expect(
      ctx.prisma.folieShopStockCount.update({
        where: { id },
        data: { status: "validated", validatedAt: new Date(), approvedBy: null },
      }),
    ).rejects.toThrow(/une autre personne/);

    await approve(id, director).expect(204);
    expect(await readCount(id)).toMatchObject({ status: "validated" });
    expect((await held(lyon.id, "TEE")).onHand).toBe(8);
    const value = await director.get(`${STOCK_VALUE}/counts/${id}`).expect(200);
    expect(jsonBody<object>(value)).toMatchObject({
      gaps: [{ sku: "TEE", delta: -2, valueMillicents: "-200000" }],
      absoluteMillicents: "200000",
    });
    expect(await expectBooksBalanced()).toBe(800_000n);
  });

  it("un plus ne compense pas un moins : deux écarts opposés passent le seuil ensemble", async () => {
    const lyon = await warehouse();
    await threshold(150);
    await stock(lyon, "TEE", 10, 1_000_000n);
    await stock(lyon, "CAP", 10, 1_000_000n);
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 9).expect(204);
    await counted(id, lyon.bin, "CAP", 11).expect(204);
    await finish(id).expect(204);
    expect((await readCount(id)).status).toBe("pending_approval");

    await admin()
      .post(`${STOCK_VALUE}/counts/${id}/send-back`)
      .send({ reason: "Recomptez les casquettes." })
      .expect(204);
    await counted(id, lyon.bin, "CAP", 10).expect(204);
    await finish(id).expect(204);
    expect(await readCount(id)).toMatchObject({
      status: "validated",
      sendBackReason: "Recomptez les casquettes.",
    });
    await expectBooksBalanced();
  });

  it("deux approbations lancées ensemble : une seule écrit", async () => {
    const lyon = await warehouse();
    await stock(lyon, "TEE", 10);
    const agents = [await otherAdmin("directrice"), await otherAdmin("directeur")];
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 7).expect(204);
    await finish(id).expect(204);
    const responses = await Promise.all(agents.map((agent) => approve(id, agent)));
    expect(statuses(responses)).toEqual([204, 409]);
    expect((await held(lyon.id, "TEE")).onHand).toBe(7);
    await expectBooksBalanced();
  });

  it("le stock a fondu depuis le comptage : approuver dit de recompter", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await stock(lyon, "TEE", 5);
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 1).expect(204);
    await finish(id).expect(204);
    await ship(await prepared(lyon, bellecour, { TEE: 3 }, true));
    const refused = await approve(id, await otherAdmin("directrice")).expect(409);
    expect(messageOf(refused)).toMatch(/Renvoyez-le au comptage/);
    expect((await held(lyon.id, "TEE")).onHand).toBe(2);
    await admin().post(`${COUNTS}/${id}/cancel`).expect(204);
    await expectBooksBalanced();
  });
});

describe("Folie Shop — les pertes", () => {
  const WRITE_OFFS = `${STOCK}/write-offs`;
  const read = async (id: string) =>
    jsonBody<{ reference: string; status: string }>(
      await admin().get(`${WRITE_OFFS}/${id}`).expect(200),
    );

  it("sous le seuil, sort aussitôt ; au-dessus, attend quelqu'un d'autre", async () => {
    const lyon = await warehouse();
    await stock(lyon, "TEE", 10, 1_000_000n);
    await threshold(100);
    const loss = (quantity: number) => ({
      locationId: lyon.id,
      reason: "damaged",
      lines: [{ binId: lyon.bin, sku: "TEE", quantity }],
    });
    const small = await created(WRITE_OFFS, loss(1));
    expect((await read(small)).status).toBe("posted");
    expect((await held(lyon.id, "TEE")).onHand).toBe(9);

    const big = await created(WRITE_OFFS, loss(2));
    const waiting = await read(big);
    expect(waiting.status).toBe("pending_approval");
    expect(waiting.reference).toMatch(/^PER-\d{4}-0002$/);
    expect((await held(lyon.id, "TEE")).onHand).toBe(9);
    const own = await admin().post(`${STOCK_VALUE}/write-offs/${big}/approve`).expect(409);
    expect(messageOf(own)).toContain("une autre personne");
    const agents = [await otherAdmin("directrice"), await otherAdmin("directeur")];
    const decisions = await Promise.all([
      agents[0]?.post(`${STOCK_VALUE}/write-offs/${big}/approve`),
      agents[1]?.post(`${STOCK_VALUE}/write-offs/${big}/reject`).send({ reason: "Retrouvées" }),
    ]);
    expect(statuses(decisions.flatMap((one) => (one === undefined ? [] : [one])))).toEqual([
      204, 409,
    ]);
    const left = (await read(big)).status === "posted" ? 7 : 9;
    expect((await held(lyon.id, "TEE")).onHand).toBe(left);
    await expectBooksBalanced();
  });

  it("ne touche pas une pièce promise, ni le transit", async () => {
    const [lyon, bellecour, road] = [await warehouse(), await shop(), await transit()];
    await stock(lyon, "TEE", 5);
    await prepared(lyon, bellecour, { TEE: 4 }, false);
    const declare = (place: { id: string; bin: string }, quantity: number) =>
      admin()
        .post(WRITE_OFFS)
        .set(INTENT_KEY, freshIntent())
        .send({
          locationId: place.id,
          reason: "stolen",
          lines: [{ binId: place.bin, sku: "TEE", quantity }],
        });
    expect(messageOf(await declare(lyon, 2).expect(409))).toContain("Il ne reste que 1");
    expect(messageOf(await declare(road, 1).expect(409))).toContain("transit");
    await declare(lyon, 1).expect(201);
    await expectBooksBalanced();
  });

  it("une grosse perte en route s'écrit sans approbation, et la cloche prévient sans montant", async () => {
    const [lyon, bellecour] = [await warehouse(), await shop()];
    await transit();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 10, 1_000_000n);
    const arrive = async (lost: boolean) => {
      const id = await prepared(lyon, bellecour, { TEE: 2 }, true);
      await ship(id);
      if (!lost) {
        await admin().put(`${TRANSFERS}/${id}/counts/TEE`).send({ counted: 2 }).expect(204);
      }
      await admin().post(`${TRANSFERS}/${id}/receive`).send({ everythingLost: lost }).expect(204);
    };
    await arrive(true);
    await threshold(50);
    await arrive(false);
    await arrive(true);
    await ctx.drain();
    const notices = await ctx.prisma.staffNotification.findMany({
      where: { kind: "folie_shop.transfer_loss" },
    });
    expect(notices.map((notice) => notice.audience)).toEqual(["folie_shop_stock_value:read"]);
    expect(notices[0]?.body).toContain("2 pièces en moins");
    expect(notices[0]?.body).not.toMatch(/€|200000|200/);
    await expectBooksBalanced();
  });
});

describe("Folie Shop — les droits et le figé", () => {
  it("compter ne montre aucune valeur ; la valeur ne donne pas le droit de compter", async () => {
    const lyon = await warehouse();
    await stock(lyon, "TEE", 3, 98_765n);
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 1).expect(204);
    await finish(id).expect(204);
    const role = (key: string, resource: string, action: string) =>
      admin()
        .post("/admin/staff-roles")
        .send({ key, label: key, grants: [{ resource, action }] })
        .expect(201);
    await role("direction", "folie_shop_stock_value", "write");
    await role("controle", "folie_shop_stock_value", "read");
    await role("entrepot", "folie_shop_stock", "write");
    await role("lecture", "folie_shop_stock", "read");
    const director = (await staffWithRole(ctx, "directrice", "direction")).agent;
    const auditor = (await staffWithRole(ctx, "controleuse", "controle")).agent;
    const clerk = (await staffWithRole(ctx, "magasinier", "entrepot")).agent;
    const reader = (await staffWithRole(ctx, "lecteur", "lecture")).agent;

    for (const path of [
      ...[COUNTS, `${COUNTS}/${id}`, `${STOCK}/write-offs`, `${STOCK}/shop-sales`],
      ...[`${STOCK}/discrepancies`, `${STOCK}/catalogue/without-stock`],
      `${STOCK}/catalogue/archived-products`,
    ]) {
      await ctx.http().get(path).expect(401);
      await director.get(path).expect(403);
      const seen = await reader.get(path).expect(200);
      expect(JSON.stringify(seen.body)).not.toMatch(/cents|value|98765|65843/i);
    }
    const valued = [
      `${STOCK_VALUE}/approvals`,
      `${STOCK_VALUE}/approvals/threshold`,
      `${STOCK_VALUE}/counts/${id}`,
    ];
    for (const path of valued) {
      await clerk.get(path).expect(403);
      await auditor.get(path).expect(200);
    }
    await reader.post(`${COUNTS}/${id}/cancel`).expect(403);
    await clerk.put(`${STOCK_VALUE}/approvals/threshold`).send({ amountCents: 1 }).expect(403);
    await auditor.put(`${STOCK_VALUE}/approvals/threshold`).send({ amountCents: 1 }).expect(403);
    for (const agent of [clerk, auditor]) {
      await approve(id, agent).expect(403);
    }
    await approve(id, director).expect(204);
    const facts = await ctx.prisma.activityEvent.findMany({
      where: { type: { startsWith: "folie_shop_stock" } },
    });
    expect(JSON.stringify(facts.map((fact) => fact.payload))).not.toMatch(/cents|value/i);
  });

  it("la base fige un inventaire validé, ses lignes et ses saisies", async () => {
    const lyon = await warehouse();
    await threshold(HIGH_THRESHOLD_CENTS);
    await stock(lyon, "TEE", 2);
    const id = await openCount(lyon.id);
    await counted(id, lyon.bin, "TEE", 2).expect(204);
    await finish(id).expect(204);
    const writes = [
      ctx.prisma.folieShopStockCount.updateMany({ data: { status: "counting" } }),
      ctx.prisma.folieShopStockCount.deleteMany(),
      ctx.prisma.folieShopStockCountLine.updateMany({ data: { counted: 9 } }),
      ctx.prisma.folieShopStockCountEntry.deleteMany(),
      ctx.prisma.folieShopStockCountParticipant.deleteMany(),
    ];
    for (const result of await Promise.allSettled(writes)) {
      expect(result.status).toBe("rejected");
    }
  });
});
