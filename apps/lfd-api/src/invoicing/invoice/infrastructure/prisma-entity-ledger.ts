import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { EntityLedger, type LedgerPiece } from "../../channels/readings/entity-ledger.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";
import {
  invoiceBuyerKindSchema,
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
  buyerKind: true,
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
  readonly buyerKind: string;
  readonly totalHtCents: number;
  readonly totalVatCents: number;
  readonly totalTtcCents: number;
  readonly vatBreakdown: unknown;
}

/** Une personne n'a pas de SIREN, quoi que porte la colonne. */
const PERSON_BUYER_KIND = "one_off_person";

/** L'ordre des rangs : celui des numéros. */
const RANK_ORDER = [{ year: "asc" }, { rank: "asc" }] as const;

/**
 * La ventilation et l'acheteur se relisent par les schémas de l'émission
 * (`invoice-json.schema.ts`) : une pièce hors schéma refuse tout le lot.
 */
@Injectable()
export class PrismaEntityLedger extends EntityLedger {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async idsByEntity(issuingApplication: string): Promise<ReadonlyMap<string, readonly string[]>> {
    const rows = await this.prisma.invoice.findMany({
      where: { issuingApplication },
      select: { id: true, legalEntityId: true },
      orderBy: [...RANK_ORDER],
    });
    const byEntity = new Map<string, string[]>();
    for (const { id, legalEntityId } of rows) {
      const ids = byEntity.get(legalEntityId);
      if (ids === undefined) {
        byEntity.set(legalEntityId, [id]);
      } else {
        ids.push(id);
      }
    }
    return byEntity;
  }

  async pieces(invoiceIds: readonly string[]): Promise<readonly LedgerPiece[]> {
    if (invoiceIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.invoice.findMany({
      where: { id: { in: [...invoiceIds] } },
      select: LEDGER_SELECT,
      orderBy: [...RANK_ORDER],
    });
    return rows.map(ledgerPieceOf);
  }
}

function ledgerPieceOf(row: LedgerRow): LedgerPiece {
  const type = invoiceTypeSchema.safeParse(row.type);
  const buyer = invoiceBuyerSchema.safeParse(row.buyer);
  const vat = vatBreakdownSchema.safeParse(row.vatBreakdown);
  if (!type.success) throw unreadable(row, "type");
  const kind = invoiceBuyerKindSchema.safeParse(row.buyerKind);
  if (!buyer.success) throw unreadable(row, "buyer");
  if (!kind.success) throw unreadable(row, "buyer_kind");
  if (!vat.success) throw unreadable(row, "vat_breakdown");
  return {
    id: row.id,
    number: row.number,
    type: type.data,
    issuedOn: row.issuedOn.toISOString().slice(0, ISO_DAY_LENGTH),
    payerCompanyId: row.payerCompanyId,
    buyerName: buyer.data.name,
    buyerKind: kind.data,
    buyerSiren:
      kind.data === PERSON_BUYER_KIND || buyer.data.siren === "" ? null : buyer.data.siren,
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
