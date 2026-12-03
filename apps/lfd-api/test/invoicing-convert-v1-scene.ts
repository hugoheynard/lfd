import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { EntityLogo } from "../src/legal-entities/channels/readings/entity-logo.js";
import { InvoiceFontSource } from "../src/lafoliecoffee/accounting/domain/ports/invoice-font-source.js";
import { InvoiceNumbering } from "../src/lafoliecoffee/accounting/domain/ports/invoice-numbering.js";
import { invoiceDocumentLinesOf } from "../src/lafoliecoffee/accounting/infrastructure/invoice-document-json.js";
import { invoiceLinesJson } from "../src/lafoliecoffee/accounting/infrastructure/invoice-json.js";
import { INVOICE_V2_FIXTURE_DIRECTORY } from "../src/lafoliecoffee/accounting/infrastructure/__tests__/invoice-v2-fixture.js";
import { ConvertV1Invoices } from "../src/lafoliecoffee/accounting/legacy-v1/conversion/convert-v1.js";
import { V1ConversionWriter } from "../src/lafoliecoffee/accounting/legacy-v1/conversion/v1-conversion-writer.js";
import { Prisma } from "../src/platform/database/client/client.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { Clock } from "../src/platform/time/clock.js";
import { CustomerDocumentStore } from "../src/platform/storage/customer-document-store.js";
import { DocumentStore } from "../src/platform/storage/document-store.js";
import { ctx } from "./invoicing-compare-scene.js";

/**
 * L'outil `invoicing:convert-v1`, monté sur l'application de la spec : il
 * n'est branché à aucun module servi, on l'assemble ici avec les vrais
 * adaptateurs (base, stockage, polices, logo, horloge).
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
    new V1ConversionWriter(ctx.prisma, get(Clock)),
  );
}

/**
 * **Une pièce au corps v1, comme l'émission les écrivait avant le corps v2.**
 * L'émission n'en fabrique plus : on recopie une pièce émise par le vrai
 * chemin, sous le numéro suivant de sa société, ses lignes réécrites dans les
 * mots du commerce (`sku`) — des lignes simples seulement, sans remise ni
 * remplacement. Ni bons ni pièces citées : la conversion n'y touche pas. Le
 * numéro est pris par la vraie numérotation, dans une unité de travail, pour
 * que les déclencheurs du compteur l'acceptent.
 */
export async function legacyV1CopyOf(invoiceId: string, id: string): Promise<string> {
  const source = await ctx.prisma.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
  const lines = invoiceDocumentLinesOf(source.lines) ?? [];
  if (lines.some((line) => line.itemReference === undefined || line.group !== undefined)) {
    throw new TypeError("une copie v1 ne se fait que de lignes simples, à référence");
  }
  const issuedOn = source.issuedOn.toISOString().slice(0, 10);
  await ctx.app.get(UnitOfWork).run(async () => {
    const number = await ctx.app
      .get(InvoiceNumbering, { strict: false })
      .next(source.legalEntityId, issuedOn);
    const { createdAt: _createdAt, ...row } = source;
    await ctx.prisma.invoice.create({
      data: {
        ...row,
        id,
        number: number.value,
        rank: number.sequence,
        seller: row.seller ?? {},
        buyer: row.buyer ?? {},
        mentions: row.mentions ?? {},
        vatBreakdown: row.vatBreakdown ?? {},
        deliveryAddress: row.deliveryAddress ?? Prisma.DbNull,
        paymentMeans: row.paymentMeans ?? Prisma.DbNull,
        bodyVersion: 1,
        documentKey: null,
        documentSha256: null,
        lines: invoiceLinesJson(
          lines.map(({ itemReference, ...line }) => ({ ...line, sku: itemReference ?? "" })),
        ),
      },
    });
  });
  return id;
}

/** Les lignes v2 figées par la fixture de B4a, par cas. */
export function fixtureLinesByCase(): ReadonlyMap<string, unknown> {
  return new Map(
    readdirSync(INVOICE_V2_FIXTURE_DIRECTORY)
      .filter((name) => name.endsWith(".json"))
      .map((name) => {
        const row: unknown = JSON.parse(
          readFileSync(join(INVOICE_V2_FIXTURE_DIRECTORY, name), "utf8"),
        );
        const lines =
          typeof row === "object" && row !== null && "lines" in row ? row.lines : undefined;
        return [name.replace(/\.json$/u, ""), lines] as const;
      }),
  );
}
