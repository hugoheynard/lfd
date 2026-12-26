import type { IssuanceReadiness } from "../../../invoicing/channels/readings/index.js";
import type { CreditorSnapshot } from "../domain/creditor-snapshot.js";
import { BANK_CARD, SEPA_CREDIT_TRANSFER } from "../../../invoicing/channels/body/index.js";
import type { StatementBuyer } from "../domain/entities/billing-statement.js";
import type { CardGroupedIssue } from "../domain/ports/card-grouped-closure-invoicing.js";
import type { MonthlyInvoiceOutcomeKey } from "../domain/ports/monthly-invoice-outcomes.js";
import type { BillingCycle } from "../domain/services/billing-cycle.js";
import { invoicePeriodOf, periodLabelOf } from "../domain/services/invoicing-closures.js";
import {
  invoiceRequestFromDossier,
  type OrderInvoiceRequest,
} from "../domain/services/invoice-from-dossier.js";
import { ACCOUNT_ORDER_GUARDS, guardOrders } from "../domain/services/guarded-order-references.js";
import { publicInvoiceDueOn } from "../../../invoicing/channels/documents/index.js";
import { simulateInvoiceDossier } from "../domain/services/invoice-dossier.js";
import { orderPretaxCents } from "../domain/services/invoice-order-consistency.js";
import type {
  CardGroupedReport,
  MonthlyInvoiceReport,
} from "../domain/services/monthly-invoice-report.js";
import {
  invoicePaymentMeansOf,
  type PayerInvoicePlan,
} from "../domain/services/monthly-invoicing.js";
import type { SeparateOrder } from "../domain/services/separate-invoices.js";
import type { MonthlyContext } from "./monthly-invoice-support.js";

/**
 * Les pièces pures d'une facture de période — la clôture
 * (`IssueMonthlyInvoicesHandler`) et « Engagement reçu » sur un devis : ce
 * qu'elle fige une fois (`closure-issuance.ts`), la facture d'un payeur, sa
 * clé d'issue, et le rapport. Sorties du handler pour qu'il
 * n'orchestre que les lectures et les transactions.
 */

/** Ce qui ne change pas d'un payeur à l'autre dans un passage. */
export interface Issuance {
  readonly legalEntityId: string;
  readonly period: BillingCycle;
  /** La période affichée de la clôture — la plus longue de celles qui s'y closent. */
  readonly periodLabel: string;
  /**
   * La période de CHAQUE payeur close ici (M2) : sur le calendrier à la
   * clôture, figée sur le devis à « Engagement reçu ».
   */
  readonly payerPeriodOf: (payerId: string) => BillingCycle;
  readonly issuedOn: string;
  /**
   * L'échéance du cycle — le jour de prélèvement du lot qui prendra la
   * facture. Celle de tout moyen autre que le virement.
   */
  readonly collectionDueOn: string;
  /** L'échéance d'une facture au virement : `issuedOn` plus le réglage de l'entité (V6). */
  readonly transferDueOn: string;
  readonly creditor: CreditorSnapshot;
  readonly context: MonthlyContext;
  readonly at: Date;
}

export type PayerIssue =
  | {
      readonly kind: "issued";
      readonly payerCompanyId: string;
      readonly number: string;
      readonly issuedOn: string;
      /** La commande que la facture porte à part ; absente : la facture habituelle. */
      readonly separateOrderId?: string;
    }
  | {
      readonly kind: "blocked";
      readonly payerCompanyId: string;
      readonly message: string;
      /** Comme pour une facture émise. */
      readonly separateOrderId?: string;
    }
  /** Le groupe est rangé dans un devis de période (P2 bis) : pas de facture. */
  | { readonly kind: "quoted"; readonly payerCompanyId: string; readonly number: string }
  /**
   * Toutes ses commandes ont été annulées entre la préparation et l'émission
   * (lot C5, C5.3) : rien d'émis, rien de signalé.
   */
  | { readonly kind: "void"; readonly payerCompanyId: string };

