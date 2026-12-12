/**
 * E2E du **nettoyage des pièces v1** — `20261204140000_le_nettoyage_des_pieces_v1`
 * (`documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 9.1,
 * quatrième temps).
 *
 * Ce que seul le vrai SQL prouve : une pièce ne s'écrit plus qu'au corps v2
 * (`CHECK`), `invoice_immutable` n'admet plus le geste de conversion, et la
 * migration refuse de s'appliquer tant qu'une pièce v1 reste.
 *
 * Le rejeu se fait par un client `pg` à part, dans une transaction annulée
 * à la fin : le retour arrière (`prisma/rollback/…`) rend l'état d'avant le
 * nettoyage (après celui des migrations postérieures qui touchent le même
 * CHECK), puis le fichier de migration est joué tel quel. Seule la scène
 * du refus fabrique une pièce v1, déclencheur d'immuabilité suspendu dans
 * cette même transaction — c'est son sujet, et plus rien d'autre ne sait en
 * écrire.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { Client } from "pg";

import { InvoiceFontSource } from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { InvoiceNumbering } from "../src/invoicing/numbering/domain/ports/invoice-numbering.js";
import { Prisma } from "../src/platform/database/client/client.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { AdminTokenVerifier } from "../src/platform/auth/admin-token.verifier.js";
import { bootstrapE2e, type E2eContext } from "./e2e-harness.js";
import {
  NoFonts,
  entityWithPrefix,
  issueTwoOrders,
  stubAdminVerifier,
} from "./invoice-two-orders-scene.js";
import { testDatabaseUrl } from "./setup-env.js";

const NAME = "20261204140000_le_nettoyage_des_pieces_v1";
const MIGRATION = join(process.cwd(), `prisma/migrations/${NAME}/migration.sql`);
const ROLLBACK = join(process.cwd(), `prisma/rollback/${NAME}.sql`);
/** Les migrations postérieures qui touchent le même CHECK : défaites d'abord, la plus récente en tête. */
const LATER_ROLLBACKS = ["20261211230000_le_corps_v3_de_la_facture"].map((later) =>
  join(process.cwd(), `prisma/rollback/${later}.sql`),
);
/**
 * Un retour arrière qui ouvre sa propre transaction (`BEGIN;` … `COMMIT;`)
 * validerait celle du test, toujours annulée : ses bornes sont retirées, il
 * s'exécute dans la transaction de l'appelant.
 */
function withinCallerTransaction(sql: string): string {
  return sql.replace(/^\s*(BEGIN|COMMIT);\s*$/gmu, "");
}

const SETTING = ["lfd", "invoice_body_conversion"].join(".");

let ctx: E2eContext;

beforeAll(async () => {
  ctx = await bootstrapE2e({
    overrides: [
      { token: AdminTokenVerifier, value: stubAdminVerifier },
      { token: InvoiceFontSource, value: new NoFonts() },
    ],
  });
});

afterAll(async () => {
  await ctx.close();
});

beforeEach(async () => {
  await ctx.reset();
});

/**
 * Retour arrière, `prepare` éventuel, puis la migration, dans une
 * transaction toujours annulée. Rend l'erreur de la migration, ou `null`.
 */
async function replayCleanup(prepare: (client: Client) => Promise<void>): Promise<Error | null> {
  const client = new Client({ connectionString: testDatabaseUrl() });
  await client.connect();
  try {
    await client.query("BEGIN");
    for (const later of LATER_ROLLBACKS) {
      await client.query(withinCallerTransaction(readFileSync(later, "utf8")));
    }
    await client.query(readFileSync(ROLLBACK, "utf8"));
    await prepare(client);
    try {
      await client.query(readFileSync(MIGRATION, "utf8"));
      return null;
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
}

describe("la migration du nettoyage", () => {
  it("refuse de s'appliquer tant qu'une pièce porte le corps v1, et dit quoi lancer", async () => {
    const invoice = await issueTwoOrders(ctx, await entityWithPrefix(ctx));

    const refused = await replayCleanup(async (client) => {
      await client.query(`ALTER TABLE "public"."invoice" DISABLE TRIGGER "invoice_immutable"`);
      await client.query(`UPDATE "public"."invoice" SET "body_version" = 1 WHERE "id" = $1`, [
        invoice.id,
      ]);
      await client.query(`ALTER TABLE "public"."invoice" ENABLE TRIGGER "invoice_immutable"`);
    });

    expect(refused?.message).toMatch(/1 pièce\(s\) portent encore le corps v1/u);
    expect(refused?.message).toMatch(/Comptabilité › Conversion des factures/u);
  });

  it("s'applique sur une base où toutes les pièces sont au corps v2", async () => {
    await issueTwoOrders(ctx, await entityWithPrefix(ctx));

    expect(await replayCleanup(() => Promise.resolve())).toBeNull();
  });
});

describe("l'immuabilité stricte", () => {
  it("🔴 refuse une mise à jour, même sous le réglage de l'ancienne conversion", async () => {
    const invoice = await issueTwoOrders(ctx, await entityWithPrefix(ctx));

    await expect(
      ctx.prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config(${SETTING}, 'v1-to-v2', true)`;
        await tx.$executeRaw`
          UPDATE "public"."invoice" SET "lines" = "lines" || '[]'::jsonb WHERE "id" = ${invoice.id}`;
      }),
    ).rejects.toThrow(/invoice_immutable/u);
  });

  it("🔴 refuse une pièce écrite au corps v1", async () => {
    const invoice = await issueTwoOrders(ctx, await entityWithPrefix(ctx));
    const source = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: invoice.id } });

    await expect(
      ctx.app.get(UnitOfWork).run(async () => {
        const number = await ctx.app
          .get(InvoiceNumbering, { strict: false })
          .next(source.legalEntityId, source.issuedOn.toISOString().slice(0, 10));
        const { createdAt: _createdAt, ...row } = source;
        await ctx.prisma.invoice.create({
          data: {
            ...row,
            id: "inv_v1",
            number: number.value,
            rank: number.sequence,
            seller: row.seller ?? {},
            buyer: row.buyer ?? {},
            mentions: row.mentions ?? {},
            vatBreakdown: row.vatBreakdown ?? {},
            lines: row.lines ?? [],
            deliveryAddress: row.deliveryAddress ?? Prisma.DbNull,
            paymentMeans: row.paymentMeans ?? Prisma.DbNull,
            bodyVersion: 1,
            documentKey: null,
            documentSha256: null,
          },
        });
      }),
    ).rejects.toThrow(/invoice_body_version_known/u);
  });
});
