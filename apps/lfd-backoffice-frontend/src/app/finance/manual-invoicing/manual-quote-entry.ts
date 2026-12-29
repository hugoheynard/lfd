import type {
  IssueManualInvoicePayload,
  ManualAmountPayload,
  ManualLinePayload,
  ManualQuoteDetailView,
  ManualQuotePayload,
} from '@lfd/backoffice-contracts';

import { centsField } from '../../comptabilite/cents-field';
import { percentField } from '../../comptabilite/invoice-payment-terms-wording';
import { millicentsField } from '../../commercial/tarification/grille/price-field';
import {
  NO_DISCOUNT,
  type DraftDiscount,
  type DraftEntry,
  type DraftFee,
  type DraftLine,
} from './manual-invoice-draft';
import type { KnownOneOffBuyer } from './manual-invoice-buyer/manual-invoice-buyer';
import { blankNewBuyer, type BuyerDraft } from './manual-invoice-issue';

/**
 * **Le devis libre dans la saisie de la facture libre**
 * (`plan-facture-libre.md`, § 2.12 decies) : la saisie d'émission devient
 * celle d'un devis (sans échéance, avec sa validité), et un brouillon gardé
 * se recharge dans les champs pour être modifié. Aucun montant n'est calculé
 * ici : les champs reprennent les entiers gardés, en chaînes.
 */

/** La saisie d'émission, devenue celle d'un devis : l'échéance se calcule à la facturation. */
export function quotePayloadOf(
  issue: IssueManualInvoicePayload,
  validUntil: string,
): ManualQuotePayload {
  const { payment, ...rest } = issue;
  return {
    ...rest,
    payment: { choice: payment.choice },
    ...(validUntil === '' ? {} : { validUntil }),
  };
}

/** Ce qu'un brouillon gardé remet dans les champs de la saisie. */
export interface QuoteFields {
  readonly legalEntityId: string;
  readonly activityId: string | null;
  readonly buyer: BuyerDraft;
  readonly entries: readonly DraftEntry[];
  readonly documentDiscount: DraftDiscount;
  readonly delivery: string;
  readonly fees: readonly DraftFee[];
  readonly paymentChoice: string;
  readonly deliveredOn: string;
  readonly deliveredUntil: string;
  readonly deliveryAddress: string;
  readonly validUntil: string;
}

/** 1250 millièmes → « 1,25 ». */
export function thousandthsField(thousandths: number): string {
  const whole = Math.trunc(thousandths / 1000);
  const fraction = String(thousandths % 1000)
    .padStart(3, '0')
    .replace(/0+$/u, '');
  return fraction === '' ? String(whole) : `${String(whole)},${fraction}`;
}

/** `cents` : un montant de groupe ou de facture ; sinon un rabais unitaire en millicentimes. */
function discountOf(amount: ManualAmountPayload | undefined, cents: boolean): DraftDiscount {
  if (amount === undefined) {
    return NO_DISCOUNT;
  }
  if (amount.kind === 'percent') {
    return { kind: 'percent', value: percentField(amount.basisPoints) };
  }
  return {
    kind: 'amount',
    value: cents ? centsField(amount.value) : millicentsField(amount.value),
  };
}

function lineOf(line: ManualLinePayload, key: string): DraftLine {
  return {
    key,
    articleId: line.articleId ?? null,
    catalogue:
      line.catalogue === undefined
        ? null
        : { reference: line.catalogue.reference, priceOrigin: line.catalogue.priceOrigin },
    priceNote: null,
    label: line.label,
    unitCode: line.unitCode ?? 'H87',
    quantity: thousandthsField(line.quantityThousandths),
    unitPrice: millicentsField(line.unitPriceMillicents),
    vatRate: line.vatRate,
    discount: discountOf(line.discount, false),
  };
}

function buyerOf(buyer: ManualQuoteDetailView['payload']['buyer']): BuyerDraft {
  return buyer.kind === 'company'
    ? {
        mode: 'company',
        companyId: buyer.companyId,
        oneOffBuyerId: null,
        newBuyer: blankNewBuyer('business'),
      }
    : {
        mode: 'one_off_existing',
        companyId: null,
        oneOffBuyerId: buyer.oneOffBuyerId,
        newBuyer: blankNewBuyer('business'),
      };
}

/** Le brouillon gardé, remis dans les champs. */
export function quoteFieldsOf(payload: ManualQuoteDetailView['payload']): QuoteFields {
  return {
    legalEntityId: payload.legalEntityId,
    activityId: payload.activityId ?? null,
    buyer: buyerOf(payload.buyer),
    entries: payload.entries.map((entry, rank): DraftEntry =>
      entry.kind === 'line'
        ? { kind: 'line', line: lineOf(entry.line, `q-${String(rank)}`) }
        : {
            kind: 'group',
            group: {
              key: `q-${String(rank)}`,
              heading: entry.heading,
              lines: entry.lines.map((line, index) =>
                lineOf(line, `q-${String(rank)}-${String(index)}`),
              ),
              discount: discountOf(entry.discount, true),
            },
          },
    ),
    documentDiscount: discountOf(payload.documentDiscount, true),
    delivery: payload.deliveryCents === undefined ? '' : centsField(payload.deliveryCents),
    fees: (payload.fees ?? []).map((fee, rank) => ({
      key: `q-fee-${String(rank)}`,
      label: fee.label,
      amount: centsField(fee.amountCents),
      vatRate: fee.vatRate ?? 'prorata',
    })),
    paymentChoice: payload.payment.choice,
    deliveredOn: payload.deliveredOn,
    deliveredUntil: payload.deliveredUntil ?? '',
    deliveryAddress: (payload.deliveryAddressLines ?? []).join('\n'),
    validUntil: payload.validUntil,
  };
}

/** Le ponctuel d'un brouillon, nommé par son détail ; `null` pour un client de l'annuaire. */
export function knownOneOffOf(quote: ManualQuoteDetailView): KnownOneOffBuyer | null {
  switch (quote.buyerKind) {
    case 'one_off_business':
      return { id: quote.buyerId, name: quote.buyerName, kind: 'business' };
    case 'one_off_person':
      return { id: quote.buyerId, name: quote.buyerName, kind: 'person' };
    default:
      return null;
  }
}
