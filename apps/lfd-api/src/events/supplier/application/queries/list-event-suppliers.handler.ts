import type { EventSupplierView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { EventSupplierListing } from "../../domain/ports/event-supplier-listing.js";
import { ListEventSuppliersQuery } from "./list-event-suppliers.query.js";

/** Sert la liste entière : l'écran range les archivés à part, et y rétablit. */
@QueryHandler(ListEventSuppliersQuery)
export class ListEventSuppliersHandler implements IQueryHandler<
  ListEventSuppliersQuery,
  readonly EventSupplierView[]
> {
  constructor(private readonly listing: EventSupplierListing) {}

  async execute(): Promise<readonly EventSupplierView[]> {
    const suppliers = await this.listing.listed();
    return suppliers.map(({ id, name, kind, account, archivedAt }) => ({
      id,
      name,
      kind,
      account,
      archivedAt: archivedAt === null ? null : archivedAt.toISOString(),
    }));
  }
}
