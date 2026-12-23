import { instantToLocal } from "@lfd/contracts";

import { BusinessError, DomainError } from "../../../platform/shared/errors/app-error.js";
import { UnsettledCardInvoicePreparationError } from "../domain/errors/card-invoice-errors.js";
import { InvoiceIssuanceBlockedError } from "../domain/errors/invoice-issuance-blocked.error.js";
import type { BillingCycle } from "../domain/services/billing-cycle.js";
import { groupedPaidOn, groupedRounding } from "../domain/services/card-grouped-invoice.js";
import {
  CARD_PAYMENT_MEANS,
  cardInvoiceDueOn,
  type CardInvoiceCandidate,
} from "../domain/services/card-invoicing.js";
import {
  invoiceRequestFromDossier,
  type OrderInvoiceRequest,
} from "../domain/services/invoice-from-dossier.js";
import {
  CARD_ORDER_GUARDS,
  guardOrders,
  type CitedOrder,
} from "../domain/services/guarded-order-references.js";
import { isBillable } from "../domain/services/invoice-billability.js";
import { simulateInvoiceDossier } from "../domain/services/invoice-dossier.js";
import type { Invoice as ComputedInvoice } from "../domain/services/invoice-dossier.types.js";
import { invoicePeriodOf } from "../domain/services/invoicing-closures.js";
import { orderPretaxCents } from "../domain/services/invoice-order-consistency.js";
import {
  invoiceIssuanceBlockers,
  severalIssuersBlocker,
} from "../domain/services/invoice-issuance-blockers.js";
import type { CardInvoiceReaders } from "./card-invoice-support.js";

/** Une facture acquittée à composer : un payeur, ses commandes jugées `issuable`, dans l'ordre. */
export interface CardInvoiceDraft {
  readonly payerCompanyId: string;
  /** Au moins une ; une seule pour la facture par commande. */
  readonly candidates: readonly CardInvoiceCandidate[];
  readonly id: string;
  /** `AAAA-MM-JJ` — la date d'émission. */
  readonly issuedOn: string;
  /** La période du payeur, pour une facture regroupée ; absente pour une commande seule. */
  readonly period?: BillingCycle;
}

/** La facture acquittée composée — ou son refus, en clair, avant tout numéro. */
export type CardInvoiceComposition =
  | {
      readonly kind: "blocked";
      readonly legalEntityId: string | null;
      readonly payerName: string;
      readonly message: string;
    }
  | {
      readonly kind: "ready";
      readonly legalEntityId: string;
      readonly payerName: string;
      readonly request: OrderInvoiceRequest;
    };

/**
 * **La facture acquittée d'un payeur, d'une ou de plusieurs commandes carte**
 * — la facture par commande, et la facture regroupée par période
 * (`plan-facture-carte-regroupee.md`, § 3.4, § 8.4). Une ligne de référence
 * par commande (numéro, jour de livraison, BL remis) ; moyen carte ; déjà
 * payé = l'encaissé, et l'arrondi (BT-114) qui le rapproche du TTC — nul
 * pour une commande seule ; jour de paiement = le dernier des commandes, jamais après
 * l'émission ; échéance = `cardInvoiceDueOn`. Aucune ligne d'encaissement :
 * l'appelant émet en `"none"`.
 */
export async function composeCardInvoice(
  readers: CardInvoiceReaders,
  draft: CardInvoiceDraft,
): Promise<CardInvoiceComposition> {
  const { payerCompanyId } = draft;
  const buyer = (await readers.buyers.buyersOf([payerCompanyId])).get(payerCompanyId) ?? null;
  const payerName = buyer?.name ?? payerCompanyId;
  const blocked = (
    message: string,
    legalEntityId: string | null = null,
  ): CardInvoiceComposition => ({
    kind: "blocked",
    legalEntityId,
    payerName,
    message,
  });
  const issuers = await readers.issuers.activeIssuers();
  const [seller, ...others] = issuers;
  if (seller === undefined || others.length > 0) {
    const blockers =
      seller === undefined
        ? invoiceIssuanceBlockers(null, buyer)
        : [severalIssuersBlocker(issuers.length)];
    return blocked(new InvoiceIssuanceBlockedError(blockers).message);
  }
  const entityId = seller.legalEntityId;
  const blockers = invoiceIssuanceBlockers(seller, buyer);
  if (blockers.length > 0) {
    return blocked(new InvoiceIssuanceBlockedError(blockers).message, entityId);
  }
  const money = moneyRefusalOf(draft.candidates);
  if (money.kind === "refused") {
    return blocked(money.message, entityId);
  }
  try {
    const creditor = await readers.creditors.snapshot(entityId);
    if (creditor === null) {
      return blocked(`L'entité émettrice ${seller.name} est introuvable.`, entityId);
    }
    const paidOn = groupedPaidOn(
      draft.candidates.map((candidate) =>
        candidate.paidAt === null ? draft.issuedOn : instantToLocal(candidate.paidAt).day,
      ),
      draft.issuedOn,
    );
    const request = await invoiceRequestFromDossier(
      {
        id: draft.id,
        legalEntityId: entityId,
        issuedOn: draft.issuedOn,
        ...(draft.period === undefined ? {} : { billingPeriod: invoicePeriodOf(draft.period) }),
        dueOn: cardInvoiceDueOn(paidOn, draft.issuedOn),
        buyer,
        deliveryAddressLines: null,
        orders: guardOrders(
          draft.candidates.map((candidate) => ({ cited: citedOrderOf(candidate), facts: {} })),
          CARD_ORDER_GUARDS,
        ),
        paymentMeans: CARD_PAYMENT_MEANS,
        // L'encaissé net d'ajustements : la somme des facturables, chacun
        // égal au TTC de sa commande seule (`moneyRefusalOf`) ; l'arrondi le
        // rapproche du TTC de la facture (§ 8.12).
        prepayment: {
          amountCents: money.computed.vat.totalCents + money.roundingCents,
          paidOn,
          roundingCents: money.roundingCents,
        },
        computed: money.computed,
      },
      readers.readiness,
    );
    return { kind: "ready", legalEntityId: entityId, payerName, request };
  } catch (error: unknown) {
    if (error instanceof DomainError || error instanceof BusinessError) {
      return blocked(error.message, entityId);
    }
    throw error;
  }
}

