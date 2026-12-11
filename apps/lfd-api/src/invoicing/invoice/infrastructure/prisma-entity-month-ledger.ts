import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  EntityMonthLedger,
  type LedgerPiece,
} from "../../channels/readings/entity-month-ledger.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";
import {
  invoiceBuyerSchema,
  invoiceTypeSchema,
  vatBreakdownSchema,
} from "./invoice-json.schema.js";

/** `AAAA-MM-JJ`. */
const ISO_DAY_LENGTH = 10;

const LEDGER_SELECT = {
  id: true,
  number: true,
  type: true,
  issuedOn: true,
  payerCompanyId: true,
  buyer: true,
  totalHtCents: true,
  totalVatCents: true,
  totalTtcCents: true,
  vatBreakdown: true,
} as const;

interface LedgerRow {
  readonly id: string;
  readonly number: string;
  readonly type: string;
  readonly issuedOn: Date;
  readonly payerCompanyId: string;
  readonly buyer: unknown;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
  readonly vatBreakdown: unknown;
}

/**
 * Une requête, bornée sur `issued_on` (`DATE`, déjà un jour local, rendue à
 * minuit UTC), sur la société et sur l'application émettrice, dans l'ordre des rangs. La ventilation et
 * l'acheteur se relisent par les schémas de l'émission
 * (`invoice-json.schema.ts`) : une pièce hors schéma refuse le mois entier.
 */
@Injectable()
export class PrismaEntityMonthLedger extends EntityMonthLedger {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(
    legalEntityId: string,
    issuingApplication: string,
    year: number,
    month: number,
  ): Promise<readonly LedgerPiece[]> {
    const rows = await this.prisma.invoice.findMany({
      where: {
        legalEntityId,
        issuingApplication,
        issuedOn: { gte: firstDayOf(year, month), lt: firstDayOf(year, month + 1) },
      },
      select: LEDGER_SELECT,
      orderBy: [{ year: "asc" }, { rank: "asc" }],
    });
    return rows.map(ledgerPieceOf);
  }
}

/** Minuit UTC du premier jour — la forme sous laquelle Prisma rend une `DATE`. */
function firstDayOf(year: number, month: number): Date {
  return new Date(Date.UTC(year, month - 1, 1));
}

function ledgerPieceOf(row: LedgerRow): LedgerPiece {
  const type = invoiceTypeSchema.safeParse(row.type);
  const buyer = invoiceBuyerSchema.safeParse(row.buyer);
  const vat = vatBreakdownSchema.safeParse(row.vatBreakdown);
  if (!type.success) throw unreadable(row, "type");
  if (!buyer.success) throw unreadable(row, "buyer");
  if (!vat.success) throw unreadable(row, "vat_breakdown");
  return {
    id: row.id,
    number: row.number,
    type: type.data,
    issuedOn: row.issuedOn.toISOString().slice(0, ISO_DAY_LENGTH),
    payerCompanyId: row.payerCompanyId,
    buyerName: buyer.data.name,
    totalHtCents: row.totalHtCents,
    totalVatCents: row.totalVatCents,
    totalTtcCents: row.totalTtcCents,
    vatShares: vat.data.categories.map(({ rate, taxableBaseCents, vatCents }) => ({
      rate,
      taxableBaseCents,
      vatCents,
    })),
  };
}

function unreadable(row: LedgerRow, column: string): UnreadableInvoiceError {
  return new UnreadableInvoiceError(row.id, `pièce ${row.number}, colonne ${column} hors schéma`);
}
