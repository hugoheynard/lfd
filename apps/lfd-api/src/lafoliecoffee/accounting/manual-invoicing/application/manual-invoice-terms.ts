import { Injectable } from "@nestjs/common";

import { publicInvoiceDueOn } from "../../../../invoicing/channels/documents/index.js";
import {
  SEPA_CREDIT_TRANSFER,
  type InvoiceBuyer,
  type InvoicePaymentMeans,
} from "../../../../invoicing/channels/body/index.js";
import { CreditorReader } from "../../domain/ports/creditor.reader.js";
import { PayerCollectionMeansReader } from "../../domain/ports/payer-collection-means.reader.js";
import { collectionMeansAt } from "../../domain/services/collection-means-timeline.js";
import { transferDueDay } from "../../domain/services/invoice-due-day.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import {
  ManualInvoiceDueBeforeIssueError,
  OnAccountDirectDebitPayerError,
  OnAccountWithoutCompanyError,
} from "../domain/errors/manual-invoice-issuance-errors.js";
import { assertCalendarDay } from "../domain/value-objects/calendar-day.js";
import type { ManualInvoiceSettings } from "../domain/value-objects/manual-invoice-settings.js";
import type { ManualPaymentPayload } from "./issue-manual-invoice.payload.js";
import type { ResolvedManualBuyer } from "./manual-invoice-buyers.js";

/** L'échéance, le moyen et « rien à payer » que la facture fige. */
export interface ManualSettlementTerms {
  readonly dueOn: string | null;
  readonly paymentMeans: InvoicePaymentMeans | null;
  readonly nothingDue: boolean;
}

/** Ce que les conditions lisent de la facture en cours. */
export interface TermsContext {
  readonly legalEntityId: string;
  readonly issuedOn: string;
  readonly at: Date;
  readonly settings: ManualInvoiceSettings;
}

const TRANSFER: InvoicePaymentMeans = { code: SEPA_CREDIT_TRANSFER };

/**
 * **Le moyen choisi d'une facture libre** (`plan-facture-libre.md`, § 2.5) :
 * le virement, à l'échéance saisie ou au délai réglé sur l'entité ; au
 * compte, pour un client de l'annuaire qui règle au virement, à son
 * échéance — un payeur au prélèvement est refusé, une facture sans bon
 * n'entre pas dans un lot ; offerte, rien à payer.
 */
@Injectable()
export class ManualInvoiceTerms {
  constructor(
    private readonly means: PayerCollectionMeansReader,
    private readonly creditors: CreditorReader,
  ) {}

  /**
   * @throws {ManualInvoiceDueBeforeIssueError} une échéance avant la facture.
   * @throws {OnAccountWithoutCompanyError} « au compte » pour un acheteur ponctuel.
   * @throws {OnAccountDirectDebitPayerError} « au compte » pour un payeur au prélèvement.
   */
  async of(
    payment: ManualPaymentPayload,
    buyer: ResolvedManualBuyer,
    context: TermsContext,
  ): Promise<ManualSettlementTerms> {
    if (payment.choice === "offered") {
      return { dueOn: null, paymentMeans: null, nothingDue: true };
    }
    if (payment.choice === "transfer") {
      const dueOn =
        payment.dueOn === undefined
          ? transferDueDay(context.issuedOn, context.settings.paymentDueDays)
          : assertCalendarDay("échéance", payment.dueOn);
      if (dueOn < context.issuedOn) {
        throw new ManualInvoiceDueBeforeIssueError(dueOn, context.issuedOn);
      }
      return { dueOn, paymentMeans: TRANSFER, nothingDue: false };
    }
    if (buyer.kind !== "company") {
      throw new OnAccountWithoutCompanyError();
    }
    return {
      dueOn: await this.onAccountDueOn(buyer.buyer, context),
      paymentMeans: TRANSFER,
      nothingDue: false,
    };
  }

  /** L'échéance d'un payeur au virement : celle de sa forme publique, sinon le délai de l'entité. */
  private async onAccountDueOn(buyer: InvoiceBuyer, context: TermsContext): Promise<string> {
    const entries = await this.means.entriesOf(context.legalEntityId, buyer.companyId);
    if (collectionMeansAt(entries, context.at).means !== "bank_transfer") {
      throw new OnAccountDirectDebitPayerError(buyer.name);
    }
    const publicDueOn = publicInvoiceDueOn(context.issuedOn, buyer.legalForm);
    if (publicDueOn !== null) {
      return publicDueOn;
    }
    const creditor = await this.creditors.snapshot(context.legalEntityId);
    if (creditor === null) {
      throw new LegalEntityNotFoundError(context.legalEntityId);
    }
    return transferDueDay(context.issuedOn, creditor.transferDueDaysAfterIssue);
  }
}
