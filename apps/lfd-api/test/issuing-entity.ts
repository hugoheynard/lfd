import type { E2eContext } from "./e2e-harness.js";
import { INTENT_KEY, freshIntent } from "./intent-key.js";

/**
 * Une entité émettrice en service, déclarée par la route du staff : sans elle,
 * accorder le paiement au compte est refusé — personne ne facturerait.
 */
export async function declareIssuingEntity(staff: ReturnType<E2eContext["asSub"]>): Promise<void> {
  await staff
    .post("/admin/accounting/legal-entities")
    .set(INTENT_KEY, freshIntent())
    .send({
      name: "La Folie Douce",
      legalForm: "SAS",
      siren: "552100554",
      rcs: "",
      shareCapitalCents: 1_000_000,
      vatNumber: "",
      address: {
        line1: "12 rue du Fournil",
        line2: "",
        postalCode: "73000",
        city: "Chambéry",
        countryCode: "FR",
      },
    })
    .expect(201);
}
