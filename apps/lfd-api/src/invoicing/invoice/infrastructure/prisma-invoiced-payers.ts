import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { InvoicedPayers, type InvoicedPayer } from "../../channels/readings/invoiced-payers.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";
import { invoiceBuyerSchema } from "./invoice-json.schema.js";

interface OldestPieceRow {
  readonly id: string;
  readonly number: string;
  readonly payer_company_id: string;
  readonly buyer: unknown;
}

/**
 * Les sociétés seules (`buyer_kind = 'company'`) : un acheteur ponctuel reçoit
 * son compte à la création (`plan-facture-libre.md`, § 2.10), il n'est jamais
 * « à coder ». `DISTINCT ON` en base : une ligne par payeur, jamais toutes ses pièces.
 * `created_at` puis `id` départagent deux pièces du même jour.
 */
@Injectable()
export class PrismaInvoicedPayers extends InvoicedPayers {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(issuingApplication: string): Promise<readonly InvoicedPayer[]> {
    const rows = await this.prisma.$queryRaw<OldestPieceRow[]>`
      SELECT oldest."id", oldest."number", oldest."payer_company_id", oldest."buyer"
        FROM (SELECT DISTINCT ON ("payer_company_id")
                     "id", "number", "payer_company_id", "buyer", "issued_on", "created_at"
                FROM "public"."invoice"
               WHERE "issuing_application" = ${issuingApplication}
                 AND "buyer_kind" = 'company'
               ORDER BY "payer_company_id", "issued_on", "created_at", "id") oldest
       ORDER BY oldest."issued_on", oldest."created_at", oldest."id"`;
    return rows.map(invoicedPayerOf);
  }
}

function invoicedPayerOf(row: OldestPieceRow): InvoicedPayer {
  const buyer = invoiceBuyerSchema.safeParse(row.buyer);
  if (!buyer.success) {
    throw new UnreadableInvoiceError(row.id, `pièce ${row.number}, colonne buyer hors schéma`);
  }
  return {
    payerCompanyId: row.payer_company_id,
    legalName: buyer.data.name,
    siren: buyer.data.siren,
  };
}
