import { INVOICE_SEPARATION_ERRORS } from "@lfd/backoffice-contracts";

import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import type { AccountEngagement } from "../ports/account-order-engagement.js";

/** Pourquoi une commande n'a pas de facture de période. */
export type NoPeriodInvoiceReason = "cancelled" | "not_on_account" | "in_house";

const NO_PERIOD_INVOICE: Readonly<Record<NoPeriodInvoiceReason, string>> = {
  cancelled: "elle est annulée",
  not_on_account: "elle n'est pas au compte d'une société (carte, boutique ou offerte)",
  in_house: "son payeur est un de nos restaurants, que nous ne facturons pas",
};

/** **La commande n'a pas de facture de période** (409) : il n'y a rien à séparer. */
export class InvoiceSeparationNotConcernedError extends BusinessError {
  constructor(orderNumber: string, reason: NoPeriodInvoiceReason) {
    super(
      INVOICE_SEPARATION_ERRORS.notConcerned,
      `La commande ${orderNumber} ne peut pas être facturée à part : ${NO_PERIOD_INVOICE[reason]}. ` +
        "Seule une commande au compte d'un client l'est ; laissez-la telle quelle.",
    );
  }
}

/** Le même refus **à la saisie** (409), avant que la commande ait un numéro. */
export class SeparateInvoiceAtEntryRefusedError extends BusinessError {
  constructor(reason: Exclude<NoPeriodInvoiceReason, "cancelled">) {
    super(
      INVOICE_SEPARATION_ERRORS.notConcerned,
      reason === "in_house"
        ? "Cette commande ne peut pas être facturée à part : son payeur est un de nos restaurants, " +
            "que nous ne facturons pas. Décochez « Facturer à part », puis validez de nouveau."
        : "Cette commande ne peut pas être facturée à part : elle n'est pas passée au compte. " +
            "Passez-la au compte, ou décochez « Facturer à part », puis validez de nouveau.",
    );
  }
}

/**
 * **La comptabilité a déjà pris la commande** (409) : sa facture ne change
 * plus. `asked` nomme la commande de l'écran quand c'est un de ses compléments
 * qui est pris — les deux partagent leur facture.
 */
export class InvoiceSeparationAlreadyEngagedError extends BusinessError {
  constructor(orderNumber: string, engagement: AccountEngagement | null, asked: string) {
    const shared = orderNumber === asked ? "" : ` Elle partage la facture de la commande ${asked}.`;
    super(
      INVOICE_SEPARATION_ERRORS.alreadyEngaged,
      `La commande ${orderNumber} ${engagedWords(engagement)} : le choix de la facture ne change ` +
        `plus. ${exitOf(engagement)}${shared}`,
    );
  }
}

/** Ce que la comptabilité en a fait. */
function engagedWords(engagement: AccountEngagement | null): string {
  switch (engagement?.kind) {
    case "invoiced":
      return `est déjà facturée (${engagement.invoiceNumber})`;
    case "collecting":
      return "est dans un prélèvement en cours";
    case "collected":
      return "est déjà prélevée";
    case "settled_otherwise":
      return "est déjà réglée autrement que par prélèvement";
    case "written_off":
      return "est passée en perte";
    case "returned_before":
      return "a été rejetée par la banque et doit être représentée";
    default:
      return "est déjà engagée en comptabilité";
  }
}

function exitOf(engagement: AccountEngagement | null): string {
  return engagement?.kind === "invoiced"
    ? "Pour corriger cette facture, voyez l'avoir avec la comptabilité."
    : "Voyez avec la comptabilité.";
}

/** **La commande est dans un devis de période en attente** (409) : sa facture sera celle du devis. */
export class InvoiceSeparationInPeriodQuoteError extends BusinessError {
  constructor(orderNumber: string, quoteNumber: string) {
    super(
      INVOICE_SEPARATION_ERRORS.inPeriodQuote,
      `La commande ${orderNumber} est dans le devis de période ${quoteNumber}, en attente de son ` +
        "numéro d'engagement : sa facture sera celle du devis. Enregistrez le numéro reçu sur le " +
        "devis (Comptabilité, « Engagement reçu »).",
    );
  }
}

/** **Le payeur donne son engagement sur un devis de période** (409) : une seule facture par période. */
export class InvoiceSeparationPayerOnQuoteError extends BusinessError {
  constructor() {
    super(
      INVOICE_SEPARATION_ERRORS.payerOnQuote,
      "Ce client donne son numéro d'engagement sur un devis de période, qui réunit toutes ses " +
        "commandes : aucune ne se facture à part. Pour le permettre, réglez d'abord sa fiche " +
        "Chorus Pro sur un numéro donné à la commande.",
    );
  }
}

/** **Un complément suit la facture de son origine** (409) : le choix se fait sur elle. */
export class InvoiceSeparationFollowsOriginError extends BusinessError {
  constructor(orderNumber: string, originNumber: string) {
    super(
      INVOICE_SEPARATION_ERRORS.followsOrigin,
      `La commande ${orderNumber} complète la commande ${originNumber} et part sur la même ` +
        `facture : faites ce choix sur la commande ${originNumber}.`,
    );
  }
}
