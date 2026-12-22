import { InvalidCollectionMeansError } from "../../errors/invalid-collection-means.error.js";
import {
  COLLECTION_MEANS_LABELS,
  collectionMeansOf,
  isSelfPaidMeans,
} from "../collection-means.js";

describe("le moyen « carte bancaire, par lien »", () => {
  it("se relit depuis la base", () => {
    expect(collectionMeansOf("card_link")).toBe("card_link");
  });

  it("a son libellé, tel que la comptabilité le lit", () => {
    expect(COLLECTION_MEANS_LABELS.card_link).toBe("carte bancaire, par lien");
  });

  it("n'est pas prélevé, comme le virement ; le prélèvement l'est", () => {
    expect(isSelfPaidMeans("card_link")).toBe(true);
    expect(isSelfPaidMeans("bank_transfer")).toBe(true);
    expect(isSelfPaidMeans("sepa_debit")).toBe(false);
  });

  it("une valeur inconnue reste refusée, jamais prise pour la carte", () => {
    expect(() => collectionMeansOf("card")).toThrow(InvalidCollectionMeansError);
  });
});
