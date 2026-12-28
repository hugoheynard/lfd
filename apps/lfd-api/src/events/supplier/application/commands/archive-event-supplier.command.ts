/** **Archiver un fournisseur** : il ne se choisit plus, et reste sur les lignes qui le citent. */
export class ArchiveEventSupplierCommand {
  constructor(
    readonly supplierId: string,
    readonly staffUserId: string,
  ) {}
}
