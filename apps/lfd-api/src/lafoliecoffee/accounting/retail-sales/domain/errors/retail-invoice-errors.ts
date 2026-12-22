import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";
import { money } from "../../../../orders/domain/services/order-sheet-pdf-format.js";

/** Les refus d'« Établir la facture » : lus par l'équipe, sur la fiche commande. */

/** Une commande de professionnel a déjà sa facture, par son propre chemin. */
export class RetailInvoiceForProOrderError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.retail_invoice.pro_order",
      `La commande ${orderNumber} n'est pas celle d'un particulier : sa facture part seule, à la livraison si elle est payée par carte, sinon avec celle de sa période. La lire dans « Facture et avoirs », sur cette fiche.`,
    );
  }
}

/** Pas de vente enregistrée : rien à facturer. */
export class RetailInvoiceWithoutSaleError extends BusinessError {
  constructor(orderNumber: string, why: string) {
    super(
      "accounting.retail_invoice.no_sale",
      `Pas de facture possible pour la commande ${orderNumber} : sa vente n'est pas enregistrée. ${why}`,
    );
  }
}

/** Une vente n'a qu'une facture. */
export class RetailInvoiceAlreadyIssuedError extends BusinessError {
  constructor(
    orderNumber: string,
    readonly invoiceNumber: string,
  ) {
    super(
      "accounting.retail_invoice.already_issued",
      `La commande ${orderNumber} a déjà sa facture, ${invoiceNumber} : la télécharger depuis cette fiche. Une facture émise ne se refait pas ; si le nom ou l'adresse est faux, voir avec la comptabilité.`,
    );
  }
}

/** Tout a été rendu : il ne reste rien à facturer. */
export class RetailInvoiceFullyRefundedError extends BusinessError {
  constructor(orderNumber: string) {
    super(
      "accounting.retail_invoice.fully_refunded",
      `La vente de la commande ${orderNumber} est entièrement remboursée : il ne reste rien à facturer. Le reçu, qui montre le paiement et son remboursement, se télécharge depuis cette fiche.`,
    );
  }
}

/** Le détail des articles ne fait pas la vente : aucune facture plutôt qu'une facture fausse. */
export class RetailInvoiceMismatchError extends BusinessError {
  constructor(orderNumber: string, detailHtCents: number, saleHtCents: number) {
    super(
      "accounting.retail_invoice.mismatch",
      `La facture de la commande ${orderNumber} ne peut pas être établie : ses articles, remises et port font ${money(detailHtCents)} HT, la vente enregistrée ${money(saleHtCents)} HT, ou ne se répartissent pas entre ses taux de TVA. Signaler la commande à l'équipe technique.`,
    );
  }
}

/** La facture électronique ne tient pas ses propres contrôles. */
export class RetailInvoiceUnrenderableError extends BusinessError {
  constructor(orderNumber: string, violations: readonly string[]) {
    super(
      "accounting.retail_invoice.unrenderable",
      `La facture de la commande ${orderNumber} ne passe pas les contrôles de la facture électronique (${violations.join(" ; ")}). Rien n'a été émis, aucun numéro n'est pris. Signaler la commande à l'équipe technique.`,
    );
  }
}

/** « Envoyer » sans facture établie. */
export class RetailInvoiceNotFoundError extends ResourceNotFoundError {
  constructor(readonly orderId: string) {
    super(
      "accounting.retail_invoice.not_found",
      "Cette commande n'a pas de facture de particulier : l'établir depuis la fiche commande, puis l'envoyer.",
    );
  }
}

/** L'acheteur a été saisi sans adresse e-mail. */
export class RetailInvoiceNoRecipientError extends BusinessError {
  constructor(number: string) {
    super(
      "accounting.retail_invoice.no_recipient",
      `La facture ${number} n'a pas d'adresse où partir : elle a été établie sans e-mail. Télécharger le PDF et le remettre au client.`,
    );
  }
}

/** Elle est déjà partie. */
export class RetailInvoiceAlreadySentError extends BusinessError {
  constructor(number: string) {
    super(
      "accounting.retail_invoice.already_sent",
      `La facture ${number} est déjà partie. Pour la renvoyer, ouvrir la facture et cliquer sur « Renvoyer ».`,
    );
  }
}