/** La demande de facture d'un payeur — rien n'y est recalculé ; l'émission la numérote. */
export function requestOf(
  payer: PayerInvoicePlan,
  issuance: Issuance,
  id: string,
  readiness: Pick<IssuanceReadiness, "refusalsOf">,
): Promise<OrderInvoiceRequest> {
  const { context } = issuance;
  const computed = simulateInvoiceDossier(payer.billable.map((order) => order.frozen)).invoice;
  const buyer = context.buyers.get(payer.payerId) ?? null;
  return invoiceRequestFromDossier(
    {
      id,
      legalEntityId: issuance.legalEntityId,
      issuedOn: issuance.issuedOn,
      // La période DU PAYEUR, celle de son issue et de l'e-mail.
      billingPeriod: invoicePeriodOf(issuance.payerPeriodOf(payer.payerId)),
      ...settlementTermsOf(payer, buyer, computed.vat.totalCents, issuance),
      buyer,
      // L'adresse de livraison n'est pas figée par bon : aucune n'est imprimée
      // plutôt qu'une parmi plusieurs (rapport du lot E4).
      deliveryAddressLines: null,
      orders: guardOrders(
        payer.billable.map((order) => ({
          cited: {
            orderId: order.orderId,
            reference: order.orderNumber,
            receivedOn: context.receivedOn.get(order.orderId) ?? null,
            deliveryNoteNumbers: order.deliveryNoteNumbers,
            // Le HT du bon, du calcul même qui fait les lignes et la base (§ 5).
            pretaxCents: orderPretaxCents(order.frozen),
            // La valeur relue sous le verrou du groupe (§ 5).
            ...(order.externalOrderNumber === undefined
              ? {}
              : { externalOrderNumber: order.externalOrderNumber }),
            ...(order.freeDelivery === undefined ? {} : { freeDelivery: order.freeDelivery }),
          },
          facts: {
            unsettled: order.settlement === "unsettled",
            notPointed: order.notPointed,
            adjustmentPendingSince: order.adjustmentPendingSince,
          },
        })),
        ACCOUNT_ORDER_GUARDS,
      ),
      // Rien n'est payé d'avance sur un bon au compte : il sera prélevé ou viré.
      prepayment: null,
      // L'engagement de tous ses bons (P2) et ce que le payeur exige (E7).
      budgetCommitment: payer.budgetCommitment,
      commitmentRequirement: context.commitmentRequirements.get(payer.payerId) ?? null,
      computed,
    },
    readiness,
  );
}

/**
 * Comment la facture du payeur se règle. Un total nul ne doit rien (plan des
 * commandes à zéro, § 2.4) : ni mandat, ni virement, ni échéance — sans quoi
 * la pièce se lirait comme un prélèvement. Sinon, le moyen du payeur et son
 * échéance.
 */
function settlementTermsOf(
  payer: PayerInvoicePlan,
  buyer: StatementBuyer | null,
  totalCents: number,
  issuance: Issuance,
): Pick<OrderInvoiceRequest["invoice"], "dueOn" | "paymentMeans" | "nothingDue"> {
  if (totalCents === 0) {
    return { dueOn: null, paymentMeans: null, nothingDue: true };
  }
  const paymentMeans = invoicePaymentMeansOf(payer);
  return {
    dueOn: dueOnOf(buyer, paymentMeans?.code ?? null, issuance),
    paymentMeans,
    nothingDue: false,
  };
}

/**
 * L'échéance figée d'une facture du mois. Un organisme public : date de
 * facture + délai légal de sa forme (T1′ — l'échéance au plus tôt, celle qui
 * compte part du dépôt sur Chorus). Sinon, le virement et la carte par lien
 * (décidé par Hugo le 2026-12-18) prennent l'échéance du virement ; le
 * prélèvement et la facture sans mandat gardent celle du cycle (Hugo,
 * 2026-11-13).
 */
function dueOnOf(
  buyer: StatementBuyer | null,
  meansCode: string | null,
  issuance: Issuance,
): string {
  const publicDueOn =
    buyer === null ? null : publicInvoiceDueOn(issuance.issuedOn, buyer.legalForm);
  if (publicDueOn !== null) {
    return publicDueOn;
  }
  return meansCode === SEPA_CREDIT_TRANSFER || meansCode === BANK_CARD
    ? issuance.transferDueOn
    : issuance.collectionDueOn;
}

