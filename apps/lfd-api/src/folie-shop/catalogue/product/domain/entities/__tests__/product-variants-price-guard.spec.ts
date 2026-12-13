import { InvalidPriceError } from "../../errors/variant-errors.js";
import { colourIds, facts, idsFrom, sizeIds, tee, AT } from "./product-fixtures.js";

/**
 * Régression : une génération rejouée sur une grille complète rendait `[]` au
 * lieu de refuser un prix négatif.
 */
describe("generateVariants valide son prix même quand tout existe", () => {
  it("un prix négatif est refusé sur une génération rejouée", () => {
    const product = tee(["Noir"]);
    const request = {
      sizeIds: sizeIds("M"),
      colourIds: colourIds("Noir"),
      formatIds: [],
      priceCents: 2500,
      facts: facts(),
      at: AT,
    };
    product.generateVariants(request, idsFrom());

    expect(() => product.generateVariants({ ...request, priceCents: -1 }, idsFrom("g"))).toThrow(
      InvalidPriceError,
    );
  });
});
