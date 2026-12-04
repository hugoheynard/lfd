import { Buffer } from "node:buffer";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { EntityLogo } from "../src/legal-entities/channels/readings/entity-logo.js";
import { InvoiceFontSource } from "../src/lafoliecoffee/accounting/domain/ports/invoice-font-source.js";
import { invoiceDocumentLinesJson } from "../src/lafoliecoffee/accounting/infrastructure/invoice-document-json.js";
import { INVOICE_ROW_INCLUDE } from "../src/lafoliecoffee/accounting/infrastructure/invoice.mapper.js";
import { ConvertV1Invoices } from "../src/lafoliecoffee/accounting/legacy-v1/conversion/convert-v1.js";
import type { V1PieceOutcome } from "../src/lafoliecoffee/accounting/legacy-v1/conversion/v1-piece-proof.js";
import { CustomerDocumentStore } from "../src/platform/storage/customer-document-store.js";
import { DocumentStore } from "../src/platform/storage/document-store.js";
import { ctx } from "./invoicing-compare-scene.js";
import { INVOICE_V2_FIXTURE_OUT } from "./setup-env.js";

/**
 * L'outil `invoicing:convert-v1`, monté sur l'application de la spec : il
 * n'est branché à aucun module servi, on l'assemble ici avec les vrais
 * adaptateurs (base, stockage, polices, logo).
 */
export function conversionTool(): ConvertV1Invoices {
  const get = <T>(token: abstract new (...args: never[]) => T): T =>
    ctx.app.get(token, { strict: false });
  return new ConvertV1Invoices(
    ctx.prisma,
    get(CustomerDocumentStore),
    get(InvoiceFontSource),
    get(EntityLogo),
    get(DocumentStore),
  );
}

/** Relit à blanc toutes les pièces v1, et exige qu'aucune ne soit non prouvée. */
export async function dryRunProvesAll(): Promise<readonly V1PieceOutcome[]> {
  const outcomes = await conversionTool().dryRun();
  expect(outcomes.filter((outcome) => outcome.level === "non_prouvee")).toEqual([]);
  return outcomes;
}

/**
 * Quand `LFD_INVOICE_V2_FIXTURE_OUT` est posé, écrit la ligne que la
 * conversion produirait (corps v2, document compris) et le PDF archivé : la
 * fixture du format v2, tirée du vrai chemin d'émission.
 */
export async function keepV2Fixture(name: string, outcome: V1PieceOutcome): Promise<void> {
  if (INVOICE_V2_FIXTURE_OUT === undefined || outcome.level === "non_prouvee") {
    return;
  }
  const row = await ctx.prisma.invoice.findFirstOrThrow({
    where: { number: outcome.number },
    include: INVOICE_ROW_INCLUDE,
  });
  const converted = {
    ...row,
    bodyVersion: 2,
    lines: invoiceDocumentLinesJson(outcome.converted.lines),
  };
  await mkdir(INVOICE_V2_FIXTURE_OUT, { recursive: true });
  await writeFile(
    join(INVOICE_V2_FIXTURE_OUT, `${name}.json`),
    `${JSON.stringify(converted, null, 2)}\n`,
  );
  if (row.documentKey !== null) {
    const pdf = await ctx.app.get(CustomerDocumentStore, { strict: false }).read(row.documentKey);
    await writeFile(join(INVOICE_V2_FIXTURE_OUT, `${name}.pdf`), Buffer.from(pdf));
  }
}
