/**
 * E2E du **socle du stock de la Folie Shop** — emplacements et adresses sous
 * `/folie-shop/admin/stock/…`, registre des mouvements, soldes et valeur
 * (`documentation/folie-shop/plan-stock.md`, § 2, § 5.1–5.3, § 9.2, lot S1).
 *
 * Ce que ces e2e éprouvent et qu'aucun test unitaire ne peut prouver : les
 * unicités partielles (un transit, un en-ligne actif par entrepôt) tiennent en
 * base ; une écriture au stock pose le registre, les deux soldes et la valeur
 * dans une transaction, et la somme du registre égale la valeur tenue ; deux
 * sorties de la dernière pièce lancées ensemble n'en laissent passer qu'une ;
 * les CHECK refusent un physique négatif ; le registre refuse d'être réécrit ;
 * la vérification rend un écart sans le corriger ; le droit de la valeur est
 * distinct de celui des pièces.
 */
import { CommandBus } from "@nestjs/cqrs";

import { PostStockMovementsCommand } from "../src/folie-shop/stock/ledger/application/post-stock-movements.js";
import type { StockPostingLine } from "../src/folie-shop/stock/ledger/domain/stock-posting-line.js";
import { bootstrapE2e, E2E_STAFF_SUB, jsonBody, type E2eContext } from "./e2e-harness.js";
import { staffWithRole } from "./delivery-driver-scene.js";
import { ADMIN_VERIFIER_OVERRIDE } from "./delivery-rounds-scene.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

const LOCATIONS = "/folie-shop/admin/stock/locations";
const BALANCE_CHECKS = "/folie-shop/admin/stock/checks/balances";
const VALUE_CHECKS = "/folie-shop/admin/stock-value/checks";

interface BinView {
  readonly id: string;
  readonly code: string;
  readonly founding: boolean;
  readonly status: string;
}
interface LocationView {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly hostedInId: string | null;
  readonly status: string;
  readonly bins: readonly BinView[];
}
interface Created {
  readonly id: string;
}

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({ overrides: [ADMIN_VERIFIER_OVERRIDE] });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

const admin = () => ctx.asSub(E2E_STAFF_SUB);

async function openWarehouse(name = "Entrepôt de Lyon"): Promise<LocationView> {
  const response = await admin()
    .post(LOCATIONS)
    .set(INTENT_KEY, freshIntent())
    .send({ kind: "warehouse", name })
    .expect(201);
  return readLocation(jsonBody<Created>(response).id);
}

async function readLocation(id: string): Promise<LocationView> {
  return jsonBody<LocationView>(await admin().get(`${LOCATIONS}/${id}`).expect(200));
}

async function openOnline(hostId: string): Promise<string> {
  const response = await admin()
    .post(`${LOCATIONS}/online`)
    .send({ name: "En ligne", hostId })
    .expect(201);
  return jsonBody<Created>(response).id;
}

function post(lines: readonly StockPostingLine[]): Promise<void> {
  return ctx.app
    .get(CommandBus)
    .execute<PostStockMovementsCommand, void>(
      new PostStockMovementsCommand({ type: "e2e", id: freshIntent() }, lines),
    );
}

function receipt(
  locationId: string,
  binId: string,
  quantity: number,
  value: bigint,
): StockPostingLine {
  return {
    kind: "entry",
    reason: "receipt",
    itemRef: "TSH-001-M",
    unit: "piece",
    quantity,
    valueMillicents: value,
    place: { locationId, binId },
  };
}

async function expectLedgerMatchesValue(): Promise<void> {
  const movements = await ctx.prisma.folieShopStockMovement.findMany();
  const value = await ctx.prisma.folieShopStockValue.findUnique({
    where: { itemRef: "TSH-001-M" },
  });
  expect(value?.valueMillicents).toBe(movements.reduce((sum, m) => sum + m.valueMillicents, 0n));
  expect(value?.quantity).toBe(movements.reduce((sum, m) => sum + m.delta, 0));
  const checks = await admin().get(VALUE_CHECKS).expect(200);
  expect(jsonBody<unknown[]>(checks)).toEqual([]);
}

