import type { BudgetCommitmentView } from "@lfd/contracts";
import type { SeparateOrderView } from "@lfd/backoffice-contracts";
import type {
  MonthlyInvoiceAutopilotOutcomeView,
  MonthlyInvoiceAutopilotRunView,
  InvoiceNoticeHoldView,
  MonthlyInvoiceView,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { ChorusStandings } from "../../../invoicing/channels/readings/chorus-standings.js";
import { InvoiceHeaders } from "../../../invoicing/channels/readings/invoice-headers.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  MonthlyInvoicesReader,
  type MonthlyInvoicesRead,
} from "../domain/ports/monthly-invoices.reader.js";
import { mandateReferenceOf } from "../../../invoicing/channels/body/index.js";
import { budgetCommitmentOf } from "../../../invoicing/channels/body/index.js";
import { invoicePaymentMeansSchema } from "../../../invoicing/channels/readings/index.js";
import type { SeparateOrder } from "../domain/services/separate-invoices.js";
import {
  chorusViewOf,
  monthlyIssuedInvoices,
  type MonthlyIssuedInvoice,
} from "./monthly-issued-invoices.js";
import { invoiceCollectionMeansOf } from "./invoice-collection-means.js";
import { awaitingPeriodQuotesOf } from "./period-quote-views.js";
import {
  BLOCKED_OUTCOME,
  ISSUED_OUTCOME,
  separateOrderFieldOf,
} from "./prisma-monthly-invoice-outcomes.js";
import { separateOrdersNamed } from "./separate-orders-named.js";
import { stillCarriedRefusals } from "./still-carried-refusals.js";

const OUTCOMES: readonly MonthlyInvoiceAutopilotOutcomeView[] = [
  "pending",
  "issued",
  "nothing_to_invoice",
  "not_yet_open",
  "failed",
];

/**
 * Les issues d'une clôture, leurs factures, ses devis de période en attente
 * (P2 bis), la tentative automatique et les e-mails retenus (§ 14) — cinq lectures, puis trois pour
 * les factures émises (leur tête au canal de la facture) ; trois de plus
 * quand un payeur est signalé (`stillCarriedRefusals`), une quand une facture
 * est à part.
 */
@Injectable()
export class PrismaMonthlyInvoicesReader extends MonthlyInvoicesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly headers: InvoiceHeaders,
    private readonly chorus: ChorusStandings,
  ) {
    super();
  }

  async ofPeriod(legalEntityId: string, periodClosesAt: Date): Promise<MonthlyInvoicesRead> {
    const [floor, outcomes, run, periodQuotes, holds] = await Promise.all([
      // `findFirst`, jamais `findUnique` : Prisma regroupe les `findUnique`
      // simultanés en un `id: { in: [...] }`, qu'une clé booléenne refuse
      // (« Unknown argument `in` ») — la vue lit une clôture par carte, en
      // parallèle, depuis M4c (régression : 500 sur `GET monthly-invoices`).
      this.prisma.invoicingFloor.findFirst({ where: { id: true } }),
      this.prisma.invoiceMonthlyOutcome.findMany({
        where: { legalEntityId, periodClosesAt },
        orderBy: [{ payerName: "asc" }, { mandateReference: "asc" }],
      }),
      this.prisma.invoiceAutopilotRun.findUnique({
        where: { legalEntityId_periodClosesAt: { legalEntityId, periodClosesAt } },
      }),
      awaitingPeriodQuotesOf(this.prisma, legalEntityId, periodClosesAt),
      // Les e-mails retenus non envoyés de la clôture (§ 14.5) : l'index partiel.
      this.prisma.invoiceNoticeHold.findMany({
        where: { legalEntityId, periodClosesAt, sentAt: null },
        select: { invoiceId: true, sendRequestedAt: true },
      }),
    ]);
    const notices = new Map(holds.map((hold) => [hold.invoiceId, noticeOf(hold)]));
    const blocked = outcomes.filter((row) => row.outcome === BLOCKED_OUTCOME);
    const issued = await monthlyIssuedInvoices(
      this.prisma,
      { headers: this.headers, chorus: this.chorus },
      outcomes.flatMap((row) =>
        row.outcome === ISSUED_OUTCOME && row.invoiceId !== null ? [row.invoiceId] : [],
      ),
    );
    const separate = await separateOrdersNamed(
      this.prisma,
      outcomes.flatMap((row) => separateOrderFieldOf(row.separateOrderId).separateOrderId ?? []),
    );
    return {
      floorAt: floor?.floorAt ?? null,
      invoices: outcomes.flatMap((row): MonthlyInvoiceView[] =>
        row.outcome !== ISSUED_OUTCOME || row.invoiceId === null
          ? []
          : [
              {
                ...monthlyInvoiceViewOf(row, issued(row.invoiceId)),
                ...separateViewOf(row, separate),
                notice: notices.get(row.invoiceId) ?? null,
              },
            ],
      ),
      signaled: (await stillCarriedRefusals(this.prisma, blocked, periodClosesAt)).map((row) => ({
        payerCompanyId: row.payerCompanyId,
        payerName: row.payerName,
        mandateReference: row.mandateReference,
        ...commitmentViewOf(row),
        ...separateViewOf(row, separate),
        message: row.message ?? "",
        unbillableOrders: row.unbillableOrders,
        recordedAt: row.recordedAt.toISOString(),
      })),
      periodQuotes,
      autopilotRun: run === null ? null : runView(run),
    };
  }
}

