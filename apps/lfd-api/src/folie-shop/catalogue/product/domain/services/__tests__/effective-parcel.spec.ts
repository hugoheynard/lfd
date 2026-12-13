import { Parcel } from "../../../../shared/domain/parcel.js";
import { effectiveParcel } from "../effective-parcel.js";

const OWN = Parcel.of({ lengthMm: 300, widthMm: 250, heightMm: 20, weightGrams: 180 });
const CATEGORY = Parcel.of({ lengthMm: 200, widthMm: 200, heightMm: 100, weightGrams: 400 });

describe("effectiveParcel", () => {
  it("prend le colis de la déclinaison quand elle en a un, même si sa catégorie en propose", () => {
    expect(effectiveParcel({ parcel: OWN }, CATEGORY)).toEqual({ parcel: OWN, source: "variant" });
  });

  it("reprend celui de la catégorie quand la déclinaison n'en a pas", () => {
    expect(effectiveParcel({ parcel: null }, CATEGORY)).toEqual({
      parcel: CATEGORY,
      source: "category",
    });
  });

  it("n'en rend aucun quand ni l'une ni l'autre n'en a", () => {
    expect(effectiveParcel({ parcel: null }, null)).toBeNull();
  });

  it("sans colis de catégorie, celui de la déclinaison suffit", () => {
    expect(effectiveParcel({ parcel: OWN }, null)).toEqual({ parcel: OWN, source: "variant" });
  });

  // Rien n'est copié dans la déclinaison : changer le colis par défaut de la
  // catégorie change ce que les déclinaisons sans colis propre expédient.
  it("suit la catégorie quand son colis par défaut change, et laisse le colis propre", () => {
    const next = Parcel.of({ lengthMm: 100, widthMm: 100, heightMm: 100, weightGrams: 50 });

    expect(effectiveParcel({ parcel: null }, next)).toEqual({ parcel: next, source: "category" });
    expect(effectiveParcel({ parcel: OWN }, next)).toEqual({ parcel: OWN, source: "variant" });
    expect(effectiveParcel({ parcel: null }, null)).toBeNull();
  });
});