describe("Folie Shop — les emplacements du stock", () => {
  it("ouvre entrepôt, en-ligne, quarantaine et transit, chacun avec ses adresses", async () => {
    const warehouse = await openWarehouse();
    expect(warehouse).toMatchObject({ kind: "warehouse", hostedInId: null, status: "active" });
    expect(warehouse.bins.map((bin) => [bin.code, bin.founding])).toEqual([["GENERAL", true]]);

    const onlineId = await openOnline(warehouse.id);
    expect(await readLocation(onlineId)).toMatchObject({
      kind: "online",
      hostedInId: warehouse.id,
      bins: [],
    });

    const quarantine = await admin()
      .post(`${LOCATIONS}/quarantine`)
      .set(INTENT_KEY, freshIntent())
      .send({ name: "Quarantaine Lyon", hostId: warehouse.id })
      .expect(201);
    const quarantineView = await readLocation(jsonBody<Created>(quarantine).id);
    expect(quarantineView.bins.map((bin) => bin.code)).toEqual(["QUARANTAINE"]);

    await admin().post(`${LOCATIONS}/transit`).send({ name: "Transit" }).expect(201);
    const list = jsonBody<LocationView[]>(await admin().get(LOCATIONS).expect(200));
    expect(list.map((location) => location.kind).sort()).toEqual([
      "online",
      "quarantine",
      "transit",
      "warehouse",
    ]);
  });

  it("la même clé d'intention n'ouvre qu'un entrepôt", async () => {
    const key = freshIntent();
    const first = await admin()
      .post(LOCATIONS)
      .set(INTENT_KEY, key)
      .send({ kind: "shop", name: "Bellecour" });
    const second = await admin()
      .post(LOCATIONS)
      .set(INTENT_KEY, key)
      .send({ kind: "shop", name: "Bellecour" });
    expect(jsonBody<Created>(second).id).toBe(jsonBody<Created>(first).id);
    expect(await ctx.prisma.folieShopStockLocation.count()).toBe(1);
  });

  it("un seul transit, un seul en-ligne actif par entrepôt — et la base le tient aussi", async () => {
    await admin().post(`${LOCATIONS}/transit`).send({ name: "Transit" }).expect(201);
    await admin().post(`${LOCATIONS}/transit`).send({ name: "Transit bis" }).expect(409);

    const warehouse = await openWarehouse();
    await openOnline(warehouse.id);
    await admin()
      .post(`${LOCATIONS}/online`)
      .send({ name: "Web 2", hostId: warehouse.id })
      .expect(409);

    await expect(
      ctx.prisma.folieShopStockLocation.create({
        data: { id: "t2", kind: "transit", name: "Transit forcé" },
      }),
    ).rejects.toThrow();
  });

  it("ajoute une adresse normalisée, refuse le même code, refuse une adresse à l'en-ligne", async () => {
    const warehouse = await openWarehouse();
    await admin().post(`${LOCATIONS}/${warehouse.id}/bins`).send({ code: "a-03-2" }).expect(201);
    await admin().post(`${LOCATIONS}/${warehouse.id}/bins`).send({ code: "A-03-2" }).expect(409);
    await admin().post(`${LOCATIONS}/${warehouse.id}/bins`).send({ code: "A 03" }).expect(400);
    const onlineId = await openOnline(warehouse.id);
    await admin().post(`${LOCATIONS}/${onlineId}/bins`).send({ code: "B-1" }).expect(409);
    const codes = (await readLocation(warehouse.id)).bins.map((bin) => bin.code);
    expect(codes).toEqual(["A-03-2", "GENERAL"]);
  });

  it("n'ouvre rien à qui n'a pas le droit du stock, ni la valeur à qui n'a pas le sien", async () => {
    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "comptoir-seul",
        label: "Comptoir seul",
        grants: [{ resource: "handover_counter", action: "read" }],
      })
      .expect(201);
    const counter = await staffWithRole(ctx, "comptoir-stock", "comptoir-seul");
    await counter.agent.get(LOCATIONS).expect(403);
    await counter.agent.get(BALANCE_CHECKS).expect(403);

    await admin()
      .post("/admin/staff-roles")
      .send({
        key: "entrepot",
        label: "Entrepôt, sans la valeur",
        grants: [{ resource: "folie_shop_stock", action: "write" }],
      })
      .expect(201);
    const keeper = await staffWithRole(ctx, "entrepot-stock", "entrepot");
    await keeper.agent.get(LOCATIONS).expect(200);
    await keeper.agent.get(BALANCE_CHECKS).expect(200);
    await keeper.agent.get(VALUE_CHECKS).expect(403);
  });
});

