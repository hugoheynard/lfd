import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";
import { BILLING_MODE_LABELS, type BillingMode } from "../value-objects/billing-mode.js";
import {
  CARD_GROUPING_LABELS,
  CARD_GROUPING_REASON_MAX,
  type CardGrouping,
} from "../value-objects/card-grouping.js";
import { parisLongDay } from "./collection-errors.js";

/** Un changement de réglage se motive : le journal le garde pour qui relira. */
export class CardInvoicingReasonRequiredError extends DomainError {
  constructor() {
    super(
      "accounting.card_invoicing.reason_required",
      `Le motif du changement de facture des paiements par carte est obligatoire : dites en une ` +
        `phrase pourquoi le client change (sa demande, un accord).`,
    );
  }
}

/** Un motif trop long : une phrase, pas une note. */
export class CardInvoicingReasonTooLongError extends DomainError {
  constructor(readonly length: number) {
    super(
      "accounting.card_invoicing.reason_too_long",
      `Le motif fait ${String(length)} caractères : ${String(CARD_GROUPING_REASON_MAX)} au plus. ` +
        `Raccourcissez-le.`,
    );
  }
}

/** **Un seul changement de réglage à la fois** : le programmé n'a pas pris effet. */
export class CardInvoicingChangePendingError extends BusinessError {
  constructor(
    readonly payerName: string,
    readonly grouping: CardGrouping,
    readonly effectiveAt: Date,
  ) {
    super(
      "accounting.card_invoicing.change_pending",
      `« ${payerName} » passe déjà à ${CARD_GROUPING_LABELS[grouping]} le ` +
        `${parisLongDay(effectiveAt)} à 00h00 (heure de Paris). Un seul changement à la fois : ` +
        `attendez cette date, ou annulez d'abord le changement programmé.`,
    );
  }
}

/** Aucun changement de réglage programmé à annuler. */
export class NoScheduledCardInvoicingError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.card_invoicing.nothing_scheduled",
      `Aucun changement de facture des paiements par carte n'est programmé pour « ${payerName} » : ` +
        `il n'y a rien à annuler. Un changement qui a déjà pris effet ne s'annule pas ; programmez-en ` +
        `un nouveau.`,
    );
  }
}

/**
 * **Un mode programmé retient le réglage** : le réglage tombe sur une clôture
 * de la suite ACTUELLE du payeur, que le mode programmé déplacerait — la
 * limite tomberait au milieu d'une période, et une période aurait deux régimes.
 */
export class ModeChangeBlocksCardInvoicingChangeError extends BusinessError {
  constructor(
    readonly payerName: string,
    readonly mode: BillingMode,
    readonly effectiveAt: Date,
  ) {
    super(
      "accounting.card_invoicing.mode_pending",
      `« ${payerName} » passe déjà au mode ${BILLING_MODE_LABELS[mode]} le ` +
        `${parisLongDay(effectiveAt)} à 00h00 (heure de Paris) : sa facture des paiements par carte ` +
        `ne change pas avant. Attendez cette date, ou annulez d'abord le changement de mode programmé.`,
    );
  }
}

/**
 * **Le réglage ne se pose que sur un payeur** : ce site est facturé chez un
 * autre, dont le réglage vaut pour lui.
 */
export class NotACardInvoicingPayerError extends BusinessError {
  constructor(
    readonly siteName: string,
    readonly payerName: string,
  ) {
    super(
      "accounting.card_invoicing.not_a_payer",
      `« ${siteName} » est facturé chez « ${payerName} » : la facture de ses paiements par carte ` +
        `suit le réglage de « ${payerName} ». Changez-le sur « ${payerName} », ou détachez d'abord ` +
        `le site pour qu'il soit facturé seul.`,
    );
  }
}

/**
 * **Pas de regroupement pour un client public** (§ 8.5) : il reçoit ses
 * factures par Chorus Pro, une par commande.
 */
export class PublicPayerCardGroupingRefusedError extends BusinessError {
  constructor(readonly payerName: string) {
    super(
      "accounting.card_invoicing.public_payer",
      `Un client public reçoit ses factures par Chorus Pro, à chaque commande ; le regroupement ` +
        `n'y est pas ouvert (« ${payerName} »).`,
    );
  }
}

/**
 * Le pendant de {@link ModeChangeBlocksCardInvoicingChangeError} : **un
 * réglage carte programmé retient le mode**. Il tombe sur une clôture de la
 * suite ACTUELLE du payeur ; un mode posé avant déplacerait cette suite, et
 * une période aurait deux régimes de facture carte.
 */
export class CardInvoicingChangeBlocksModeChangeError extends BusinessError {
  constructor(
    readonly payerName: string,
    readonly grouping: CardGrouping,
    readonly effectiveAt: Date,
  ) {
    super(
      "accounting.payer_change.card_invoicing_pending",
      `« ${payerName} » passe déjà à ${CARD_GROUPING_LABELS[grouping]} le ` +
        `${parisLongDay(effectiveAt)} à 00h00 (heure de Paris) : son mode de facturation ne ` +
        `change pas avant. Attendez cette date, ou annulez d'abord le changement de facture des ` +
        `paiements par carte programmé.`,
    );
  }
}
