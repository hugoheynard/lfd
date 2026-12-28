import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  EntityLedger,
  type LedgerPiece,
  type LedgerSettlementMeans,
} from "../../channels/readings/entity-ledger.js";
import {
  BANK_CARD,
  SEPA_CREDIT_TRANSFER,
  SEPA_DIRECT_DEBIT,
} from "../domain/entities/invoice.types.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";
import {
  invoiceBuyerKindSchema,
  invoiceBuyerSchema,
  invoicePaymentMeansSchema,
  invoiceTypeSchema,
  vatBreakdownSchema,
} from "./invoice-json.schema.js";

/** `AAAA-MM-JJ`. */
const ISO_DAY_LENGTH = 10;

/** De quoi dire comment une facture se règle. */
const SETTLEMENT_SELECT = {
  id: true,
  paymentMeans: true,
  prepaidCents: true,
  nothingDue: true,
} as const;

const LEDGER_SELECT = {
  ...SETTLEMENT_SELECT,
  corrects: { select: SETTLEMENT_SELECT },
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

interface SettlementRow {
  readonly id: string;
  readonly paymentMeans: unknown;
  readonly prepaidCents: number | null;
  readonly nothingDue: boolean;
}

interface LedgerRow extends SettlementRow {
  readonly corrects: SettlementRow | null;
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
  const settled = row.corrects ?? row;
  const means = settlementMeansOf(settled);
  if (means === null) throw unreadable(row, "payment_means");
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
    settlement: { invoiceId: settled.id, means },
  };
}

/** `null` : un moyen hors schéma. Une facture sans moyen figé n'en a aucun. */
function settlementMeansOf(row: SettlementRow): LedgerSettlementMeans | null {
  if (row.nothingDue || row.paymentMeans === null) {
    return "none";
  }
  const parsed = invoicePaymentMeansSchema.safeParse(row.paymentMeans);
  if (!parsed.success) {
    return null;
  }
  switch (parsed.data.code) {
    case SEPA_DIRECT_DEBIT:
      return "direct_debit";
    case SEPA_CREDIT_TRANSFER:
      return "bank_transfer";
    case BANK_CARD:
      return row.prepaidCents === null ? "card_due" : "card_paid";
  }
}

function unreadable(row: LedgerRow, column: string): UnreadableInvoiceError {
  return new UnreadableInvoiceError(row.id, `pièce ${row.number}, colonne ${column} hors schéma`);
}
