/**
 * E2E du **registre des règlements par virement** du bloc `invoicing` —
 * `20261204180000_le_registre_des_reglements_par_virement`
 * (`documentation/comptabilite/facturation/le-bloc-invoicing.md`).
 *
 * Ce que seul le vrai SQL prouve : « virement reçu » range le règlement au
 * registre, qui ne se modifie ni ne s'efface ; le déclencheur de transition
 * écrit la ligne d'un bon réglé par l'image d'avant (UPDATE d'une ligne, ou
 * INSERT d'un bon qui n'en avait pas), et rien pour une
 * sauvegarde sans règlement ; la recopie rend exactement ce que l'ancien
 * prédicat (« un bon de la facture cite un virement ») disait, et l'essai à
 * sec le relit ; la vérification arrête la migration sur une facture
 * déchirée ; un second règlement est refusé par le registre, et, s'il lui
 * manquait la ligne, par l'agrégat des bons.
 *
 * Les rejeux de la migration se font par un client `pg` à part, dans une
 * transaction toujours annulée : retour arrière, puis le fichier joué tel
 * quel. Les bons qu'aucune route ne sait régler ainsi (deux factures de deux
 * payeurs citant un même virement, une facture réglée en partie) y sont
 * écrits en SQL, comme l'image d'avant les écrivait : c'est le sujet.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Client } from "pg";

import { PrismaTransferSettlementDryRun } from "../src/lafoliecoffee/accounting/infrastructure/prisma-transfer-settlement-dry-run.js";
import { jsonBody } from "./e2e-harness.js";
import {
  FIRST_KEY,
  record,
  SECOND_KEY,
  today,
  transferSinceMonthStart,
} from "./bank-transfer-scene.js";
import {
  closesAt,
  ctx,
  invoicedPayer,
  servedBeforeClosure,
  setUpEntity,
  staff,
  useCollectionReturnScene,
} from "./collection-returns-scene.js";
import { testDatabaseUrl } from "./setup-env.js";

useCollectionReturnScene();

const NAME = "20261204180000_le_registre_des_reglements_par_virement";
const MIGRATION = join(process.cwd(), `prisma/migrations/${NAME}/migration.sql`);
const ROLLBACK = join(process.cwd(), `prisma/rollback/${NAME}.sql`);

/** L'ancien prédicat de « réglée par virement », tel que le lisaient les lecteurs. */
const OLD_PREDICATE = `
  SELECT io."invoice_id",
         (SELECT oc2."bank_transfer_id"
            FROM "public"."invoice_order" io2
            JOIN "public"."order_collection" oc2 ON oc2."order_id" = io2."order_id"
           WHERE io2."invoice_id" = io."invoice_id" AND io2."invoice_type" = '380'
             AND oc2."bank_transfer_id" IS NOT NULL
           ORDER BY oc2."bank_transfer_id" LIMIT 1) AS ref
    FROM (SELECT DISTINCT io."invoice_id"
            FROM "public"."invoice_order" io
            JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
           WHERE io."invoice_type" = '380' AND oc."bank_transfer_id" IS NOT NULL) io
   ORDER BY io."invoice_id"`;

const REGISTRY = `
  SELECT "invoice_id", "bank_transfer_ref" AS ref
    FROM "public"."invoice_transfer_settlement" ORDER BY "invoice_id"`;

interface Scene {
  readonly entityId: string;
  /** La facture d'un bon de chaque payeur, et celle de deux bons du troisième. */
  readonly settled: { readonly id: string; readonly totalTtcCents: number };
  readonly open: string;
  readonly twoOrders: string;
}

/** Une entité, trois payeurs au virement, leurs factures du mois émises. */
async function scene(): Promise<Scene> {
  const entityId = await setUpEntity(staff);
  const payers: string[] = [];
  for (const sub of ["x2-settled", "x2-open", "x2-two"]) {
    const payer = await invoicedPayer(ctx, staff, entityId, closesAt, { ownerSub: sub });
    await transferSinceMonthStart(entityId, payer);
    payers.push(payer);
  }
  const [settledPayer, openPayer, twoPayer] = payers as [string, string, string];
  await servedBeforeClosure(ctx, "x2-two", twoPayer, closesAt);
  await staff()
    .post("/admin/accounting/monthly-invoices")
    .send({ legalEntityId: entityId, periodClosesAt: closesAt.toISOString() })
    .expect(200);
  const invoiceOf = (payer: string) =>
    ctx.prisma.invoice.findFirstOrThrow({ where: { payerCompanyId: payer, type: "380" } });
  const settled = await invoiceOf(settledPayer);
  return {
    entityId,
    settled: { id: settled.id, totalTtcCents: settled.totalTtcCents },
    open: (await invoiceOf(openPayer)).id,
    twoOrders: (await invoiceOf(twoPayer)).id,
  };
}

function settle(s: Scene, key: string) {
  return record(
    s.entityId,
    {
      amountCents: s.settled.totalTtcCents,
      receivedOn: today(),
      reference: "VIR",
      invoiceIds: [s.settled.id],
    },
    key,
  );
}

