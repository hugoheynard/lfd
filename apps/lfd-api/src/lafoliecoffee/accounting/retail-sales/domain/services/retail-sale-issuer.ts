import {
  NoRetailSaleIssuerError,
  SeveralRetailSaleIssuersError,
} from "../errors/retail-sale-errors.js";

/** Une société en service. */
export interface RetailSaleIssuer {
  readonly id: string;
  readonly name: string;
}

/**
 * La société qui vend. Une commande de particulier n'en nomme aucune : elle ne
 * se devine pas quand il y en a deux.
 *
 * @throws {NoRetailSaleIssuerError}
 * @throws {SeveralRetailSaleIssuersError}
 */
export function soleIssuerOf(
  orderNumber: string,
  issuers: readonly RetailSaleIssuer[],
): RetailSaleIssuer {
  const [issuer] = issuers;
  if (issuer === undefined) {
    throw new NoRetailSaleIssuerError(orderNumber);
  }
  if (issuers.length > 1) {
    throw new SeveralRetailSaleIssuersError(orderNumber, issuers.length);
  }
  return issuer;
}
