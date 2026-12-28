import type { EventSupplierState } from "../../domain/entities/event-supplier.js";
import { EventSupplierListing } from "../../domain/ports/event-supplier-listing.js";

/** La liste donnée d'avance, archivés compris. */
export class KnownSuppliers extends EventSupplierListing {
  constructor(private readonly known: readonly EventSupplierState[]) {
    super();
  }

  listed(): Promise<readonly EventSupplierState[]> {
    return Promise.resolve(this.known);
  }
}
