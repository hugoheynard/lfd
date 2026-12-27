import type { StaffSettlement } from '@lfd/contracts';
import type { SeparateOrderView } from '@lfd/backoffice-contracts';

/** Le choix à la saisie : la commande aura sa propre facture à la clôture du client. */
export const SEPARATE_INVOICE_LABEL = 'Facturer cette commande à part';

/** Ce qui décide si une saisie peut se facturer à part. */
export interface SeparateInvoiceContext {
  readonly settlement: StaffSettlement;
  /** Un de nos restaurants : jamais facturé. */
  readonly payerIsInHouse: boolean;
  /** Le payeur s'engage sur un devis de période : le serveur refuse la facture à part. */
  readonly onPeriodQuote: boolean;
}

/** Seule une commande au compte, facturée à la clôture, peut l'être à part. */
export function separateInvoiceOffered(context: SeparateInvoiceContext): boolean {
  return context.settlement === 'account' && !context.payerIsInHouse && !context.onPeriodQuote;
}

/** Le choix dans la charge de la passation — omis sauf coché et encore proposé. */
export function separateInvoicePayloadOf(
  context: SeparateInvoiceContext,
  checked: boolean,
): { readonly separateInvoice?: true } {
  return checked && separateInvoiceOffered(context) ? { separateInvoice: true } : {};
}

/** « À part : CMD-12 », sur la ligne d'une facture ; `null` : la facture habituelle. */
export function separateOrderMention(separateOrder: SeparateOrderView | undefined): string | null {
  return separateOrder === undefined ? null : `À part : ${separateOrder.orderNumber}`;
}