/** Les deux colonnes de clé d'une issue ; absentes de la vue quand elles sont vides (E11). */
function commitmentViewOf(row: {
  readonly budgetCommitmentNumber: string;
  readonly budgetCommitmentServiceCode: string;
}): { budgetCommitment?: BudgetCommitmentView } {
  const commitment = budgetCommitmentOf(
    row.budgetCommitmentNumber,
    row.budgetCommitmentServiceCode,
  );
  return commitment === null ? {} : { budgetCommitment: commitment };
}

/** La commande que la facture porte à part, absente de la vue pour la facture habituelle. */
function separateViewOf(
  row: { readonly separateOrderId: string },
  named: ReadonlyMap<string, SeparateOrder>,
): { separateOrder?: SeparateOrderView } {
  const { separateOrderId: orderId } = separateOrderFieldOf(row.separateOrderId);
  return orderId === undefined
    ? {}
    : { separateOrder: named.get(orderId) ?? { orderId, orderNumber: orderId } };
}

function runView(run: {
  readonly periodClosesAt: Date;
  readonly ranAt: Date;
  readonly outcome: string;
  readonly message: string | null;
}): MonthlyInvoiceAutopilotRunView | null {
  const outcome = OUTCOMES.find((known) => known === run.outcome);
  // Le CHECK tient la liste ; une autre valeur ne s'affiche pas plutôt que mal.
  if (outcome === undefined) {
    return null;
  }
  return {
    periodClosesAt: run.periodClosesAt.toISOString(),
    ranAt: run.ranAt.toISOString(),
    outcome,
    message: run.message,
  };
}

/** Une issue émise et sa facture, telles que l'écran les lit. */
function monthlyInvoiceViewOf(
  row: {
    readonly payerCompanyId: string;
    readonly payerName: string;
    readonly unbillableOrders: MonthlyInvoiceView["unbillableOrders"];
    readonly budgetCommitmentNumber: string;
    readonly budgetCommitmentServiceCode: string;
  },
  invoice: MonthlyIssuedInvoice,
): MonthlyInvoiceView {
  const { header } = invoice;
  return {
    invoiceId: header.id,
    number: header.number,
    payerCompanyId: row.payerCompanyId,
    payerName: row.payerName,
    issuedOn: dayOf(header.issuedOn),
    dueOn: header.dueOn === null ? null : dayOf(header.dueOn),
    totalCents: header.totalTtcCents,
    orderCount: invoice.orderCount,
    mandateReference: mandateReferenceOf(
      invoicePaymentMeansSchema.safeParse(header.paymentMeans).data ?? null,
    ),
    collectionMeans: invoiceCollectionMeansOf(header),
    unbillableOrders: row.unbillableOrders,
    ...commitmentViewOf(row),
    ...chorusViewOf(invoice),
  };
}

/** Une retenue non envoyée : demandée ou pas encore. */
function noticeOf(hold: { readonly sendRequestedAt: Date | null }): InvoiceNoticeHoldView {
  return hold.sendRequestedAt === null ? "held" : "send_requested";
}

function dayOf(column: Date): string {
  return column.toISOString().slice(0, 10);
}
