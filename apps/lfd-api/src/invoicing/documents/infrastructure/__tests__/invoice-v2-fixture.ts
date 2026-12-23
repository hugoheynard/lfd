import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { z } from "zod";

import type { InvoiceRow } from "../../../invoice/infrastructure/invoice.mapper.js";

/**
 * **La fixture du format v2** (`le-bloc-invoicing.md`, § 9.1 B4a) : un
 * fichier par cas du jeu de la comparaison (§ 9.1) — la ligne `invoice`
 * au corps v2, pièces citées comprises — et, à côté, le PDF que ce corps
 * rend. Figée : `test/invoicing-issued-v2.e2e-spec.ts`
 * exige que l'émission v2 écrive, pour chaque cas, exactement ces lignes.
 *
 * 🔴 Les `.json` ne changent plus : une pièce v2 se relit pour toujours. Les
 * `.pdf` tiennent la mise en page du jour : ils ne se régénèrent que pour un
 * changement de mise en page voulu. Une pièce déjà rendue n'en dépend pas,
 * son PDF archivé est relu, jamais redessiné (`InvoiceDocumentRenderer`,
 * vérifié le 2026-12-16).
 */
export const INVOICE_V2_FIXTURE_DIRECTORY = join(
  dirname(fileURLToPath(import.meta.url)),
  "fixtures",
  "invoice-v2",
);

const day = z.iso.datetime().transform((value) => new Date(value));

const fixtureRowSchema = z
  .object({
    id: z.string(),
    legalEntityId: z.string(),
    // Les pièces de la fixture précèdent la colonne : La Folie Coffee, la seule.
    issuingApplication: z.string().default("lafoliecoffee"),
    // Les pièces de la fixture précèdent la sorte d'acheteur : toutes à une société.
    buyerKind: z.string().default("company"),
    number: z.string(),
    invoicePrefix: z.string(),
    year: z.number().int(),
    rank: z.number().int(),
    type: z.string(),
    correctsInvoiceId: z.string().nullable(),
    issuedOn: day,
    dueOn: day.nullable(),
    seller: z.json(),
    buyer: z.json(),
    payerCompanyId: z.string(),
    mentions: z.json(),
    lines: z.json(),
    vatBreakdown: z.json(),
    totalHtCents: z.number().int(),
    totalVatCents: z.number().int(),
    totalTtcCents: z.number().int(),
    deliveryAddress: z.json().nullable(),
    paymentMeans: z.json().nullable(),
    // Les pièces de la fixture précèdent la colonne : aucune ne doit rien.
    nothingDue: z.boolean().default(false),
    prepaidCents: z.number().int().nullable(),
    paidOn: day.nullable(),
    // Les pièces de la fixture précèdent la période figée : aucune n'en porte.
    billingPeriodStart: day.nullable().default(null),
    billingPeriodEnd: day.nullable().default(null),
    // Les pièces de la fixture précèdent l'arrondi : aucune n'en porte.
    roundingCents: z.number().int().default(0),
    budgetCommitmentNumber: z.string().nullable(),
    budgetCommitmentServiceCode: z.string().nullable(),
    bodyVersion: z.number().int(),
    documentKey: z.string().nullable(),
    documentSha256: z.string().nullable(),
    createdAt: day,
    orders: z.array(z.object({ orderId: z.string(), position: z.number().int() }).strict()),
    references: z.array(
      z
        .object({
          invoiceId: z.string(),
          position: z.number().int(),
          reference: z.string(),
          buyerReference: z.string().nullable(),
          receivedOn: day.nullable(),
          pretaxCents: z.number().int().nullable(),
          despatchAdviceNumbers: z.array(z.string()),
          freeDelivery: z.json().nullable(),
        })
        .strict(),
    ),
    corrects: z.object({ number: z.string() }).strict().nullable(),
  })
  .strict();

/** Un cas de la fixture : son nom, sa ligne, et le PDF attendu. */
export interface InvoiceV2FixtureCase {
  readonly name: string;
  readonly row: InvoiceRow;
  readonly pdf: Buffer;
}

/** Tous les cas, par nom. */
export function invoiceV2FixtureCases(): readonly InvoiceV2FixtureCase[] {
  return fixtureCasesIn(INVOICE_V2_FIXTURE_DIRECTORY);
}

/** Les cas d'un dossier de fixture : un `.json` par cas, et le `.pdf` du même nom. */
export function fixtureCasesIn(directory: string): readonly InvoiceV2FixtureCase[] {
  return readdirSync(directory)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => {
      const name = file.replace(/\.json$/u, "");
      const json: unknown = JSON.parse(readFileSync(join(directory, file), "utf8"));
      return {
        name,
        row: fixtureRowSchema.parse(json),
        pdf: readFileSync(join(directory, `${name}.pdf`)),
      };
    });
}
