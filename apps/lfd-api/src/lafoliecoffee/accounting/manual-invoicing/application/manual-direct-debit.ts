import { Injectable } from "@nestjs/common";

import { InHousePayersReader } from "../../../account/domain/ports/in-house-payers.reader.js";
import { SEPA_DIRECT_DEBIT, type InvoiceBuyer } from "../../../../invoicing/channels/body/index.js";
import type { CreditorSnapshot } from "../../domain/creditor-snapshot.js";
import { BillingModeDatesReader } from "../../domain/ports/billing-mode-dates.reader.js";
import { CollectionCandidatesReader } from "../../domain/ports/collection-candidates.reader.js";
import { CollectionMandatesReader } from "../../domain/ports/collection-mandates.reader.js";
import { CreditorReader } from "../../domain/ports/creditor.reader.js";
import { PayerBillingModesReader } from "../../domain/ports/payer-billing-modes.reader.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import { billingFollowAt } from "../../domain/services/billed-payer.js";
import { collectionDayOf } from "../../domain/services/collection-calendar.js";
import { closureAfter } from "../../domain/services/invoicing-closures.js";
import { readInvoicingCalendar } from "../../application/invoicing-calendar-support.js";
import {
  OnAccountDirectDebitPayerError,
  type DirectDebitRefusal,
} from "../domain/errors/manual-invoice-issuance-errors.js";
import type { ManualInvoiceSettings } from "../domain/value-objects/manual-invoice-settings.js";

/** Ce que la facture fige : son moyen, et le jour de son prélèvement. */
export interface ManualDirectDebitTerms {
  readonly paymentMeans: {
    readonly code: typeof SEPA_DIRECT_DEBIT;
    readonly mandateReference: string;
  };
  /** `AAAA-MM-JJ` : celui du lot de la prochaine clôture DU CLIENT. */
  readonly collectionDay: string;
}

/**
 * **« Au compte » pour un client prélevé**
 * (`plan-facture-libre-au-prelevement.md`, § 2.2) : la facture part à part,
 * maintenant, et attend le prochain prélèvement du client.
 *
 * Un seul jugement pour l'émission et pour l'écran, qui annonce la date ou le
 * refus avant que la facture ne parte. Le lot rejugera le mandat de son jour :
 * la référence imprimée n'est qu'une mention.
 */
@Injectable()
export class ManualDirectDebit {
  constructor(
    private readonly mandates: CollectionMandatesReader,
    private readonly creditors: CreditorReader,
    private readonly inHouse: InHousePayersReader,
    private readonly follows: CollectionCandidatesReader,
    private readonly modeDates: BillingModeDatesReader,
    private readonly payerModes: PayerBillingModesReader,
  ) {}

  /**
   * @throws {OnAccountDirectDebitPayerError} prélèvement fermé, sans mandat,
   *         réglé par une autre société, ou un de nos restaurants.
   * @throws {LegalEntityNotFoundError}
   */
  async termsOf(
    buyer: Pick<InvoiceBuyer, "companyId" | "name">,
    settings: ManualInvoiceSettings,
    at: Date,
  ): Promise<ManualDirectDebitTerms> {
    const refuse = (refusal: DirectDebitRefusal): never => {
      throw new OnAccountDirectDebitPayerError(buyer.name, refusal);
    };
    if (!settings.directDebitOpen) {
      return refuse("closed");
    }
    const { companyId } = buyer;
    if ((await this.inHouse.inHouseAmong([companyId])).has(companyId)) {
      return refuse("in_house");
    }
    const follows = await this.follows.billingFollowsOf([companyId]);
    if (billingFollowAt(companyId, at, follows) !== null) {
      return refuse("follows_principal");
    }
    const mandate = (await this.mandates.activeFor([companyId])).find(
      (candidate) =>
        candidate.creditorId === settings.legalEntityId &&
        candidate.debtorCompanyId === companyId &&
        candidate.paymentType === "recurrent",
    );
    if (mandate === undefined) {
      return refuse("no_mandate");
    }
    const creditor = await this.creditors.snapshot(settings.legalEntityId);
    if (creditor === null) {
      throw new LegalEntityNotFoundError(settings.legalEntityId);
    }
    return {
      paymentMeans: { code: SEPA_DIRECT_DEBIT, mandateReference: mandate.reference },
      collectionDay: await this.nextCollectionDay(companyId, creditor, at),
    };
  }

  /** La clôture du CLIENT, pas de la société : un autre client à la semaine ne l'avance pas. */
  private async nextCollectionDay(
    companyId: string,
    creditor: CreditorSnapshot,
    at: Date,
  ): Promise<string> {
    const calendar = await readInvoicingCalendar(
      { modeDates: this.modeDates, payerModes: this.payerModes },
      creditor.legalEntityId,
    );
    return collectionDayOf(
      closureAfter(at, calendar.timelineOf(companyId)),
      creditor.preNotificationDays,
      creditor.collectionDaysAfterClosure,
    );
  }
}
