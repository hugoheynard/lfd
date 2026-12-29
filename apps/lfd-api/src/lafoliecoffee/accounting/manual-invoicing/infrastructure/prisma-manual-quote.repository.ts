import { Injectable } from "@nestjs/common";

import type {
  ManualQuote as ManualQuoteRow,
  Prisma,
} from "../../../../platform/database/client/client.js";
import { CorruptedRecordError, isJsonRecord } from "../../../../platform/database/json-columns.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { currentTransaction } from "../../../../platform/database/transaction.store.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import { INVOICE_BUYER_KINDS } from "../../../../invoicing/channels/body/index.js";
import {
  MANUAL_QUOTE_WRITTEN_STATES,
  ManualQuote,
  type ManualQuoteBuyer,
  type ManualQuoteState,
  type SignedManualQuote,
} from "../domain/entities/manual-quote.js";
import {
  ManualQuoteRepository,
  ManualQuotesReader,
  type ManualQuoteListQuery,
} from "../domain/ports/manual-quote.repository.js";
import { quoteAmountsOf, quoteEntryOf } from "./manual-quote-columns.js";

const PAYMENT_CHOICES = ["transfer", "on_account", "offered"] as const;
/** Une liste de devis s'arrête là : l'écran n'en montre pas davantage. */
const LIST_LIMIT = 500;

/** Verrouiller hors transaction ne verrouille rien. */
export class ManualQuoteLockOutsideTransactionError extends TechnicalError {
  constructor() {
    super(
      "accounting.manual_quote.lock_outside_transaction",
      "Un devis se relit verrouillé dans la transaction du geste : appeler ce port sous UnitOfWork.run.",
    );
  }
}

/** `2026-12-31` ↔ la colonne `DATE`, lue et écrite en UTC. */
function dateOf(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}
function dayOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Une valeur JSON écrite telle quelle : les champs absents restent absents. */
function toJson(value: unknown): Prisma.InputJsonValue {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item: unknown) => toJson(item));
  }
  if (isJsonRecord(value)) {
    const out: Record<string, Prisma.InputJsonValue> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined && item !== null) {
        out[key] = toJson(item);
      }
    }
    return out;
  }
  throw new CorruptedRecordError("manual_quote (écriture)");
}

function known<T extends string>(values: readonly T[], raw: string, field: string): T {
  const value = values.find((candidate) => candidate === raw);
  if (value === undefined) {
    throw new CorruptedRecordError(field);
  }
  return value;
}

/** Les cinq colonnes vont ensemble (`manual_quote_signed_whole`). */
function signedOf(row: ManualQuoteRow): SignedManualQuote | null {
  const { signedKey, signedFileName, signedContentType, signedReceivedAt, signedByStaffId } = row;
  if (signedKey === null) {
    return null;
  }
  if (
    signedFileName === null ||
    signedContentType === null ||
    signedReceivedAt === null ||
    signedByStaffId === null
  ) {
    throw new CorruptedRecordError("manual_quote.signed_key");
  }
  return {
    key: signedKey,
    fileName: signedFileName,
    contentType: signedContentType,
    receivedAt: signedReceivedAt,
    staffId: signedByStaffId,
  };
}

function stateOf(row: ManualQuoteRow): ManualQuoteState {
  const buyerKind = known(INVOICE_BUYER_KINDS, row.buyerKind, "manual_quote.buyer_kind");
  const buyer: ManualQuoteBuyer =
    buyerKind === "company"
      ? { kind: "company", companyId: row.buyerId }
      : { kind: "one_off_existing", oneOffBuyerId: row.buyerId };
  return {
    id: row.id,
    number: row.number,
    legalEntityId: row.legalEntityId,
    activityId: row.activityId,
    state: known(MANUAL_QUOTE_WRITTEN_STATES, row.state, "manual_quote.state"),
    revision: row.revision,
    buyer,
    buyerName: row.buyerName,
    buyerKind,
    payment: known(PAYMENT_CHOICES, row.paymentChoice, "manual_quote.payment_choice"),
    deliveredOn: dayOf(row.deliveredOn),
    deliveredUntil: dayOf(row.deliveredUntil),
    deliveryAddressLines: row.deliveryAddressLines,
    validUntil: dayOf(row.validUntil),
    entry: quoteEntryOf(row.entry),
    amounts: quoteAmountsOf(row.amounts),
    invoiceId: row.invoiceId,
    declineReason: row.declineReason,
    duplicatedFromId: row.duplicatedFromId,
    createdAt: row.createdAt,
    createdByStaffId: row.createdByStaffId,
    updatedAt: row.updatedAt,
    sentAt: row.sentAt,
    noticeRequestedAt: row.noticeRequestedAt,
    closedAt: row.closedAt,
    signed: signedOf(row),
  };
}

