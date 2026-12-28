import type { EventSupplierKind } from "../../domain/entities/event-supplier.js";
import type { EventSupplierAccountRequest } from "./event-supplier-account-request.js";

/** **Ajouter un fournisseur** à la liste. Rend son identifiant. */
export class CreateEventSupplierCommand {
  constructor(
    readonly name: string,
    readonly kind: EventSupplierKind,
    readonly account: EventSupplierAccountRequest | null,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}
