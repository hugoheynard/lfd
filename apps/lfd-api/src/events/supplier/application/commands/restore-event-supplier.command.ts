/** **Rétablir un fournisseur archivé** : il se choisit de nouveau sur une ligne. */
export class RestoreEventSupplierCommand {
  constructor(
    readonly supplierId: string,
    readonly staffUserId: string,
  ) {}
}
