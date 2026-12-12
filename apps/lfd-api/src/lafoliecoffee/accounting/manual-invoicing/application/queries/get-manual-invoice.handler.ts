import type { ManualInvoiceDetailView, ManualInvoiceNoticeView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { INVOICE_BODY_V3 } from "../../../../../invoicing/channels/body/index.js";
import {
  InvoiceById,
  invoiceOfRecord,
  SelectedInvoiceHeaders,
} from "../../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/index.js";
import { ManualInvoiceNotFoundError } from "../../domain/errors/manual-invoice-issuance-errors.js";
import { AccountingActivitiesReader } from "../../domain/ports/accounting-activity.repository.js";
import {
  ManualInvoiceActivitiesReader,
  ManualInvoicePieces,
} from "../../domain/ports/manual-invoice-activities.js";
import { manualCalculationViewOf } from "../manual-invoice-calculation-view.js";
import { ManualInvoiceNoticeStatus } from "../manual-invoice-notice-status.js";
import { manualInvoiceSummariesOf } from "../manual-invoice-summaries.js";
import { GetManualInvoiceQuery } from "./get-manual-invoice.query.js";

/** `380` : une facture (UNTDID 1001). */
const INVOICE_TYPE = "380";

/**
 * **Une facture libre** (`plan-facture-libre.md`, § 2.7) : sa ligne de la
 * liste, sa livraison, son calcul tel qu'il est figé — lignes, remises et
 * frais de document, ventilation — et l'état de son e-mail « Votre facture ». Une pièce absente de `manual_invoice`, ou
 * un avoir, n'est pas une facture libre : 404.
 *
 * @throws {ManualInvoiceNotFoundError}
 */
@QueryHandler(GetManualInvoiceQuery)
export class GetManualInvoiceHandler implements IQueryHandler<
  GetManualInvoiceQuery,
  ManualInvoiceDetailView
> {
  constructor(
    private readonly activityOf: ManualInvoiceActivitiesReader,
    private readonly pieces: ManualInvoicePieces,
    private readonly invoices: InvoiceById,
    private readonly headers: SelectedInvoiceHeaders,
    private readonly activities: AccountingActivitiesReader,
    private readonly entities: EntityNames,
    private readonly notices: ManualInvoiceNoticeStatus,
  ) {}

  async execute({ invoiceId }: GetManualInvoiceQuery): Promise<ManualInvoiceDetailView> {
    const activityId = (await this.activityOf.activitiesOf([invoiceId])).get(invoiceId);
    const record = activityId === undefined ? null : await this.invoices.byId(invoiceId);
    const invoice = await invoiceOfRecord(record);
    if (
      activityId === undefined ||
      record === null ||
      invoice === null ||
      record.type !== INVOICE_TYPE
    ) {
      throw new ManualInvoiceNotFoundError(invoiceId);
    }
    // Un avoir porte l'activité de la facture qu'il corrige : ses avoirs sont parmi ces pièces.
    const sameActivity = await this.pieces.pieces(activityId);
    const [summary] = await manualInvoiceSummariesOf(
      { headers: this.headers, activities: this.activities, entities: this.entities },
      [record],
      sameActivity.map((entry) => entry.invoiceId),
      new Map([[invoiceId, activityId]]),
    );
    if (summary === undefined) {
      throw new ManualInvoiceNotFoundError(invoiceId);
    }
    const state = invoice.toState();
    const v3 = state.bodyVersion === INVOICE_BODY_V3 ? state : null;
    return {
      ...summary,
      deliveryPeriod: v3?.deliveryPeriod ?? null,
      calculation: manualCalculationViewOf({
        lines: state.lines,
        allowanceChargeReasons: v3?.allowanceChargeReasons ?? [],
        vat: state.vat,
      }),
      notice: await this.notices.of(invoice),
      creditNotes: await Promise.all(
        summary.creditNotes.map(async (note) => ({
          ...note,
          notice: await this.creditNoteNotice(note.id),
        })),
      ),
    };
  }

  /** L'état de l'e-mail d'un avoir que les têtes citent. */
  private async creditNoteNotice(creditNoteId: string): Promise<ManualInvoiceNoticeView> {
    const note = await invoiceOfRecord(await this.invoices.byId(creditNoteId));
    if (note === null) {
      throw new ManualInvoiceNotFoundError(creditNoteId);
    }
    return this.notices.of(note);
  }
}
