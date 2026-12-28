import type { EventSupplierState } from "../entities/event-supplier.js";

/** La liste des fournisseurs, en lecture : son écran, et le choix d'une ligne. */
export abstract class EventSupplierListing {
  /** Tous, archivés compris, par nom. */
  abstract listed(): Promise<readonly EventSupplierState[]>;
}
