import { Injectable } from "@nestjs/common";

import type { InvoiceHeader } from "../../../invoicing/channels/readings/invoice-record.js";
import {
  TransferInvoiceCandidates,
  type PayerAtEntity,
} from "../../../invoicing/channels/readings/transfer-invoice-candidates.js";
import { EntityNames } from "../../../legal-entities/channels/readings/entity-names.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  COMMERCIAL_INVOICE,
  SEPA_CREDIT_TRANSFER,
} from "../../../invoicing/invoice/domain/entities/invoice.types.js";
import { UnreadableInvoiceError } from "../../../invoicing/invoice/domain/errors/invoice-errors.js";
import {
  UnpaidTransferInvoicesReader,
  type UnpaidTransferFilter,
  type UnpaidTransferInvoice,
} from "../domain/ports/unpaid-transfer-invoices.reader.js";
import { chorusStandingOfRows } from "./chorus-deposit-rows.js";
import { invoicePaymentMeansSchema } from "../../../invoicing/invoice/infrastructure/invoice-json.schema.js";
import { invoicePayerOf } from "./invoice-payer-name.js";
import {
  invoicesAsI,
  PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I,
  SETTLING_TRANSFER_OF_INVOICE_I,
} from "./transfer-trace.sql.js";

const DAY_LENGTH = 10;

/** Une ligne du journal Chorus, telle que `json_build_object` la rend (date en `AAAA-MM-JJ`). */
interface ChorusDepositJson {
  readonly kind: string;
  readonly occurredOn: string;
  readonly reason: string | null;
}

/** Ce que les tables de la comptabilité disent d'une candidate. */
interface TraceRow {
  readonly id: string;
  readonly payer_moved_to_transfer: boolean;
  readonly settled_by_transfer_id: string | null;
  readonly chorus_deposits: readonly ChorusDepositJson[];
}

/**
 * Les factures au virement (code 58 figé dans `payment_means`, ou d'un
 * payeur passé au virement depuis qu'aucun lot n'a prises) qu'aucun
 * virement reçu ne règle, puis le nom des entités au canal de la société
 * (`EntityNames`), une fois pour la liste. « Réglée » se lit sur la trace de
 * la facturation — ses bons qui citent un virement — et jamais dans les
 * tables du bloc `payment`. Un avoir n'a pas de moyen : il n'y entre pas.
 *
 * La jointure avec `invoice` est coupée en deux : la comptabilité dit ce
 * qu'elle sait (pièces réglées, payeurs passés au virement), le canal de la
 * facture rend les candidates (`TransferInvoiceCandidates`), et le prédicat
 * d'origine est rejugé sur elles, sur les seules tables de la comptabilité.
 */
