import {
  InMemoryAllergenCatalogueReader,
  seeded,
  withHouse,
} from "../../channels/choices/__tests__/in-memory-allergens.js";
import { ListAllergenCatalogueHandler } from "../list-allergen-catalogue.js";

describe("AllergenCatalogueReader — reconnaître n'est pas proposer (D2 bis)", () => {
  it("continue de RECONNAÎTRE un code archivé", async () => {
    // Ne pas proposer n'est pas refuser : une déclaration enregistrée hier cite
    // ce code, et la relire ne doit pas invalider l'étiquette d'un produit déjà
    // servi.
    const store = seeded();
    withHouse(store);
    const entry = store.entries.get("ent_maison");
    if (entry === undefined) {
      throw new Error("fixture incohérente");
    }
    store.entries.set("ent_maison", { ...entry, archivedAt: new Date(0) });

    const known = await new InMemoryAllergenCatalogueReader(store).knownCodes();

    expect(known.has("X-SOUCHET")).toBe(true);
  });

  it("continue de RECONNAÎTRE un code dont c'est la CATÉGORIE qui est archivée", async () => {
    // `knownCodes()` reconnaît par entrée, pas par famille : une catégorie
    // rangée ne doit pas invalider au passage les codes qu'elle accueille — la
    // même déclaration déjà enregistrée serait sinon rejetée pour une raison
    // que le staff qui archive une catégorie n'a pas décidée.
    const store = seeded();
    withHouse(store);
    const category = store.categories.get("cat_maison");
    if (category === undefined) {
      throw new Error("fixture incohérente");
    }
    store.categories.set("cat_maison", { ...category, archivedAt: new Date(0) });

    const known = await new InMemoryAllergenCatalogueReader(store).knownCodes();

    expect(known.has("X-SOUCHET")).toBe(true);
  });
});

describe("ListAllergenCatalogueHandler", () => {
  it("montre TOUT, archivage compris — c'est d'ici qu'on restaure", async () => {
    const store = seeded();
    withHouse(store);
    const category = store.categories.get("cat_maison");
    if (category === undefined) {
      throw new Error("fixture incohérente");
    }
    const archivedAt = new Date(0);
    store.categories.set("cat_maison", { ...category, archivedAt });

    const views = await new ListAllergenCatalogueHandler(
      new InMemoryAllergenCatalogueReader(store),
    ).execute();

    expect(views.map((view) => view.key)).toEqual(["tree_nuts", "non_eu", "exotiques"]);
    expect(views[2]).toMatchObject({
      official: false,
      archivedAt: archivedAt.toISOString(),
      entries: [{ code: "X-SOUCHET", official: false, archivedAt: null }],
    });
  });

  it("montre aussi une entrée archivée — pas seulement une catégorie archivée", async () => {
    // La catégorie précédente prouve le cas « famille rangée ». Celui-ci est
    // distinct : une entrée seule peut être archivée sous une catégorie bien
    // vivante, et l'écran d'où l'on restaure doit la voir aussi.
    const store = seeded();
    withHouse(store);
    const entry = store.entries.get("ent_maison");
    if (entry === undefined) {
      throw new Error("fixture incohérente");
    }
    const archivedAt = new Date(0);
    store.entries.set("ent_maison", { ...entry, archivedAt });

    const views = await new ListAllergenCatalogueHandler(
      new InMemoryAllergenCatalogueReader(store),
    ).execute();

    const house = views.find((view) => view.key === "exotiques");
    expect(house?.entries).toEqual([
      {
        id: "ent_maison",
        code: "X-SOUCHET",
        name: { fr: "Souchet" },
        official: false,
        archivedAt: archivedAt.toISOString(),
      },
    ]);
  });
});
