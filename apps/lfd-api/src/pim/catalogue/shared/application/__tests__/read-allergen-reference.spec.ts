import {
  type AllergenStore,
  InMemoryAllergenCatalogueReader,
  seeded,
  withHouse,
} from "../../../../../allergens/channels/choices/__tests__/in-memory-allergens.js";
import { DirectPimContents } from "../../../../changes/application/__tests__/direct-pim-contents.js";
import {
  ReadAllergenReferenceHandler,
  ReadAllergenReferenceQuery,
} from "../read-allergen-reference.js";

function codesOf(store: AllergenStore, scope: "eu" | "world"): Promise<string[]> {
  return new ReadAllergenReferenceHandler(
    new InMemoryAllergenCatalogueReader(store),
    new DirectPimContents(),
  )
    .execute(new ReadAllergenReferenceQuery(scope, "fr"))
    .then((reference) => reference.entries.map((entry) => entry.code));
}

describe("ReadAllergenReferenceHandler — le périmètre (D2)", () => {
  it("sort du catalogue `eu` les codes officiels hors obligation UE", async () => {
    const store = seeded();

    expect(await codesOf(store, "eu")).toEqual(["SH"]);
    expect((await codesOf(store, "world")).sort()).toEqual(["BWD", "SH"]);
  });

  /**
   * Le point sur lequel D2 a été redressé : `eu` ne veut pas dire « porte une
   * catégorie de l'annexe II ». Filtrer sur `incoCategory !== null` rendrait un
   * allergène maison créable et jamais cochable — le formulaire produit démarre
   * sur `eu`.
   */
  it("garde les allergènes maison dans le catalogue `eu`", async () => {
    const store = seeded();
    withHouse(store);

    expect((await codesOf(store, "eu")).sort()).toEqual(["SH", "X-SOUCHET"]);
  });

  it("ne prête jamais de mention réglementaire à un allergène maison", async () => {
    // Il est déclarable, et il n'apparaîtra pas comme une mention de l'annexe II :
    // c'est exactement la séparation que D1 protège.
    const store = seeded();
    withHouse(store);

    const reference = await new ReadAllergenReferenceHandler(
      new InMemoryAllergenCatalogueReader(store),
      new DirectPimContents(),
    ).execute(new ReadAllergenReferenceQuery("eu", "fr"));

    expect(reference.entries.find((entry) => entry.code === "X-SOUCHET")).toEqual({
      code: "X-SOUCHET",
      label: "Souchet",
      incoCategory: null,
      incoLabel: null,
    });
    expect(reference.entries.find((entry) => entry.code === "SH")).toMatchObject({
      incoCategory: "tree_nuts",
      incoLabel: "tree_nuts",
    });
  });
});

describe("ReadAllergenReferenceHandler — l'archivage (D2 bis)", () => {
  it("cesse de proposer une entrée archivée, dans les deux périmètres", async () => {
    const store = seeded();
    withHouse(store);
    const entry = store.entries.get("ent_maison");
    if (entry === undefined) {
      throw new Error("fixture incohérente");
    }
    store.entries.set("ent_maison", { ...entry, archivedAt: new Date(0) });

    expect(await codesOf(store, "eu")).toEqual(["SH"]);
    expect((await codesOf(store, "world")).sort()).toEqual(["BWD", "SH"]);
  });

  it("cesse de proposer les entrées d'une catégorie archivée", async () => {
    const store = seeded();
    withHouse(store);
    const category = store.categories.get("cat_maison");
    if (category === undefined) {
      throw new Error("fixture incohérente");
    }
    store.categories.set("cat_maison", { ...category, archivedAt: new Date(0) });

    expect(await codesOf(store, "eu")).toEqual(["SH"]);
  });
});