export function outcomeKey(payer: PayerInvoicePlan, issuance: Issuance): MonthlyInvoiceOutcomeKey {
  return {
    legalEntityId: issuance.legalEntityId,
    periodClosesAt: issuance.period.closesAt,
    periodStartsAt: issuance.payerPeriodOf(payer.payerId).startsAt,
    payerCompanyId: payer.payerId,
    payerName: issuance.context.names.get(payer.payerId) ?? payer.payerId,
    mandateId: payer.mandate?.mandateId ?? null,
    mandateReference: payer.mandate?.reference ?? null,
    budgetCommitment: payer.budgetCommitment,
    ...separateOrderIdField(payer),
    unbillableOrders: payer.unbillable.map((order) => order.orderNumber),
    at: issuance.at,
  };
}

/** Le champ `separateOrderId`, absent pour la facture habituelle. */
export function separateOrderIdField(of: { readonly separateOrderId?: string }): {
  readonly separateOrderId?: string;
} {
  return of.separateOrderId === undefined ? {} : { separateOrderId: of.separateOrderId };
}

/** Les commandes à part que ces issues portent — celles que le rapport doit nommer. */
export function separateOrderIdsOf(issues: readonly PayerIssue[]): readonly string[] {
  return issues.flatMap((issue) =>
    issue.kind === "issued" || issue.kind === "blocked" ? (issue.separateOrderId ?? []) : [],
  );
}

export function report(
  issuance: Issuance,
  issues: readonly PayerIssue[],
  alreadyInvoiced: number,
  invoices: readonly PayerInvoicePlan[],
  cardGrouped: readonly CardGroupedIssue[],
  separateOrders: ReadonlyMap<string, SeparateOrder>,
): MonthlyInvoiceReport {
  const separateOrderField = ({
    separateOrderId: orderId,
  }: {
    readonly separateOrderId?: string;
  }): { readonly separateOrder?: SeparateOrder } =>
    orderId === undefined
      ? {}
      : { separateOrder: separateOrders.get(orderId) ?? { orderId, orderNumber: orderId } };
  return {
    periodClosesAt: issuance.period.closesAt.toISOString(),
    periodStartsAt: issuance.period.startsAt.toISOString(),
    periodLabel: issuance.periodLabel,
    issued: issues.flatMap((issue) =>
      issue.kind === "issued"
        ? [
            {
              payerCompanyId: issue.payerCompanyId,
              number: issue.number,
              issuedOn: issue.issuedOn,
              ...separateOrderField(issue),
            },
          ]
        : [],
    ),
    blocked: issues.flatMap((issue) =>
      issue.kind === "blocked"
        ? [
            {
              payerCompanyId: issue.payerCompanyId,
              message: issue.message,
              ...separateOrderField(issue),
            },
          ]
        : [],
    ),
    alreadyInvoiced,
    unbillableOrders: invoices.reduce((sum, invoice) => sum + invoice.unbillable.length, 0),
    quoted: issues.filter((issue) => issue.kind === "quoted").length,
    cardGrouped: cardGroupedReportOf(cardGrouped),
  };
}

/**
 * Les regroupées émises PAR CE PASSAGE et les payeurs signalés ; une issue
 * déjà émise ou vide n'y figure pas.
 */
export function cardGroupedReportOf(issues: readonly CardGroupedIssue[]): CardGroupedReport {
  return {
    issued: issues.flatMap((issue) =>
      issue.kind === "issued"
        ? [{ payerCompanyId: issue.payerCompanyId, number: issue.number }]
        : [],
    ),
    blocked: issues.flatMap((issue) =>
      issue.kind === "blocked"
        ? [{ payerCompanyId: issue.payerCompanyId, message: issue.message }]
        : [],
    ),
  };
}

/** « du 21 au 27 septembre 2026 » : la période du payeur, sur SA suite (M2). */
export function payerPeriodLabelOf(payerId: string, issuance: Issuance): string {
  return periodLabelOf(issuance.payerPeriodOf(payerId));
}

/** Le plus tard de deux jours `AAAA-MM-JJ`. */
export function later(left: string, right: string): string {
  return left >= right ? left : right;
}