/**
 * Les commandes se facturent-elles, et l'argent tombe-t-il juste ? Chaque bon
 * est cohérent ; son TTC recalculé seul égale son facturable ; et, à
 * plusieurs, le TTC de la facture ne s'écarte de l'encaissé que d'un arrondi
 * (`groupedRounding`).
 */
function moneyRefusalOf(candidates: readonly CardInvoiceCandidate[]):
  | { readonly kind: "refused"; readonly message: string }
  | {
      readonly kind: "ok";
      readonly computed: ComputedInvoice;
      readonly roundingCents: number;
    } {
  const singles: ComputedInvoice[] = [];
  for (const candidate of candidates) {
    if (!isBillable(candidate.frozen)) {
      return {
        kind: "refused",
        message:
          `Le bon ${candidate.orderNumber} est incohérent ou sans taux de TVA : il ne se facture ` +
          "pas — le signaler à l'équipe technique.",
      };
    }
    const billable = billableOf(candidate);
    const single = simulateInvoiceDossier([candidate.frozen]).invoice;
    if (single.vat.totalCents !== billable) {
      return {
        kind: "refused",
        message:
          `Le TTC recalculé du bon ${candidate.orderNumber} (${String(single.vat.totalCents)} c) ` +
          `diffère du facturable (${String(billable)} c) : la facture acquittée ne ` +
          "tomberait pas juste — le signaler à l'équipe technique.",
      };
    }
    singles.push(single);
  }
  const [only] = singles;
  if (only !== undefined && singles.length === 1) {
    return { kind: "ok", computed: only, roundingCents: 0 };
  }
  const computed = simulateInvoiceDossier(candidates.map((candidate) => candidate.frozen)).invoice;
  const rounding = groupedRounding(
    computed.vat,
    singles.map((single) => single.vat),
  );
  if (rounding.kind === "beyond") {
    return {
      kind: "refused",
      message: groupedGapMessage(candidates, computed, rounding.roundingCents, rounding.boundCents),
    };
  }
  return { kind: "ok", computed, roundingCents: rounding.roundingCents };
}

/** Le TTC de la facture s'écarte de l'encaissé de plus qu'un arrondi. */
function groupedGapMessage(
  candidates: readonly CardInvoiceCandidate[],
  computed: ComputedInvoice,
  gapCents: number,
  boundCents: number,
): string {
  const paid = computed.vat.totalCents + gapCents;
  return (
    `La facture regroupée de ${candidates.map((c) => c.orderNumber).join(", ")} ne tombe pas ` +
    `juste : son TTC (${String(computed.vat.totalCents)} c) s'écarte de ce que les cartes ont ` +
    `payé (${String(paid)} c) de ${String(Math.abs(gapCents))} c, au-delà de l'arrondi admis ` +
    `(${String(boundCents)} c, un par commande et par taux). Chaque commande reçoit sa facture ` +
    "seule : « Réessayer » sur chacune, dans les factures carte signalées."
  );
}

/** La pièce citée d'une facture carte : son seul bon. */
export function citedOrderOf(candidate: CardInvoiceCandidate): CitedOrder {
  return {
    orderId: candidate.orderId,
    reference: candidate.orderNumber,
    // La colonne posée avec la remise (date-de-reception, B2) : une remise à
    // la porte y prend le jour de la tournée.
    receivedOn: candidate.receivedOn,
    deliveryNoteNumbers: candidate.deliveryNoteNumbers,
    pretaxCents: orderPretaxCents(candidate.frozen),
    ...(candidate.externalOrderNumber === undefined
      ? {}
      : { externalOrderNumber: candidate.externalOrderNumber }),
    ...(candidate.freeDelivery === undefined ? {} : { freeDelivery: candidate.freeDelivery }),
  };
}

/**
 * Le facturable du solde. Le verdict ne rend `issuable` qu'avec un solde posé ;
 * un candidat sans solde ici est un défaut de code, pas un état métier : une
 * `TechnicalError`, que le `catch` de la préparation ne range PAS en `blocked`
 * et laisse remonter (relance bornée de la boîte d'envoi, ou 500 au `retry`).
 */
function billableOf(candidate: CardInvoiceCandidate): number {
  if (candidate.billableCents === null) {
    throw new UnsettledCardInvoicePreparationError(candidate.orderNumber);
  }
  return candidate.billableCents;
}
