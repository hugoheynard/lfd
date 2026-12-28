import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { RefundsEventNotFoundError } from "../../purchase/domain/purchase-errors.js";
import { InvoiceRefusalsReader } from "../domain/ports/invoice-refusals.reader.js";
import type { FolieEventInvoiceRefusalView } from "./invoice.views.js";

export class ListInvoiceRefusalsQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **« Factures à reprendre »** d'un événement (`plan-e5.md`, § 12.5), sous
 * `folie_event_programme` : les commandes payées dont la facture a été
 * refusée, ce qui manque, et combien d'essais. Une fois la fiche corrigée,
 * l'équipe reprend chacune (`POST …/admin/purchases/:id/invoice`). Le mur
 * est celui du programme ; un événement inconnu répond 404.
 */
@QueryHandler(ListInvoiceRefusalsQuery)
export class ListInvoiceRefusalsHandler implements IQueryHandler<
  ListInvoiceRefusalsQuery,
  readonly FolieEventInvoiceRefusalView[]
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly refusals: InvoiceRefusalsReader,
  ) {}

  /** @throws {RefundsEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({
    eventId,
    staffUserId,
  }: ListInvoiceRefusalsQuery): Promise<readonly FolieEventInvoiceRefusalView[]> {
    const scope = await this.scopes.of(staffUserId);
    const event = await this.events.of(eventId, scope.legalEntityIds);
    if (event === null) {
      throw new RefundsEventNotFoundError();
    }
    const rows = await this.refusals.ofEvent(event.legalEntityId, event.eventId);
    return rows.map((row) => ({
      purchaseId: row.purchaseId,
      buyerName: row.buyerName,
      totalCents: row.totalCents,
      paidAt: row.paidAt?.toISOString() ?? null,
      reasons: row.reasons,
      attempts: row.attempts,
      refusedAt: row.refusedAt.toISOString(),
    }));
  }
}