/** Une transaction `pg` toujours annulée ; rend ce que `body` rend. */
async function inRolledBack<T>(body: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  try {
    await client.query("BEGIN");
    return await body(client);
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
}

/** La ligne d'encaissement d'un bon, `due` : l'absence de ligne vaut `due`, la voici écrite. */
async function dueRow(client: Client, orderId: string) {
  await client.query(
    `INSERT INTO "public"."order_collection" ("order_id", "state", "amount_cents", "updated_at")
     VALUES ($1, 'due', 100, now()) ON CONFLICT ("order_id") DO NOTHING`,
    [orderId],
  );
}

/**
 * Règle un bon comme l'image d'avant : l'état, le virement, l'instant — par
 * un UPDATE d'une ligne existante, le cas que le déclencheur de transition
 * écoute.
 */
async function settleOrderBySql(client: Client, orderId: string, transferId: string) {
  await dueRow(client, orderId);
  await client.query(
    `UPDATE "public"."order_collection"
        SET "state" = 'settled_by_transfer', "bank_transfer_id" = $2,
            "settled_by_staff_id" = 'staff-e2e', "updated_at" = now()
      WHERE "order_id" = $1`,
    [orderId, transferId],
  );
}

async function ordersOf(invoiceId: string): Promise<readonly string[]> {
  const rows = await ctx.prisma.invoiceOrder.findMany({
    where: { invoiceId },
    orderBy: { position: "asc" },
  });
  return rows.map((row) => row.orderId);
}

/** Retour arrière, `prepare`, puis la migration ; rend son erreur ou les deux lectures. */
async function replay(prepare: (client: Client) => Promise<void>) {
  return inRolledBack(async (client) => {
    await client.query(readFileSync(ROLLBACK, "utf8"));
    await prepare(client);
    const before = (await client.query(OLD_PREDICATE)).rows;
    try {
      await client.query(readFileSync(MIGRATION, "utf8"));
    } catch (error) {
      return { error: error instanceof Error ? error : new Error(String(error)) };
    }
    return { before, after: (await client.query(REGISTRY)).rows, error: null };
  });
}

describe("« virement reçu » range le règlement au registre du bloc", () => {
  it("une ligne par facture, sous l'identifiant du virement ; elle ne change ni ne s'efface", async () => {
    const s = await scene();
    const transfer = jsonBody<{ transferId: string }>(await settle(s, FIRST_KEY).expect(201));

    expect(await ctx.prisma.invoiceTransferSettlement.findMany()).toEqual([
      expect.objectContaining({ invoiceId: s.settled.id, bankTransferRef: transfer.transferId }),
    ]);
    await expect(
      ctx.prisma.invoiceTransferSettlement.update({
        where: { invoiceId: s.settled.id },
        data: { bankTransferRef: "vir_autre" },
      }),
    ).rejects.toThrow(/invoice_transfer_settlement_immutable/u);
    await expect(
      ctx.prisma.invoiceTransferSettlement.delete({ where: { invoiceId: s.settled.id } }),
    ).rejects.toThrow(/invoice_transfer_settlement_immutable/u);
  });

  it("« à rapprocher » ne rend plus la facture réglée, et garde l'autre", async () => {
    const s = await scene();
    await settle(s, FIRST_KEY).expect(201);

    const unpaid = jsonBody<{ invoices: readonly { invoiceId: string }[] }>(
      await staff().get("/admin/accounting/transfer-invoices/unpaid").expect(200),
    );

    const ids = unpaid.invoices.map((invoice) => invoice.invoiceId);
    expect(ids).not.toContain(s.settled.id);
    expect(ids).toEqual(expect.arrayContaining([s.open, s.twoOrders]));
  });
});

describe("le second règlement d'une facture, deux gardes", () => {
  it("le registre la porte : 409 qui nomme la facture, rien de plus d'écrit", async () => {
    const s = await scene();
    await settle(s, FIRST_KEY).expect(201);

    const refusal = await settle(s, SECOND_KEY).expect(409);

    expect(JSON.stringify(refusal.body)).toContain(
      "accounting.bank_transfer.invoice_already_settled",
    );
    expect(await ctx.prisma.invoiceTransferSettlement.count()).toBe(1);
  });

  it("le registre a perdu la ligne : l'agrégat des bons refuse quand même", async () => {
    const s = await scene();
    await settle(s, FIRST_KEY).expect(201);
    // Un retour arrière au-delà de X3 sans le déclencheur : la ligne manque.
    await ctx.prisma.$executeRawUnsafe(
      `ALTER TABLE "public"."invoice_transfer_settlement" DISABLE TRIGGER "invoice_transfer_settlement_immutable"`,
    );
    try {
      await ctx.prisma.invoiceTransferSettlement.deleteMany();
    } finally {
      await ctx.prisma.$executeRawUnsafe(
        `ALTER TABLE "public"."invoice_transfer_settlement" ENABLE TRIGGER "invoice_transfer_settlement_immutable"`,
      );
    }

    const refusal = await settle(s, SECOND_KEY).expect(409);

    expect(JSON.stringify(refusal.body)).toContain("accounting.collection.order_transition");
    expect(await ctx.prisma.invoiceTransferSettlement.count()).toBe(0);
  });
});

describe("le déclencheur de transition", () => {
  it("un bon réglé par l'image d'avant : la ligne de sa facture, à l'instant du bon", async () => {
    const s = await scene();
    const [orderId] = await ordersOf(s.open);

    const rows = await inRolledBack(async (client) => {
      await settleOrderBySql(client, orderId ?? "", "vir_avant");
      await client.query(`SET CONSTRAINTS "order_collection_settles_invoice" IMMEDIATE`);
      return (
        await client.query<{ invoice_id: string; bank_transfer_ref: string; at_order: boolean }>(
          `SELECT s."invoice_id", s."bank_transfer_ref", s."settled_at" = oc."updated_at" AS at_order
             FROM "public"."invoice_transfer_settlement" s, "public"."order_collection" oc
            WHERE oc."order_id" = $1`,
          [orderId],
        )
      ).rows;
    });

    expect(rows).toEqual([{ invoice_id: s.open, bank_transfer_ref: "vir_avant", at_order: true }]);
  });

  it("le cas courant : un bon sans ligne, réglé par un INSERT de l'image d'avant", async () => {
    const s = await scene();
    const [orderId] = await ordersOf(s.open);
    expect(await ctx.prisma.orderCollection.count({ where: { orderId: orderId ?? "" } })).toBe(0);

    const rows = await inRolledBack(async (client) => {
      await client.query(
        `INSERT INTO "public"."order_collection"
           ("order_id", "state", "amount_cents", "bank_transfer_id", "settled_by_staff_id", "updated_at")
         VALUES ($1, 'settled_by_transfer', 100, 'vir_insert', 'staff-e2e', now())`,
        [orderId],
      );
      await client.query(`SET CONSTRAINTS "order_collection_settles_invoice_on_insert" IMMEDIATE`);
      return (
        await client.query<{ invoice_id: string; bank_transfer_ref: string }>(
          `SELECT "invoice_id", "bank_transfer_ref" FROM "public"."invoice_transfer_settlement"`,
        )
      ).rows;
    });

    expect(rows).toEqual([{ invoice_id: s.open, bank_transfer_ref: "vir_insert" }]);
  });

  it("une sauvegarde sans règlement n'écrit rien", async () => {
    const s = await scene();
    const [orderId] = await ordersOf(s.open);

    const count = await inRolledBack(async (client) => {
      await dueRow(client, orderId ?? "");
      await client.query(
        `UPDATE "public"."order_collection" SET "updated_at" = now(), "bank_transfer_id" = NULL
          WHERE "order_id" = $1`,
        [orderId],
      );
      await client.query(`SET CONSTRAINTS "order_collection_settles_invoice" IMMEDIATE`);
      return (
        await client.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM "public"."invoice_transfer_settlement"`,
        )
      ).rows;
    });

    expect(count).toEqual([{ n: 0 }]);
  });
});

describe("la recopie et sa vérification", () => {
  it("égale l'ancien prédicat : réglée, non réglée, deux factures d'un virement", async () => {
    const s = await scene();
    const transfer = jsonBody<{ transferId: string }>(await settle(s, FIRST_KEY).expect(201));
    const twoOrders = await ordersOf(s.twoOrders);

    const replayed = await replay(async (client) => {
      for (const orderId of twoOrders) {
        await settleOrderBySql(client, orderId, transfer.transferId);
      }
    });

    expect(replayed.error).toBeNull();
    expect(replayed.after).toEqual(replayed.before);
    expect(replayed.after).toEqual(
      [
        { invoice_id: s.settled.id, ref: transfer.transferId },
        { invoice_id: s.twoOrders, ref: transfer.transferId },
      ].sort((a, b) => a.invoice_id.localeCompare(b.invoice_id)),
    );
  });

  it("l'essai à sec rend ce que le registre porte, et aucun refus", async () => {
    const s = await scene();
    const transfer = jsonBody<{ transferId: string }>(await settle(s, FIRST_KEY).expect(201));
    const dryRun = new PrismaTransferSettlementDryRun(ctx.prisma);

    expect((await dryRun.copies()).map((copy) => [copy.invoiceId, copy.bankTransferRef])).toEqual([
      [s.settled.id, transfer.transferId],
    ]);
    expect(await dryRun.tornInvoices()).toEqual([]);
  });

  it("refuse une facture dont des bons sont réglés et d'autres non — rien n'est appliqué", async () => {
    const s = await scene();
    const [first] = await ordersOf(s.twoOrders);

    const replayed = await replay(async (client) => {
      await settleOrderBySql(client, first ?? "", "vir_moitie");
    });

    expect(replayed.error?.message).toMatch(/le_registre_des_reglements_par_virement/u);
  });

  it("refuse une facture dont les bons citent deux virements", async () => {
    const s = await scene();
    const [first, second] = await ordersOf(s.twoOrders);

    const replayed = await replay(async (client) => {
      await settleOrderBySql(client, first ?? "", "vir_un");
      await settleOrderBySql(client, second ?? "", "vir_deux");
    });

    expect(replayed.error?.message).toMatch(/le_registre_des_reglements_par_virement/u);
  });
});
