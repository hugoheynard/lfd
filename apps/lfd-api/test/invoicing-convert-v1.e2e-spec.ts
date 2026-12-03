/**
 * E2E — **la conversion des pièces v1** (`invoicing:convert-v1`, plan
 * `documentation/comptabilite/facturation/plan-bloc-invoicing.md`, § 5.3).
 *
 * Deux pièces v1 sont posées comme l'émission les écrivait avant le corps
 * v2 : l'une avec son document rendu et archivé par la route du staff,
 * l'autre sans document. `--dry-run` les prouve sans rien écrire ; `--apply`
 * les convertit en v2, l'une prouvée par l'empreinte, l'autre « sans
 * document », et inscrit chacune au journal. `invoice_immutable` n'admet que
 * ce geste-là : sans le réglage de session, pour une autre colonne, ou pour
 * une pièce déjà v2, elle refuse. Aucune date absolue.
 */
import { InvoiceDocumentRenderer } from "../src/lafoliecoffee/accounting/application/services/invoice-document-renderer.js";
import { Prisma } from "../src/platform/database/client/client.js";
import { paidCardOrder } from "./invoicing-compare-cases.js";
import {
  accountCustomer,
  beforeClosure,
  ctx,
  entity,
  keepPdf,
  monthlyInvoiceOf,
  useInvoicingCompareScene,
} from "./invoicing-compare-scene.js";
import { conversionTool, legacyV1CopyOf } from "./invoicing-convert-v1-scene.js";

useInvoicingCompareScene();

const WITH_DOCUMENT = "01M8QAT0K0XHXMD4ZZA70V1D01";
const WITHOUT_DOCUMENT = "01M8QAT0K0XHXMD4ZZA70V1D02";
const SETTING = ["lfd", "invoice_body_conversion"].join(".");

/** Une mise à jour d'`invoice` dans sa propre transaction, réglage de session posé ou non. */
async function update(invoiceId: string, set: Prisma.Sql, withSetting: boolean): Promise<void> {
  await ctx.prisma.$transaction(async (tx) => {
    if (withSetting) {
      await tx.$executeRaw`SELECT set_config(${SETTING}, 'v1-to-v2', true)`;
    }
    await tx.$executeRaw`UPDATE "invoice" SET ${set} WHERE "id" = ${invoiceId}`;
  });
}

/**
 * La scène, reposée à chaque cas (la base est remise à zéro entre deux) : une
 * facture carte émise en v2, et ses deux copies v1, l'une archivée.
 *
 * @returns l'id de la pièce émise en v2.
 */
async function twoLegacyPieces(): Promise<string> {
  await entity();
  const customer = await accountCustomer("Café de la Conversion");
  await paidCardOrder(customer, beforeClosure(3));
  const issuedV2 = (await monthlyInvoiceOf(customer.companyId)).id;
  await legacyV1CopyOf(issuedV2, WITH_DOCUMENT);
  // Rendue comme l'abonné « Votre facture » la rendait : par sa traduction.
  await ctx.app.get(InvoiceDocumentRenderer, { strict: false }).ensure(WITH_DOCUMENT);
  await keepPdf("legacy-with-document", WITH_DOCUMENT);
  await legacyV1CopyOf(issuedV2, WITHOUT_DOCUMENT);
  return issuedV2;
}

describe("invoicing:convert-v1 — une fois, prouvée, inscrite", () => {
  it("--dry-run prouve les deux pièces v1 et n'écrit rien", async () => {
    await twoLegacyPieces();

    const outcomes = await conversionTool().dryRun();

    expect(outcomes.map((outcome) => outcome.level).sort()).toEqual(["sans_document", "sha"]);
    const versions = await ctx.prisma.invoice.findMany({
      where: { id: { in: [WITH_DOCUMENT, WITHOUT_DOCUMENT] } },
      select: { bodyVersion: true },
    });
    expect(versions.map((row) => row.bodyVersion)).toEqual([1, 1]);
    expect(await ctx.prisma.invoiceBodyConversion.count()).toBe(0);
  });

  it("🔴 sans le réglage de session, invoice_immutable refuse la conversion", async () => {
    await twoLegacyPieces();

    await expect(update(WITHOUT_DOCUMENT, Prisma.sql`"body_version" = 2`, false)).rejects.toThrow(
      /invoice_immutable/u,
    );
  });

  it("🔴 avec le réglage, une autre colonne que le corps reste gelée", async () => {
    await twoLegacyPieces();

    await expect(
      update(
        WITHOUT_DOCUMENT,
        Prisma.sql`"body_version" = 2, "total_ttc_cents" = "total_ttc_cents" + 1`,
        true,
      ),
    ).rejects.toThrow(/invoice_immutable/u);
    await expect(
      update(WITH_DOCUMENT, Prisma.sql`"body_version" = 2, "document_key" = NULL`, true),
    ).rejects.toThrow(/invoice_immutable/u);
  });

  it("🔴 avec le réglage, une pièce déjà v2 ne se réécrit pas", async () => {
    const issuedV2 = await twoLegacyPieces();

    await expect(update(issuedV2, Prisma.sql`"lines" = '[]'::jsonb`, true)).rejects.toThrow(
      /invoice_immutable/u,
    );
  });

  it("--apply convertit chaque pièce en v2, document intact, et l'inscrit au journal", async () => {
    const issuedV2 = await twoLegacyPieces();
    const before = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: WITH_DOCUMENT } });

    const run = await conversionTool().apply();

    expect(run.converted).toHaveLength(2);
    const after = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: WITH_DOCUMENT } });
    expect(after.bodyVersion).toBe(2);
    expect([after.documentKey, after.documentSha256]).toEqual([
      before.documentKey,
      before.documentSha256,
    ]);
    const source = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: issuedV2 } });
    expect(after.lines).toEqual(source.lines);
    const journal = await ctx.prisma.invoiceBodyConversion.findMany({
      orderBy: { invoiceId: "asc" },
    });
    expect(journal.map((row) => [row.invoiceId, row.proofLevel])).toEqual([
      [WITH_DOCUMENT, "sha"],
      [WITHOUT_DOCUMENT, "sans_document"],
    ]);
    expect(journal[0]?.renderedSha256).toBe(before.documentSha256);
  });

  it("relancé, --apply ne trouve plus rien, et le journal ne s'efface pas", async () => {
    await twoLegacyPieces();
    await conversionTool().apply();

    const run = await conversionTool().apply();

    expect(run.outcomes).toEqual([]);
    await expect(
      ctx.prisma.invoiceBodyConversion.deleteMany({ where: { invoiceId: WITH_DOCUMENT } }),
    ).rejects.toThrow(/invoice_body_conversion_append_only/u);
  });
});
