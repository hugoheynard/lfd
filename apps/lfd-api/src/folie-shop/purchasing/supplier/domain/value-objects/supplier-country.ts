import { ISO_COUNTRIES } from "../../../../catalogue/channels/index.js";
import { InvalidSupplierCountryError } from "../errors/supplier-errors.js";

/**
 * Le pays d'un fournisseur, en code ISO 3166-1 alpha-2 de la liste fermée
 * que le catalogue tient (`plan-stock.md`, § 4.1).
 *
 * @throws {InvalidSupplierCountryError} le code n'est pas un pays de la norme.
 */
export function supplierCountry(value: string): string {
  const code = value.trim().toUpperCase();
  if (!Object.hasOwn(ISO_COUNTRIES, code)) {
    throw new InvalidSupplierCountryError(value);
  }
  return code;
}
