import { addDays } from "@lfd/contracts";
import type { ManualInvoiceBuyerPayload, ManualQuotePayload } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { COMPANY_BUYER_KIND } from "../../../../invoicing/channels/body/index.js";
import {
  OUTSIDE_LEDGER_ACTIVITY_ID,
  UNCLASSIFIED_ACTIVITY_ID,
} from "../domain/entities/accounting-activity.js";
import type { ManualQuoteBuyer, ManualQuoteContent } from "../domain/entities/manual-quote.js";
import {
  OnAccountWithoutCompanyError,
  OutsideLedgerOnAccountError,
} from "../domain/errors/manual-invoice-issuance-errors.js";
import { ManualInvoiceSettingsReader } from "../domain/ports/manual-invoice-settings.repository.js";
import { assertCalendarDay } from "../domain/value-objects/calendar-day.js";
import { ManualInvoiceBuyers, type ResolvedManualBuyer } from "./manual-invoice-buyers.js";
import { ManualInvoicePreparation } from "./manual-invoice-preparation.js";

/** Ce que la saisie d'un devis sait du geste. */
export interface QuoteDraftingContext {
  readonly staffId: string;
  readonly at: Date;
  /** Le jour (Paris) de `at`. */
  readonly today: string;
}

/** Le contenu d'un devis, et le nom de sa société (pour le journal). */
export interface DraftedQuote {
  readonly content: ManualQuoteContent;
  readonly entityName: string;
}

/**
 * **Traduit la saisie d'un devis en son contenu** (`plan-facture-libre.md`,
 * § 2.6, § 2.9) : les dates jugées, les montants calculés par l'arithmétique
 * qui facturera (ou l'offerte), l'acheteur résolu — un ponctuel neuf est
 * créé ici avec son compte, comme pour une facture —, la validité par
 * défaut de la société.
 *
 * À appeler sous l'unité de travail du geste : un refus défait l'acheteur
 * créé avec le devis.
 */
@Injectable()
export class ManualQuoteDrafting {
  constructor(
    private readonly preparation: ManualInvoicePreparation,
    private readonly buyers: ManualInvoiceBuyers,
    private readonly settings: ManualInvoiceSettingsReader,
  ) {}

  /**
   * @throws {InvalidManualInvoicingReferenceError} une date impossible.
   * @throws {OnAccountWithoutCompanyError} « au compte » pour un acheteur ponctuel.
   * @throws {OutsideLedgerOnAccountError} « au compte » hors circuits.
   * @throws les refus du calcul et de l'acheteur, nommés.
   */
  async contentOf(
    payload: ManualQuotePayload,
    context: QuoteDraftingContext,
  ): Promise<DraftedQuote> {
    assertCalendarDay("date de livraison", payload.deliveredOn);
    if (payload.deliveredUntil !== undefined) {
      assertCalendarDay("fin de livraison", payload.deliveredUntil);
    }
    if (payload.validUntil !== undefined) {
      assertCalendarDay("validité du devis", payload.validUntil);
    }
    if (
      payload.activityId === OUTSIDE_LEDGER_ACTIVITY_ID &&
      payload.payment.choice === "on_account"
    ) {
      throw new OutsideLedgerOnAccountError();
    }
    const prepared = await this.preparation.prepare(payload, payload.payment.choice === "offered");
    const settings = await this.settings.of(payload.legalEntityId);
    const resolved = await this.buyers.resolve(payload.buyer, payload.legalEntityId, {
      settings,
      entityName: prepared.entityName,
      staffId: context.staffId,
      at: context.at,
    });
    if (payload.payment.choice === "on_account" && resolved.kind !== COMPANY_BUYER_KIND) {
      throw new OnAccountWithoutCompanyError();
    }
    return {
      entityName: prepared.entityName,
      content: {
        legalEntityId: payload.legalEntityId,
        activityId: payload.activityId ?? UNCLASSIFIED_ACTIVITY_ID,
        buyer: keptBuyerOf(payload.buyer, resolved),
        buyerName: resolved.buyer.name,
        buyerKind: resolved.kind,
        payment: payload.payment.choice,
        deliveredOn: payload.deliveredOn,
        deliveredUntil: payload.deliveredUntil ?? payload.deliveredOn,
        deliveryAddressLines: payload.deliveryAddressLines ?? [],
        validUntil: payload.validUntil ?? addDays(context.today, settings.quoteValidityDays),
        entry: {
          entries: payload.entries,
          ...(payload.documentDiscount === undefined
            ? {}
            : { documentDiscount: payload.documentDiscount }),
          ...(payload.deliveryCents === undefined ? {} : { deliveryCents: payload.deliveryCents }),
          ...(payload.fees === undefined ? {} : { fees: payload.fees }),
        },
        amounts: prepared.body,
      },
    };
  }
}

/**
 * L'acheteur que le devis garde : un client, ou le ponctuel — celui qu'on
 * reprend, ou celui qu'on vient de créer, sous son identifiant de payeur.
 */
function keptBuyerOf(
  payload: ManualInvoiceBuyerPayload,
  resolved: ResolvedManualBuyer,
): ManualQuoteBuyer {
  return payload.kind === "company"
    ? { kind: "company", companyId: payload.companyId }
    : { kind: "one_off_existing", oneOffBuyerId: resolved.buyer.companyId };
}
