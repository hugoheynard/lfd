import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  InvoiceFinder,
  type FoundInvoice,
  type InvoiceCriterion,
} from "../domain/ports/invoice-finder.js";

/** `strpos` et non `ILIKE` : un `_` tapé reste un `_`. */
@Injectable()
export class PrismaInvoiceFinder extends InvoiceFinder {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  search(criterion: InvoiceCriterion, limit: number): Promise<readonly FoundInvoice[]> {
    const matches =
      "numberPart" in criterion
        ? Prisma.sql`strpos(lower(i.number), lower(${criterion.numberPart})) > 0`
        : Prisma.sql`i.total_ttc_cents = ${criterion.totalTtcCents}`;
    return this.prisma.$queryRaw<FoundInvoice[]>`
      SELECT i.id, i.number, i.type, coalesce(i.buyer->>'name', '') AS "buyerName",
             i.issued_on AS "issuedOn", i.total_ttc_cents AS "totalTtcCents"
      FROM public.invoice i
      WHERE ${matches}
      ORDER BY i.issued_on DESC, i.number DESC
      LIMIT ${limit}
    `;
  }
}
