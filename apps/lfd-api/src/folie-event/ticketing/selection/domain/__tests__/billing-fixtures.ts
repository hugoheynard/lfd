import type { AcceptedTerms } from "../../../terms/domain/accepted-terms.js";
import type { BillingDetailsInput } from "../billing-details.js";

/** L'adresse de facturation d'Ana, une particulière : de quoi payer une place payante. */
export const ANA_ADDRESS: BillingDetailsInput = {
  line1: "3 rue des Arcs",
  postalCode: "73700",
  city: "Bourg-Saint-Maurice",
  countryCode: "FR",
};

/** La case cochée sur des CGV, une soirée sans condition d'entrée. */
export const ACCEPTED: AcceptedTerms = {
  versionId: "cgv-1",
  acceptedAt: new Date(0),
  entry: { minimumAge: null, entryConditions: null },
};