describe("Folie Shop — archiver un entrepôt pendant qu'on rouvre chez lui", () => {
  const ROUNDS = 10;

  /** Régression : les deux gestes passaient, et un entrepôt archivé hébergeait un emplacement en service. */
  it.each(["online", "quarantine"])("%s : un seul des deux gestes passe", async (kind) => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const host = await admin()
        .post(LOCATIONS)
        .set(INTENT_KEY, freshIntent())
        .send({ kind: "warehouse", name: `Entrepôt ${String(round)}` })
        .expect(201);
      const hostId = jsonBody<Created>(host).id;
      const opened = await admin()
        .post(`${LOCATIONS}/${kind}`)
        .set(INTENT_KEY, freshIntent())
        .send({ name: `Hébergé ${String(round)}`, hostId })
        .expect(201);
      const { id } = jsonBody<Created>(opened);
      await admin().post(`${LOCATIONS}/${id}/archive`).expect(204);
      const both = await Promise.all([
        admin().post(`${LOCATIONS}/${hostId}/archive`),
        admin().post(`${LOCATIONS}/${id}/reopen`),
      ]);
      expect(both.map(({ status }) => status).sort()).toEqual([204, 409]);
      const rows = await ctx.prisma.folieShopStockLocation.findMany({
        where: { id: { in: [hostId, id] }, status: "active" },
      });
      // L'entrepôt archivé n'héberge plus rien ; resté ouvert, il a retrouvé le sien.
      expect([0, 2]).toContain(rows.length);
    }
  });
});

describe("Folie Shop — deux gestes sur le même emplacement", () => {
  const ROUNDS = 10;
  const opened = async (kind: "warehouse" | "shop", name: string): Promise<string> =>
    jsonBody<Created>(
      await admin().post(LOCATIONS).set(INTENT_KEY, freshIntent()).send({ kind, name }).expect(201),
    ).id;
  const activeAmong = (...ids: readonly string[]) =>
    ctx.prisma.folieShopStockLocation.count({ where: { id: { in: [...ids] }, status: "active" } });

  /** Régression : renommer réécrivait le statut lu avant l'archivage, et rouvrait la boutique. */
  it("renommer n'annule pas un archivage lancé en même temps", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const id = await opened("shop", `Boutique ${String(round)}`);
      const [archived, renamed] = await Promise.all([
        admin().post(`${LOCATIONS}/${id}/archive`),
        admin()
          .patch(`${LOCATIONS}/${id}/name`)
          .send({ name: `Renommée ${String(round)}` }),
      ]);
      expect(archived.status).toBe(204);
      expect([204, 409]).toContain(renamed.status);
      expect(await activeAmong(id)).toBe(0);
    }
  });

  /** Même régression, par une adresse. */
  it("ajouter une adresse n'annule pas un archivage lancé en même temps", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const id = await opened("shop", `Boutique ${String(round)}`);
      const [archived, added] = await Promise.all([
        admin().post(`${LOCATIONS}/${id}/archive`),
        admin()
          .post(`${LOCATIONS}/${id}/bins`)
          .set(INTENT_KEY, freshIntent())
          .send({ code: "A-1" }),
      ]);
      expect(archived.status).toBe(204);
      expect([201, 409]).toContain(added.status);
      expect(await activeAmong(id)).toBe(0);
    }
  });

  /** Régression : l'ouverture lisait un hôte en service, et l'archivage un entrepôt vide. */
  it.each(["online", "quarantine"])(
    "ouvrir chez un entrepôt (%s) pendant qu'on l'archive : un seul passe",
    async (kind) => {
      for (let round = 0; round < ROUNDS; round += 1) {
        const hostId = await opened("warehouse", `Entrepôt ${String(round)}`);
        const [archived, hosted] = await Promise.all([
          admin().post(`${LOCATIONS}/${hostId}/archive`),
          admin()
            .post(`${LOCATIONS}/${kind}`)
            .set(INTENT_KEY, freshIntent())
            .send({ name: `Hébergé ${String(round)}`, hostId }),
        ]);
        expect([
          [204, 409],
          [409, 201],
        ]).toContainEqual([archived.status, hosted.status]);
        const active = await ctx.prisma.folieShopStockLocation.count({
          where: { OR: [{ id: hostId }, { hostedInId: hostId }], status: "active" },
        });
        expect(active).toBe(hosted.status === 201 ? 2 : 0);
      }
    },
  );
});

