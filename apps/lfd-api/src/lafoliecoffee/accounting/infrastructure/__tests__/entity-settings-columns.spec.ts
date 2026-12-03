import { EntityCollectionSettings } from "../../domain/entities/entity-collection-settings.js";
import { collectionSettingsColumns } from "../entity-settings.mapper.js";

/**
 * Les colonnes écrites des réglages du prélèvement. Une liste
 * explicite, donc un champ ajouté à l'agrégat et oublié ici s'écrirait sans
 * erreur et ne persisterait rien : ces tests comparent les CLÉS.
 */
describe("collectionSettingsColumns", () => {
  it("écrit tout l'état, sauf la clé et la version", () => {
    const snapshot = EntityCollectionSettings.openFor("le1").toPersistence();
    const excluded = new Set(["legalEntityId", "version"]);
    expect(Object.keys(collectionSettingsColumns(snapshot)).sort()).toEqual(
      Object.keys(snapshot)
        .filter((key) => !excluded.has(key))
        .sort(),
    );
  });

  it("porte les réglages de mandat de la déclaration", () => {
    const columns = collectionSettingsColumns(
      EntityCollectionSettings.openFor("le1").toPersistence(),
    );
    expect(columns.mandateContractDescription).toBe("");
    expect(columns.mandatePaymentType).toBe("recurrent");
    expect(columns.mandateScheme).toBe("B2B");
  });
});
