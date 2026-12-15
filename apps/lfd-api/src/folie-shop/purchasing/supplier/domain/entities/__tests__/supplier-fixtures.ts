import { Supplier, type SupplierDetails } from "../supplier.js";

/** Ce qu'on dit d'un fournisseur valide ; un test change ce qu'il éprouve. */
export function supplierDetails(overrides: Partial<SupplierDetails> = {}): SupplierDetails {
  return {
    name: "Atelier Ningbo",
    countryCode: "CN",
    contact: "Mme Li — li@example.test",
    currencyCode: "USD",
    manufacturingLeadDays: 30,
    transitLeadDays: 40,
    ...overrides,
  };
}

export function declaredSupplier(id = "sup-1", overrides: Partial<SupplierDetails> = {}): Supplier {
  return Supplier.declare({ id, ...supplierDetails(overrides) });
}
