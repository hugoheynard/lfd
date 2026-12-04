import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { EntityLogo } from "../src/legal-entities/channels/readings/entity-logo.js";
import { InvoiceFontSource } from "../src/invoicing/documents/domain/ports/invoice-font-source.js";
import { InvoiceNumbering } from "../src/invoicing/numbering/domain/ports/invoice-numbering.js";
import { invoiceDocumentLinesOf } from "../src/invoicing/documents/infrastructure/invoice-document-json.js";
import { invoiceLinesJson } from "../src/invoicing/invoice/infrastructure/invoice-json.js";
import { INVOICE_V2_FIXTURE_DIRECTORY } from "../src/invoicing/documents/infrastructure/__tests__/invoice-v2-fixture.js";
import { ConvertV1Invoices } from "../src/invoicing/invoice/legacy-v1/conversion/convert-v1.js";
import { Prisma } from "../src/platform/database/client/client.js";
import { UnitOfWork } from "../src/platform/database/unit-of-work.js";
import { CustomerDocumentStore } from "../src/platform/storage/customer-document-store.js";
import { DocumentStore } from "../src/platform/storage/document-store.js";
import { InvoiceDocumentRenderer } from "../src/invoicing/documents/application/invoice-document-renderer.js";
import { paidCardOrder } from "./invoicing-compare-cases.js";
import {
  accountCustomer,
  beforeClosure,
  ctx,
  entity,
  keepPdf,
  monthlyInvoiceOf,
} from "./invoicing-compare-scene.js";

/** Les deux pièces v1 de la scène : l'une archivée, l'autre sans document. */
export const WITH_DOCUMENT = "01M8QAT0K0XHXMD4ZZA70V1D01";
export const WITHOUT_DOCUMENT = "01M8QAT0K0XHXMD4ZZA70V1D02";

/**
 * La preuve de l'outil `invoicing:convert-v1 --dry-run`, assemblée ici avec
 * les vrais adaptateurs (base, stockage, polices, logo) — comme le contexte
 * minimal de l'outil la monte. Elle n'écrit rien.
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

/**
 * La scène, reposée à chaque cas (la base est remise à zéro entre deux) : une
 * facture carte émise en v2, et ses deux copies v1, l'une archivée.
 *
 * @returns l'id de la pièce émise en v2.
 */
export async function twoLegacyPieces(): Promise<string> {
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
