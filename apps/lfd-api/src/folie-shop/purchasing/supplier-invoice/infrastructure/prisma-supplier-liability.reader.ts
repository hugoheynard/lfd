import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  SupplierLiabilityReader,
  type SupplierLiability,
} from "../../channels/supplier-liability.reader.js";
import { CurrencyCode } from "../../shared/domain/currency-code.js";

interface LiabilityRow {
  readonly supplier_id: string;
  readonly supplier_name: string;
  readonly currency_code: string;
  readonly invoices: number;
  readonly invoiced_minor: bigint;
}

/** Une somme de produits : Prisma ne sait pas l'agréger, Postgres la fait en `bigint`. */
@Injectable()
export class PrismaSupplierLiabilityReader extends SupplierLiabilityReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async validated(): Promise<readonly SupplierLiability[]> {
    const rows = await this.prisma.$queryRaw<LiabilityRow[]>`
      SELECT s."id" AS "supplier_id", s."name" AS "supplier_name", i."currency_code",
             COUNT(DISTINCT i."id")::int AS "invoices",
             SUM(l."pieces"::bigint * l."unit_price_minor")::bigint AS "invoiced_minor"
      FROM "folie_shop"."supplier_invoice" i
      JOIN "folie_shop"."supplier" s ON s."id" = i."supplier_id"
      JOIN "folie_shop"."supplier_invoice_line" l ON l."invoice_id" = i."id"
      WHERE i."status" = 'validated'
      GROUP BY s."id", s."name", i."currency_code"
      ORDER BY s."name", s."id", i."currency_code"`;
    return rows.map((row) => ({
      supplierId: row.supplier_id,
      supplierName: row.supplier_name,
      currencyCode: row.currency_code,
      currencyExponent: CurrencyCode.of(row.currency_code).exponent,
      invoices: row.invoices,
      invoicedMinor: row.invoiced_minor,
    }));
  }
}
