import { InvoiceIssuerSettings } from "../../domain/entities/invoice-issuer-settings.js";
import { invoiceIssuerSettingsColumns } from "../invoice-issuer-settings.mapper.js";

/**
 * Les colonnes écrites de l'émetteur. Une liste explicite, donc un champ
 * ajouté à l'agrégat et oublié ici s'écrirait sans erreur et ne persisterait
 * rien : ce test compare les CLÉS.
 */
describe("invoiceIssuerSettingsColumns", () => {
  it("écrit tout l'état, sauf la clé, la version et l'existence d'une pièce", () => {
    const snapshot = InvoiceIssuerSettings.openFor("le1").toPersistence();
    const excluded = new Set(["legalEntityId", "version", "invoicesIssued"]);
    expect(Object.keys(invoiceIssuerSettingsColumns(snapshot)).sort()).toEqual(
      Object.keys(snapshot)
        .filter((key) => !excluded.has(key))
        .sort(),
    );
  });
});
