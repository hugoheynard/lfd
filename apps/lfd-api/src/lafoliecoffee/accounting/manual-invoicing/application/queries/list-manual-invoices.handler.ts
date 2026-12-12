import type { ManualInvoicesView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SelectedInvoiceHeaders } from "../../../../../invoicing/channels/readings/index.js";
import { EntityNames } from "../../../../../legal-entities/channels/readings/index.js";
import { AccountingActivitiesReader } from "../../domain/ports/accounting-activity.repository.js";
import { ManualInvoicePieces } from "../../domain/ports/manual-invoice-activities.js";
import { manualInvoiceSummariesOf } from "../manual-invoice-summaries.js";
import { ListManualInvoicesQuery } from "./list-manual-invoices.query.js";

/**
 * **La liste des factures libres** (`plan-facture-libre.md`, § 2.7) — par
 * société, période (jour d'émission, bornes incluses), acheteur et activité ;
 * chacune avec ses avoirs et ce qu'un avoir peut encore reprendre. Les plus
 * récentes d'abord.
 *
 * Deux lectures, jamais une jointure : les pièces libres dans
 * `manual_invoice`, puis leurs têtes au bloc `invoicing`, filtrées en base.
 */
@QueryHandler(ListManualInvoicesQuery)
export class ListManualInvoicesHandler implements IQueryHandler<
  ListManualInvoicesQuery,
  ManualInvoicesView
> {
  constructor(
    private readonly pieces: ManualInvoicePieces,
    private readonly headers: SelectedInvoiceHeaders,
    private readonly activities: AccountingActivitiesReader,
    private readonly entities: EntityNames,
  ) {}

  async execute({ filters }: ListManualInvoicesQuery): Promise<ManualInvoicesView> {
    const pieces = await this.pieces.pieces(filters.activityId);
    const pieceIds = pieces.map((piece) => piece.invoiceId);
    const invoices = await this.headers.select({
      amongIds: pieceIds,
      type: "380",
      ...(filters.legalEntityId === undefined ? {} : { legalEntityId: filters.legalEntityId }),
      ...(filters.from === undefined ? {} : { issuedFrom: filters.from }),
      ...(filters.to === undefined ? {} : { issuedTo: filters.to }),
      ...(filters.buyerId === undefined ? {} : { payerRef: filters.buyerId }),
    });
    const activityOf = new Map(pieces.map((piece) => [piece.invoiceId, piece.activityId]));
    return {
      invoices: await manualInvoiceSummariesOf(
        { headers: this.headers, activities: this.activities, entities: this.entities },
        invoices,
        pieceIds,
        activityOf,
      ),
    };
  }
}
