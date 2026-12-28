import type { EventSupplierAccountRequest } from "./event-supplier-account-request.js";

/** **Modifier un fournisseur** : le nom et le compte remplacent les précédents. */
export class ReviseEventSupplierCommand {
  constructor(
    readonly supplierId: string,
    readonly name: string,
    readonly account: EventSupplierAccountRequest | null,
    readonly staffUserId: string,
  ) {}
}
