import {
  GOODIES,
  idOf,
  readyMug,
  readyTee,
  rules,
  skuOf,
} from "../../../product/domain/entities/__tests__/publication-fixtures.js";
import {
  AT,
  colourIds,
  facts,
  sizeIds,
} from "../../../product/domain/entities/__tests__/product-fixtures.js";
import { CareInstructions } from "../../../product/domain/value-objects/care-instructions.js";
import { Composition } from "../../../product/domain/value-objects/composition.js";
import { listingRowsOf } from "../listing-rows.js";

describe("listingRowsOf — ce que la vitrine montre d'un produit", () => {
  it("ne montre rien d'un brouillon, même complet", () => {
    expect(listingRowsOf(readyTee().toPersistence())).toEqual([]);
  });

  it("montre une ligne par déclinaison active d'un produit en ligne, avec ses champs filtrables", () => {
    const tee = readyTee();
    tee.presentation.setFit("oversized", null, null);
    tee.publication.publish(rules());

    const rows = listingRowsOf(tee.toPersistence());

    expect(rows).toHaveLength(4);
    expect(rows).toContainEqual({
      variantId: idOf(tee, "M", "Vert"),
      productId: tee.id,
      categoryId: tee.categoryId,
      sku: skuOf(tee, "M", "Vert"),
      sizeId: "size-M",
      colourId: "colour-Vert",
      formatLabel: null,
      fit: "oversized",
      mainFibre: "cotton",
      priceCents: 2500,
    });
  });

  it("écarte une déclinaison arrêtée, et suit un prix changé", () => {
    const tee = readyTee();
    tee.publication.publish(rules());
    tee.discontinueVariant(idOf(tee, "S", "Vert"));
    tee.changePrice(idOf(tee, "M", "Noir"), 2900, AT);

    const rows = listingRowsOf(tee.toPersistence());

    expect(rows.map((row) => row.sku)).not.toContain(skuOf(tee, "S", "Vert"));
    expect(rows.find((row) => row.variantId === idOf(tee, "M", "Noir"))?.priceCents).toBe(2900);
  });

  it("vide la vitrine d'un produit dépublié", () => {
    const mug = readyMug();
    mug.publication.publish(rules(GOODIES));
    expect(listingRowsOf(mug.toPersistence())).toHaveLength(1);

    mug.publication.unpublish();

    expect(listingRowsOf(mug.toPersistence())).toEqual([]);
  });

  it("dit `null` pour ce qu'un goodie n'a pas : ni taille, ni couleur, ni fibre, ni coupe", () => {
    const mug = readyMug();
    mug.publication.publish(rules(GOODIES));

    expect(listingRowsOf(mug.toPersistence())[0]).toMatchObject({
      sizeId: null,
      colourId: null,
      formatLabel: null,
      fit: null,
      mainFibre: null,
      priceCents: 1200,
    });
  });

  // Un produit archivé ou supprimé a quitté la boutique : même ses déclinaisons
  // actives et pourvues d'un prix ne doivent plus laisser de ligne.
  it("ne montre rien d'un produit archivé, ni d'un produit supprimé", () => {
    const tee = readyTee();
    tee.publication.publish(rules());
    tee.publication.unpublish();
    tee.archive();
    expect(listingRowsOf(tee.toPersistence())).toEqual([]);

    tee.delete();
    expect(listingRowsOf(tee.toPersistence())).toEqual([]);
  });

  // L'agrégat refuse d'arrêter la déclinaison par défaut : un produit en ligne
  // garde donc toujours au moins une ligne, et c'est la sienne.
  it("ne laisse que la déclinaison par défaut quand toutes les autres sont arrêtées", () => {
    const tee = readyTee();
    tee.publication.publish(rules());
    const defaultId = tee.defaultVariantId;
    for (const variant of tee.variants) {
      if (variant.id !== defaultId) {
        tee.discontinueVariant(variant.id);
      }
    }

    expect(listingRowsOf(tee.toPersistence()).map((row) => row.variantId)).toEqual([defaultId]);
  });

  // « Pourvue d'un prix » : une déclinaison ajoutée après la mise en ligne sans
  // prix n'est pas encore à vendre, et la vitrine ne la compte pas.
  it("écarte une déclinaison active sans prix, et la montre dès qu'elle en a un", () => {
    const tee = readyTee();
    tee.publication.publish(rules());
    const added = tee.addVariant("v-new", {
      sizeIds: sizeIds("L"),
      colourIds: colourIds("Noir"),
      formatIds: [],
      priceCents: null,
      facts: facts(),
      at: AT,
    });

    expect(listingRowsOf(tee.toPersistence()).map((row) => row.variantId)).not.toContain(added.id);
    expect(listingRowsOf(tee.toPersistence())).toHaveLength(4);

    tee.changePrice(added.id, 2500, AT);
    expect(listingRowsOf(tee.toPersistence()).map((row) => row.variantId)).toContain(added.id);
  });

  // Décidé : un prix de 0 € est publiable (plan § 9.7). Un `if (!priceCents)`
  // l'écarterait comme « sans prix » : 0 n'est pas `null`.
  it("garde une déclinaison à 0 € : zéro est un prix, pas une absence", () => {
    const mug = readyMug();
    mug.changePrice("v-default", 0, AT);
    mug.publication.publish(rules(GOODIES));

    const rows = listingRowsOf(mug.toPersistence());

    expect(rows).toHaveLength(1);
    expect(rows[0]?.priceCents).toBe(0);
  });

  describe("la fibre principale", () => {
    const withComposition = (lines: { fibre: string; percent: number }[]) => {
      const tee = readyTee();
      tee.presentation.setGarment({
        composition: Composition.of(lines),
        care: CareInstructions.NONE,
        traceability: null,
      });
      tee.publication.publish(rules());
      return listingRowsOf(tee.toPersistence());
    };

    it("est celle de plus forte part, quel que soit l'ordre saisi", () => {
      const rows = withComposition([
        { fibre: "elastane", percent: 5 },
        { fibre: "cotton", percent: 95 },
      ]);
      expect(rows.every((row) => row.mainFibre === "cotton")).toBe(true);
    });

    // 50/50 : la composition range à égalité dans l'ordre de la liste des
    // fibres, donc le résultat ne dépend pas de l'ordre de saisie.
    it("à parts égales, ne dépend pas de l'ordre de saisie", () => {
      const polyesterFirst = withComposition([
        { fibre: "polyester", percent: 50 },
        { fibre: "cotton", percent: 50 },
      ]);
      const cottonFirst = withComposition([
        { fibre: "cotton", percent: 50 },
        { fibre: "polyester", percent: 50 },
      ]);
      expect(polyesterFirst[0]?.mainFibre).toBe("cotton");
      expect(cottonFirst[0]?.mainFibre).toBe("cotton");
    });
  });
});
