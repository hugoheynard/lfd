import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des factures fournisseur (`documentation/folie-shop/plan-stock.md`,
 * § 4.7). Chaque message nomme le cas et le geste de sortie.
 */

export class SupplierInvoiceNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.supplier_invoice.not_found",
      `La facture fournisseur « ${id} » n'existe pas : rechargez la liste des factures.`,
    );
  }
}

export class InvoiceLineNotFoundError extends ResourceNotFoundError {
  constructor(number: string) {
    super(
      "folie_shop.supplier_invoice.line_not_found",
      `Cet article n'est pas sur la facture ${number} : rechargez-la.`,
    );
  }
}

export class InvoicedItemNotFoundError extends ResourceNotFoundError {
  constructor(orderItemId: string) {
    super(
      "folie_shop.supplier_invoice.order_item_not_found",
      `L'article de commande « ${orderItemId} » n'existe pas : rechargez la commande fournisseur.`,
    );
  }
}

export class InvalidInvoiceNumberError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.supplier_invoice.number_invalid",
      `Une facture a un numéro : recopiez celui du fournisseur, ${max} caractères au plus.`,
    );
  }
}

export class InvalidInvoiceDayError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.supplier_invoice.day_invalid",
      `« ${value} » n'est pas la date d'une facture reçue : écrivez le jour qu'elle porte, AAAA-MM-JJ, sans jour à venir.`,
    );
  }
}

export class InvalidInvoicedPiecesError extends DomainError {
  constructor(value: number, max: number) {
    super(
      "folie_shop.supplier_invoice.pieces_invalid",
      `La quantité facturée « ${value} » ne va pas : écrivez un nombre entier de pièces de 1 à ${max}, ou retirez la ligne.`,
    );
  }
}

export class InvalidGapReasonError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.supplier_invoice.gap_reason_invalid",
      `Un écart s'accepte avec un motif : écrivez pourquoi, en ${max} caractères au plus.`,
    );
  }
}

export class InvoiceNumberTakenError extends BusinessError {
  constructor(number: string) {
    super(
      "folie_shop.supplier_invoice.number_taken",
      `La facture « ${number} » de ce fournisseur est déjà saisie : ouvrez-la. Pour la refaire, annulez-la si c'est un brouillon, contre-passez-la si elle est validée.`,
    );
  }
}

export class SupplierInvoiceClosedError extends BusinessError {
  constructor(number: string, status: string) {
    super(
      "folie_shop.supplier_invoice.closed",
      `La facture ${number} est ${status} : elle ne change plus.`,
    );
  }
}

export class InvoiceOfAnotherSupplierError extends BusinessError {
  constructor(orderReference: string) {
    super(
      "folie_shop.supplier_invoice.another_supplier",
      `La commande ${orderReference} est d'un autre fournisseur que cette facture : choisissez une commande du même fournisseur.`,
    );
  }
}

export class InvoiceCurrencyMismatchError extends BusinessError {
  constructor(orderReference: string, orderCurrency: string, invoiceCurrency: string) {
    super(
      "folie_shop.supplier_invoice.currency_mismatch",
      `La commande ${orderReference} est en ${orderCurrency} et la facture en ${invoiceCurrency} : saisissez une facture par devise. Si la devise de la facture est fausse, annulez ce brouillon et recommencez-le.`,
    );
  }
}

export class InvoicedOrderNotPlacedError extends BusinessError {
  constructor(orderReference: string) {
    super(
      "folie_shop.supplier_invoice.order_not_placed",
      `La commande ${orderReference} n'a pas été passée : passez-la avant d'y rattacher une facture.`,
    );
  }
}

export class SupplierInvoiceTooLongError extends BusinessError {
  constructor(number: string, max: number) {
    super(
      "folie_shop.supplier_invoice.too_long",
      `La facture ${number} a déjà ${max} lignes : saisissez le reste sur une autre facture.`,
    );
  }
}

export class SupplierInvoiceEmptyError extends BusinessError {
  constructor(number: string) {
    super(
      "folie_shop.supplier_invoice.empty",
      `La facture ${number} n'a aucune ligne : rattachez-la aux commandes qu'elle facture avant de la valider.`,
    );
  }
}

export class InvoiceGapChangedError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.supplier_invoice.gap_changed",
      `L'écart sur « ${sku} » n'est plus celui que vous avez lu : rechargez la facture, puis acceptez-le s'il tient encore.`,
    );
  }
}

export class InvoiceGapsPendingError extends BusinessError {
  constructor(number: string, gaps: readonly string[]) {
    super(
      "folie_shop.supplier_invoice.gaps_pending",
      `La facture ${number} a des écarts à accepter : ${gaps.join(" ; ")}. Acceptez chacun avec son motif, ou corrigez la ligne.`,
    );
  }
}

/** L'écart de prix ne saurait pas où entrer : ses pièces ne sont pas encore au stock. */
export class PriceGapAwaitsReceiptError extends BusinessError {
  constructor(items: readonly { readonly sku: string; readonly orderReference: string }[]) {
    const named = items.map(({ sku, orderReference }) => `« ${sku} » (${orderReference})`);
    super(
      "folie_shop.supplier_invoice.price_gap_awaits_receipt",
      `Le prix facturé n'est pas celui de la commande, et des pièces facturées sont encore attendues : ${named.join(", ")}. Réceptionnez-les d'abord, ou soldez la commande si elles ne viendront pas, puis validez la facture.`,
    );
  }
}

export class SupplierInvoiceNotValidatedError extends BusinessError {
  constructor(number: string, status: string) {
    super(
      "folie_shop.supplier_invoice.not_validated",
      `La facture ${number} est ${status} : seule une facture validée se contre-passe. Un brouillon s'annule.`,
    );
  }
}

/** @param later leurs numéros, la plus récente d'abord. */
export class LaterInvoicesFirstError extends BusinessError {
  constructor(number: string, later: readonly string[]) {
    super(
      "folie_shop.supplier_invoice.later_invoices_first",
      `La facture ${number} n'est pas la dernière sur ces articles : une facture suivante a compté ses pièces après elle. Contre-passez d'abord, dans cet ordre : ${later.join(", ")}.`,
    );
  }
}