/** Ce qui change d'un devis à l'autre de sa vie — tout, sauf son identité. */
function columnsOf(state: ManualQuoteState) {
  return {
    activityId: state.activityId,
    state: state.state,
    revision: state.revision,
    buyerKind: state.buyerKind,
    buyerId: state.buyer.kind === "company" ? state.buyer.companyId : state.buyer.oneOffBuyerId,
    buyerName: state.buyerName,
    paymentChoice: state.payment,
    deliveredOn: dateOf(state.deliveredOn),
    deliveredUntil: dateOf(state.deliveredUntil),
    deliveryAddressLines: [...state.deliveryAddressLines],
    validUntil: dateOf(state.validUntil),
    entry: toJson(state.entry),
    amounts: toJson(state.amounts),
    totalHtCents: state.amounts.vat.taxableBaseCents,
    totalTtcCents: state.amounts.vat.totalCents,
    invoiceId: state.invoiceId,
    declineReason: state.declineReason,
    updatedAt: state.updatedAt,
    sentAt: state.sentAt,
    noticeRequestedAt: state.noticeRequestedAt,
    closedAt: state.closedAt,
    signedKey: state.signed?.key ?? null,
    signedFileName: state.signed?.fileName ?? null,
    signedContentType: state.signed?.contentType ?? null,
    signedReceivedAt: state.signed?.receivedAt ?? null,
    signedByStaffId: state.signed?.staffId ?? null,
  };
}

/** Les devis libres dans `public.manual_quote` (migration `20261213090000_le_devis_libre`). */
@Injectable()
export class PrismaManualQuoteRepository extends ManualQuoteRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async create(quote: ManualQuote): Promise<void> {
    const state = quote.toState();
    await this.prisma.manualQuote.create({
      data: {
        id: state.id,
        number: state.number,
        legalEntityId: state.legalEntityId,
        duplicatedFromId: state.duplicatedFromId,
        createdAt: state.createdAt,
        createdByStaffId: state.createdByStaffId,
        ...columnsOf(state),
      },
    });
  }

  /** `SELECT … FOR UPDATE` : la ligne reste à ce geste jusqu'au `COMMIT`. */
  async loadForUpdate(quoteId: string): Promise<ManualQuote | null> {
    if (currentTransaction() === undefined) {
      throw new ManualQuoteLockOutsideTransactionError();
    }
    const locked = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "public"."manual_quote" WHERE "id" = ${quoteId} FOR UPDATE`;
    if (locked.length === 0) {
      return null;
    }
    const row = await this.prisma.manualQuote.findUnique({ where: { id: quoteId } });
    return row === null ? null : ManualQuote.restore(stateOf(row));
  }

  async save(quote: ManualQuote): Promise<void> {
    const state = quote.toState();
    await this.prisma.manualQuote.update({ where: { id: state.id }, data: columnsOf(state) });
  }
}

@Injectable()
export class PrismaManualQuotesReader extends ManualQuotesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async byId(quoteId: string): Promise<ManualQuoteState | null> {
    const row = await this.prisma.manualQuote.findUnique({ where: { id: quoteId } });
    return row === null ? null : stateOf(row);
  }

  async list(query: ManualQuoteListQuery): Promise<readonly ManualQuoteState[]> {
    const rows = await this.prisma.manualQuote.findMany({
      where: query.legalEntityId === undefined ? {} : { legalEntityId: query.legalEntityId },
      orderBy: [{ createdAt: "desc" }, { number: "desc" }],
      take: LIST_LIMIT,
    });
    return rows.map(stateOf);
  }
}
