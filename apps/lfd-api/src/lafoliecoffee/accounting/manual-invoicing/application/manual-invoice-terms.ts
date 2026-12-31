import { Injectable } from "@nestjs/common";

import { publicInvoiceDueOn } from "../../../../invoicing/channels/documents/index.js";
import {
  BANK_CARD,
  SEPA_CREDIT_TRANSFER,
  type InvoiceBuyer,
  type InvoicePaymentMeans,
} from "../../../../invoicing/channels/body/index.js";
import { CreditorReader } from "../../domain/ports/creditor.reader.js";
import { PayerCollectionMeansReader } from "../../domain/ports/payer-collection-means.reader.js";
import { collectionMeansAt } from "../../domain/services/collection-means-timeline.js";
import { transferDueDay } from "../../domain/services/invoice-due-day.js";
import type { CollectionMeans } from "../../domain/value-objects/collection-means.js";
import { LegalEntityNotFoundError } from "../../domain/errors/accounting-errors.js";
import {
  ManualInvoiceDueBeforeIssueError,
  OnAccountWithoutCompanyError,
} from "../domain/errors/manual-invoice-issuance-errors.js";
import { assertCalendarDay } from "../domain/value-objects/calendar-day.js";
import type { ManualInvoiceSettings } from "../domain/value-objects/manual-invoice-settings.js";
import type { ManualPaymentPayload } from "@lfd/backoffice-contracts";
import { ManualDirectDebit } from "./manual-direct-debit.js";
import type { ResolvedManualBuyer } from "./manual-invoice-buyers.js";

/** L'échéance, le moyen et « rien à payer » que la facture fige. */
export interface ManualSettlementTerms {
  readonly dueOn: string | null;
  readonly paymentMeans: InvoicePaymentMeans | null;
  readonly nothingDue: boolean;
  /** Elle attend un prélèvement : l'émission ouvre son suivi. */
  readonly awaitsCollection: boolean;
}

/** Ce que les conditions lisent de la facture en cours. */
export interface TermsContext {
  readonly legalEntityId: string;
  readonly issuedOn: string;
  readonly at: Date;
  readonly settings: ManualInvoiceSettings;
}

const TRANSFER: InvoicePaymentMeans = { code: SEPA_CREDIT_TRANSFER };
/** La carte par lien : 48 sans déjà payé — la facture que son lien règle. */
const CARD_LINK: InvoicePaymentMeans = { code: BANK_CARD };

/**
 * **Le moyen choisi d'une facture libre** (`plan-facture-libre.md`, § 2.5) :
 * le virement, à l'échéance saisie ou au délai réglé sur l'entité ; au
 * compte, pour un client de l'annuaire qui règle au virement, à son
 * échéance, ou par carte sur lien (48, à la même échéance ; le lien s'ouvre
 * à l'émission) ; pour un payeur au prélèvement, elle attend son prochain
 * prélèvement, à la date de celui-ci (`ManualDirectDebit`) ; offerte, rien à
 * payer.
 */
@Injectable()
export class ManualInvoiceTerms {
  constructor(
    private readonly means: PayerCollectionMeansReader,
    private readonly creditors: CreditorReader,
    private readonly directDebit: ManualDirectDebit,
  ) {}

  /**
   * @throws {ManualInvoiceDueBeforeIssueError} une échéance avant la facture.
   * @throws {OnAccountWithoutCompanyError} « au compte » pour un acheteur ponctuel.
   * @throws {OnAccountDirectDebitPayerError} un payeur au prélèvement qu'on ne peut pas prélever.
   */
  async of(
    payment: ManualPaymentPayload,
    buyer: ResolvedManualBuyer,
    context: TermsContext,
  ): Promise<ManualSettlementTerms> {
    if (payment.choice === "offered") {
      return { dueOn: null, paymentMeans: null, nothingDue: true, awaitsCollection: false };
    }
    if (payment.choice === "transfer") {
      const dueOn =
        payment.dueOn === undefined
          ? transferDueDay(context.issuedOn, context.settings.paymentDueDays)
          : assertCalendarDay("échéance", payment.dueOn);
      if (dueOn < context.issuedOn) {
        throw new ManualInvoiceDueBeforeIssueError(dueOn, context.issuedOn);
      }
      return { dueOn, paymentMeans: TRANSFER, nothingDue: false, awaitsCollection: false };
    }
    if (buyer.kind !== "company") {
      throw new OnAccountWithoutCompanyError();
    }
    const means = await this.meansOf(buyer.buyer.companyId, context);
    if (means === "sepa_debit") {
      const { paymentMeans, collectionDay } = await this.directDebit.termsOf(
        buyer.buyer,
        context.settings,
        context.at,
      );
      return { dueOn: collectionDay, paymentMeans, nothingDue: false, awaitsCollection: true };
    }
    return {
      dueOn: await this.onAccountDueOn(buyer.buyer, context),
      paymentMeans: means === "bank_transfer" ? TRANSFER : CARD_LINK,
      nothingDue: false,
      awaitsCollection: false,
    };
  }

  /** Le moyen que la fiche du client porte à cet instant, chez cette société. */
  async meansOf(
    companyId: string,
    context: Pick<TermsContext, "legalEntityId" | "at">,
  ): Promise<CollectionMeans> {
    const entries = await this.means.entriesOf(context.legalEntityId, companyId);
    return collectionMeansAt(entries, context.at).means;
  }

  /** L'échéance d'un payeur au compte : celle de sa forme publique, sinon le délai de l'entité. */
  private async onAccountDueOn(buyer: InvoiceBuyer, context: TermsContext): Promise<string> {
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