describe("Folie Shop — le registre, les soldes et la valeur", () => {
  it("écrit le registre, les deux soldes et la valeur ensemble, au millicentime", async () => {
    const warehouse = await openWarehouse();
    const general = warehouse.bins[0]?.id ?? "";
    const shelf = jsonBody<Created>(
      await admin().post(`${LOCATIONS}/${warehouse.id}/bins`).send({ code: "A-1" }).expect(201),
    ).id;
    const onlineId = await openOnline(warehouse.id);

    await post([receipt(warehouse.id, general, 3, 1_000n)]);
    await post([
      {
        kind: "move",
        reason: "bin_move",
        itemRef: "TSH-001-M",
        quantity: 2,
        from: { locationId: warehouse.id, binId: general },
        to: { locationId: warehouse.id, binId: shelf },
      },
    ]);
    await post([
      {
        kind: "move",
        reason: "allocate",
        itemRef: "TSH-001-M",
        quantity: 1,
        from: { locationId: warehouse.id, binId: shelf },
        to: { locationId: onlineId, binId: shelf },
      },
    ]);
    await post([
      {
        kind: "exit",
        reason: "write_off",
        itemRef: "TSH-001-M",
        quantity: 1,
        place: { locationId: onlineId, binId: shelf },
      },
    ]);

    const levels = await ctx.prisma.folieShopStockLevel.findMany({
      orderBy: [{ locationId: "asc" }, { binId: "asc" }],
    });
    expect(levels.map((l) => [l.locationId, l.binId, l.lotRef, l.onHand]).sort()).toEqual(
      [
        [warehouse.id, general, "NONE", 1],
        [warehouse.id, shelf, "NONE", 1],
        [onlineId, shelf, "NONE", 0],
      ].sort(),
    );
    const item = await ctx.prisma.folieShopStockItem.findUnique({
      where: { itemRef: "TSH-001-M" },
    });
    expect(item?.unit).toBe("piece");
    const value = await ctx.prisma.folieShopStockValue.findUnique({
      where: { itemRef: "TSH-001-M" },
    });
    expect(value).toMatchObject({ quantity: 2, valueMillicents: 667n });
    await expectLedgerMatchesValue();

    const balances = jsonBody<Record<string, unknown[]>>(
      await admin().get(BALANCE_CHECKS).expect(200),
    );
    expect(balances).toEqual({ levels: [], allocations: [], allocationsAgainstLevels: [] });
  });

  it("refuse une sortie au-delà du physique, et n'écrit rien", async () => {
    const warehouse = await openWarehouse();
    const general = warehouse.bins[0]?.id ?? "";
    await post([receipt(warehouse.id, general, 1, 500n)]);
    await expect(
      post([
        {
          kind: "exit",
          reason: "write_off",
          itemRef: "TSH-001-M",
          quantity: 2,
          place: { locationId: warehouse.id, binId: general },
        },
      ]),
    ).rejects.toThrow(/Il ne reste que 1 « TSH-001-M »/u);
    expect(await ctx.prisma.folieShopStockMovement.count()).toBe(1);
    await expectLedgerMatchesValue();
  });

  it("deux sorties de la dernière pièce lancées ensemble : une seule passe", async () => {
    const warehouse = await openWarehouse();
    const general = warehouse.bins[0]?.id ?? "";
    await post([receipt(warehouse.id, general, 1, 500n)]);
    const exit: StockPostingLine = {
      kind: "exit",
      reason: "write_off",
      itemRef: "TSH-001-M",
      quantity: 1,
      place: { locationId: warehouse.id, binId: general },
    };
    const results = await Promise.allSettled([post([exit]), post([exit])]);
    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    await expectLedgerMatchesValue();
  });

  it("la base refuse un physique négatif et la réécriture du registre", async () => {
    const warehouse = await openWarehouse();
    const general = warehouse.bins[0]?.id ?? "";
    await post([receipt(warehouse.id, general, 1, 500n)]);
    await expect(
      ctx.prisma.$executeRaw`UPDATE "folie_shop"."stock_level" SET "on_hand" = -1`,
    ).rejects.toThrow();
    await expect(
      ctx.prisma.$executeRaw`UPDATE "folie_shop"."stock_movement" SET "delta" = 2`,
    ).rejects.toThrow(/registre en ajout seul/u);
    await expect(ctx.prisma.$executeRaw`DELETE FROM "folie_shop"."stock_movement"`).rejects.toThrow(
      /registre en ajout seul/u,
    );
  });

  it("la vérification rend l'écart d'un solde réécrit sans mouvement, sans le corriger", async () => {
    const warehouse = await openWarehouse();
    const general = warehouse.bins[0]?.id ?? "";
    await post([receipt(warehouse.id, general, 2, 800n)]);
    await ctx.prisma.$executeRaw`UPDATE "folie_shop"."stock_level" SET "on_hand" = 5`;

    const report = jsonBody<{
      levels: unknown[];
      allocations: unknown[];
      allocationsAgainstLevels: unknown[];
    }>(await admin().get(BALANCE_CHECKS).expect(200));
    expect(report.levels).toEqual([
      {
        locationId: warehouse.id,
        binId: general,
        itemRef: "TSH-001-M",
        lotRef: "NONE",
        expected: 2,
        recorded: 5,
      },
    ]);
    expect(report.allocations).toEqual([]);
    expect(report.allocationsAgainstLevels).toEqual([
      {
        locationId: warehouse.id,
        binId: null,
        itemRef: "TSH-001-M",
        lotRef: "NONE",
        expected: 5,
        recorded: 2,
      },
    ]);
    const level = await ctx.prisma.folieShopStockLevel.findFirst();
    expect(level?.onHand).toBe(5);
  });

  it("n'archive ni une adresse ni un emplacement qui portent des pièces", async () => {
    const warehouse = await openWarehouse();
    const shelf = jsonBody<Created>(
      await admin().post(`${LOCATIONS}/${warehouse.id}/bins`).send({ code: "A-1" }).expect(201),
    ).id;
    await post([receipt(warehouse.id, shelf, 1, 100n)]);
    await admin().post(`${LOCATIONS}/${warehouse.id}/bins/${shelf}/archive`).expect(409);
    await admin().post(`${LOCATIONS}/${warehouse.id}/archive`).expect(409);
    const general = warehouse.bins[0]?.id ?? "";
    await admin().post(`${LOCATIONS}/${warehouse.id}/bins/${general}/archive`).expect(409);
  });
});
