/**
 * **La fiche dont on lit la composition existe-t-elle ?** Déclaré par la
 * provenance, qui n'importe pas le catalogue : le sens admis est
 * catalogue → référentiel.
 */
export abstract class CitedProductExistenceReader {
  abstract exists(productId: string): Promise<boolean>;
}