@Injectable()
export class PrismaUnpaidTransferInvoicesReader extends UnpaidTransferInvoicesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly entityNames: EntityNames,
    private readonly candidates: TransferInvoiceCandidates,
  ) {
    super();
  }

  async unpaid(filter: UnpaidTransferFilter): Promise<readonly UnpaidTransferInvoice[]> {
    const candidates = await this.candidates.of({
      meansCode: SEPA_CREDIT_TRANSFER,
      alsoPayers: await this.payersMovedToTransfer(),
      exceptIds: await this.settledInvoiceIds(),
      legalEntityId: filter.legalEntityId,
      payerCompanyId: filter.payerCompanyId,
    });
    const traces = await this.tracesOf(candidates);
    const rows = candidates.flatMap((header) => {
      const trace = traces.get(header.id);
      const byTransfer =
        invoicePaymentMeansSchema.safeParse(header.paymentMeans).data?.code ===
          SEPA_CREDIT_TRANSFER || trace?.payer_moved_to_transfer === true;
      return trace !== undefined && byTransfer && trace.settled_by_transfer_id === null
        ? [{ header, trace }]
        : [];
    });
    const names = await this.entityNames.namesOf(rows.map(({ header }) => header.legalEntityId));
    return rows.map(({ header, trace }) => toUnpaid(header, trace, names));
  }

  /** Les factures dont un bon cite un virement : réglées. */
  private async settledInvoiceIds(): Promise<readonly string[]> {
    const rows = await this.prisma.$queryRaw<readonly { readonly invoice_id: string }[]>`
      SELECT DISTINCT io."invoice_id"
        FROM "public"."invoice_order" io
        JOIN "public"."order_collection" oc ON oc."order_id" = io."order_id"
       WHERE io."invoice_type" = ${COMMERCIAL_INVOICE}
         AND oc."bank_transfer_id" IS NOT NULL`;
    return rows.map((row) => row.invoice_id);
  }

  /**
   * Les payeurs dont le dernier moyen vivant est le virement, sans mandat
   * actif : les deux premières conditions de `PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I`,
   * qui est rejugé entier sur chaque candidate.
   */
  private async payersMovedToTransfer(): Promise<readonly PayerAtEntity[]> {
    const rows = await this.prisma.$queryRaw<
      readonly { readonly legal_entity_id: string; readonly payer_company_id: string }[]
    >`
      SELECT latest."legal_entity_id", latest."payer_company_id"
        FROM (SELECT DISTINCT ON (m."legal_entity_id", m."payer_company_id")
                     m."legal_entity_id", m."payer_company_id", m."means"
                FROM "public"."payer_collection_means" m
               WHERE m."cancelled_at" IS NULL
               ORDER BY m."legal_entity_id", m."payer_company_id", m."effective_from" DESC) latest
       WHERE latest."means" = 'bank_transfer'
         AND NOT EXISTS (
           SELECT 1
             FROM "public"."payment_mandates" pm
            WHERE pm."company_id" = latest."payer_company_id"
              AND pm."status" = 'active')`;
    return rows.map((row) => ({
      legalEntityId: row.legal_entity_id,
      payerCompanyId: row.payer_company_id,
    }));
  }

  /** La trace de chaque candidate et son journal Chorus, en une requête. */
  private async tracesOf(headers: readonly InvoiceHeader[]): Promise<Map<string, TraceRow>> {
    if (headers.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<readonly TraceRow[]>`
      SELECT i."id",
             ${PAYER_MOVED_TO_TRANSFER_OF_INVOICE_I} AS payer_moved_to_transfer,
             ${SETTLING_TRANSFER_OF_INVOICE_I} AS settled_by_transfer_id,
             COALESCE((SELECT json_agg(json_build_object(
                                'kind', d."kind",
                                'occurredOn', d."occurred_on",
                                'reason', d."reason"))
                         FROM "public"."invoice_chorus_deposit" d
                        WHERE d."invoice_id" = i."id"), '[]'::json) AS chorus_deposits
        FROM ${invoicesAsI(headers)}`;
    return new Map(rows.map((row) => [row.id, row]));
  }
}

function toUnpaid(
  header: InvoiceHeader,
  trace: TraceRow,
  names: ReadonlyMap<string, string>,
): UnpaidTransferInvoice {
  if (header.dueOn === null) {
    throw new UnreadableInvoiceError(header.id, "due_on");
  }
  const legalEntityName = names.get(header.legalEntityId);
  if (legalEntityName === undefined) {
    throw new UnreadableInvoiceError(header.id, "legal_entity_id");
  }
  const buyer = invoicePayerOf(header.id, header.buyer);
  return {
    invoiceId: header.id,
    number: header.number,
    legalEntityId: header.legalEntityId,
    legalEntityName,
    payerCompanyId: header.payerCompanyId,
    payerName: buyer.name,
    issuedOn: header.issuedOn.toISOString().slice(0, DAY_LENGTH),
    dueOn: header.dueOn.toISOString().slice(0, DAY_LENGTH),
    remainingCents: header.totalTtcCents - (header.prepaidCents ?? 0),
    buyerLegalForm: buyer.legalForm,
    chorus: chorusStandingOfRows(
      header.id,
      trace.chorus_deposits.map((deposit) => ({
        kind: deposit.kind,
        occurredOn: new Date(`${deposit.occurredOn}T00:00:00.000Z`),
        reason: deposit.reason,
      })),
    ),
  };
}
