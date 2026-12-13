import { Parcel } from "../../../../shared/domain/parcel.js";
import { GtinTakenError } from "../../errors/detail-errors.js";
import {
  ProductArchivedError,
  ProductNotArchivedError,
  ProductNotFoundError,
} from "../../errors/product-errors.js";
import {
  VariantDiscontinuedError,
  VariantNotFoundError,
  VariantOfAnotherProductError,
} from "../../errors/variant-errors.js";
import { Gtin } from "../../value-objects/gtin.js";
import { ProductionReference, SupplierReference } from "../../value-objects/references.js";
import { Product } from "../product.js";
import { ProductVariants } from "../product-variants.js";
import { assertGtinFree, withGtin } from "../variant-details.js";
import { AT, colourIds, facts, sizeIds, tee } from "./product-fixtures.js";

const BOX = Parcel.of({ lengthMm: 300, widthMm: 250, heightMm: 20, weightGrams: 180 });
const BIG = Parcel.of({ lengthMm: 400, widthMm: 300, heightMm: 50, weightGrams: 450 });
const EAN = Gtin.of("4006381333931");

/** `v-1` (M / Noir, la défaut), `v-2` (S / Noir), `v-3` (L / Noir). */
function threeTees(): Product {
  const product = tee(["Noir"]);
  ["M", "S", "L"].forEach((code, index) =>
    product.addVariant(`v-${String(index + 1)}`, {
      sizeIds: sizeIds(code),
      colourIds: colourIds("Noir"),
      formatIds: [],
      priceCents: 2500,
      facts: facts(),
      at: AT,
    }),
  );
  return product;
}

/** Relu comme après un `save` : ce que l'agrégat range doit revenir tel quel. */
function reloaded(product: Product): Product {
  return Product.rehydrate(product.toPersistence());
}

describe("Product.setPackage", () => {
  it("pose un colis à la déclinaison ; null la rend au colis de sa catégorie", () => {
    const product = threeTees();

    expect(product.variantDetails().setPackage("v-1", BOX)?.after.parcel).toBe(BOX);
    expect(reloaded(product).variant("v-1").parcel).toBe(BOX);
    expect(product.variantDetails().setPackage("v-1", null)?.after.parcel).toBeNull();
  });

  it("le même colis renvoyé ne change rien", () => {
    const product = threeTees();
    product.variantDetails().setPackage("v-1", BOX);

    expect(
      product
        .variantDetails()
        .setPackage("v-1", Parcel.of({ ...BOX.dimensions, weightGrams: 180 })),
    ).toBeNull();
    expect(product.variantDetails().setPackage("v-2", null)).toBeNull();
  });

  it("refuse une déclinaison arrêtée, inconnue, ou un produit archivé", () => {
    const product = threeTees();
    product.discontinueVariant("v-2");

    expect(() => product.variantDetails().setPackage("v-2", BOX)).toThrow(VariantDiscontinuedError);
    expect(() => product.variantDetails().setPackage("nope", BOX)).toThrow(VariantNotFoundError);
    product.archive();
    expect(() => product.variantDetails().setPackage("v-1", BOX)).toThrow(ProductArchivedError);
  });
});

describe("Product.setPackages — en lot, tout ou rien", () => {
  it("pose le même colis partout, une révision par déclinaison qui change", () => {
    const product = threeTees();
    product.variantDetails().setPackage("v-3", BIG);

    const revisions = product.variantDetails().setPackages(["v-1", "v-2", "v-3", "v-1"], BIG);

    expect(revisions.map((revision) => revision.after.id)).toEqual(["v-1", "v-2"]);
    expect(product.variants.map((variant) => variant.parcel)).toEqual([BIG, BIG, BIG]);
  });

  it("une déclinaison étrangère ou arrêtée fait tout refuser, avant qu'aucune ne change", () => {
    const product = threeTees();
    product.discontinueVariant("v-3");

    expect(() => product.variantDetails().setPackages(["v-1", "ailleurs"], BOX)).toThrow(
      VariantOfAnotherProductError,
    );
    expect(() => product.variantDetails().setPackages(["v-1", "v-3"], BOX)).toThrow(
      VariantDiscontinuedError,
    );
    expect(product.variants.map((variant) => variant.parcel)).toEqual([null, null, null]);
  });
});

describe("Product.setBarcode", () => {
  it("pose un code-barres, l'efface ; le même renvoyé ne change rien", () => {
    const product = threeTees();

    expect(product.variantDetails().setBarcode("v-1", EAN, null)?.after.gtin).toBe(EAN);
    expect(reloaded(product).variant("v-1").gtin?.value).toBe(EAN.value);
    expect(product.variantDetails().setBarcode("v-1", Gtin.of(EAN.value), null)).toBeNull();
    expect(product.variantDetails().setBarcode("v-1", null, null)?.after.gtin).toBeNull();
  });

  it("refuse un code porté par une autre déclinaison du produit, en la nommant", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-1", EAN, null);

    expect(() => product.variantDetails().setBarcode("v-2", EAN, null)).toThrow(GtinTakenError);
    expect(() => product.variantDetails().setBarcode("v-2", EAN, null)).toThrow(/FS-ABCDEF-M-01/u);
  });

  it("refuse le même article écrit sous une autre longueur (UPC-A et EAN-13)", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-1", Gtin.of("036000291452"), null);

    expect(() =>
      product.variantDetails().setBarcode("v-2", Gtin.of("0036000291452"), null),
    ).toThrow(GtinTakenError);
  });

  it("refuse un code qu'une déclinaison d'un autre produit porte (lu par le port)", () => {
    const product = threeTees();
    const holder = { variantId: "w-9", sku: "FS-MUG-01", productName: "Mug Folie" };

    expect(() => product.variantDetails().setBarcode("v-1", EAN, holder)).toThrow(
      /déclinaison FS-MUG-01 du produit « Mug Folie »/u,
    );
    expect(product.variant("v-1").gtin).toBeNull();
  });

  it("la déclinaison qui porte déjà le code se reconnaît : rejoué, rien ne change", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-1", EAN, null);
    const holder = { variantId: "v-1", sku: "FS-ABCDEF-M-01", productName: "T-shirt Folie" };

    expect(product.variantDetails().setBarcode("v-1", EAN, holder)).toBeNull();
  });

  it("la suppression d'une déclinaison libère son code pour une autre", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-2", EAN, null);
    product.discontinueVariant("v-2");

    expect(() => product.variantDetails().setBarcode("v-3", EAN, null)).toThrow(GtinTakenError);
    product.deleteVariant("v-2");
    expect(product.variantDetails().setBarcode("v-3", EAN, null)?.after.gtin).toBe(EAN);
  });

  it("refuse sur une déclinaison arrêtée", () => {
    const product = threeTees();
    product.discontinueVariant("v-2");

    expect(() => product.variantDetails().setBarcode("v-2", EAN, null)).toThrow(
      VariantDiscontinuedError,
    );
  });
});

describe("Product.setSupplierReference", () => {
  it("pose, remplace, efface ; la même renvoyée ne change rien", () => {
    const product = threeTees();
    const stella = SupplierReference.of("Stanley/Stella", "STTU169");

    expect(
      product.variantDetails().setSupplierReference("v-1", stella)?.after.supplierReference,
    ).toBe(stella);
    expect(
      product
        .variantDetails()
        .setSupplierReference("v-1", SupplierReference.of(" Stanley/Stella", "STTU169")),
    ).toBeNull();
    expect(reloaded(product).variant("v-1").supplierReference?.reference).toBe("STTU169");
    expect(
      product.variantDetails().setSupplierReference("v-1", null)?.after.supplierReference,
    ).toBeNull();
  });
});

describe("Product.setProductionReference", () => {
  it("pose, efface ; coexiste avec une référence fournisseur", () => {
    const product = threeTees();
    product.variantDetails().setSupplierReference("v-1", SupplierReference.of("Façonnier", "F-12"));

    expect(
      product.presentation.setProductionReference(ProductionReference.of("TS-01", "Atelier Nord")),
    ).toBe(true);
    expect(
      product.presentation.setProductionReference(ProductionReference.of("TS-01", "Atelier Nord")),
    ).toBe(false);
    const again = reloaded(product);
    expect(again.presentation.productionReference?.workshop).toBe("Atelier Nord");
    expect(again.variant("v-1").supplierReference?.supplier).toBe("Façonnier");
    expect(product.presentation.setProductionReference(null)).toBe(true);
    expect(product.presentation.setProductionReference(null)).toBe(false);
  });

  it("refuse sur un produit archivé ; un supprimé n'existe plus (404)", () => {
    const product = threeTees();
    product.archive();

    expect(() => product.presentation.setProductionReference(null)).toThrow(ProductArchivedError);
    product.delete();
    expect(() => product.presentation.setProductionReference(null)).toThrow(ProductNotFoundError);
  });
});

describe("Product.delete — libère ses déclinaisons", () => {
  it("supprime avec lui ses déclinaisons non supprimées et rend celles du geste", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-3", EAN, null);
    product.discontinueVariant("v-3");
    product.deleteVariant("v-3");
    product.discontinueVariant("v-2");
    product.archive();

    const released = product.delete();

    expect(released.map((variant) => variant.id)).toEqual(["v-1", "v-2"]);
    expect(product.variants.map((variant) => variant.status)).toEqual([
      "deleted",
      "deleted",
      "deleted",
    ]);
    expect(reloaded(product).variants.every((variant) => variant.status === "deleted")).toBe(true);
  });
});

describe("détails — lots, doublons et rejeu", () => {
  it("un lot qui répète un identifiant ne révise la déclinaison qu'une fois ; un lot vide ne fait rien", () => {
    const product = threeTees();

    expect(
      product
        .variantDetails()
        .setPackages(["v-1", "v-1", "v-1"], BOX)
        .map((r) => r.after.id),
    ).toEqual(["v-1"]);
    expect(product.variantDetails().setPackages([], BOX)).toEqual([]);
  });

  it("un lot rejoué à l'identique ne rend aucune révision (rien à écrire, rien à tracer)", () => {
    const product = threeTees();
    product.variantDetails().setPackages(["v-1", "v-2"], BOX);

    expect(product.variantDetails().setPackages(["v-1", "v-2"], BOX)).toEqual([]);
    expect(product.variantDetails().setPackages(["v-3"], null)).toEqual([]);
  });

  it("un lot qui nomme une déclinaison supprimée refuse tout, comme une inconnue", () => {
    const product = threeTees();
    product.discontinueVariant("v-3");
    product.deleteVariant("v-3");

    expect(() => product.variantDetails().setPackages(["v-1", "v-3"], BOX)).toThrow(
      VariantNotFoundError,
    );
    expect(product.variant("v-1").parcel).toBeNull();
  });

  it("un lot sur un produit archivé est refusé avant tout", () => {
    const product = threeTees();
    product.archive();

    expect(() => product.variantDetails().setPackages(["v-1"], BOX)).toThrow(ProductArchivedError);
  });

  it("une déclinaison arrêtée en fin de lot n'a laissé aucune trace sur les premières", () => {
    const product = threeTees();
    product.discontinueVariant("v-3");
    const before = product.variants.map((variant) => variant.parcel);

    expect(() => product.variantDetails().setPackages(["v-1", "v-2", "v-3"], BOX)).toThrow(
      VariantDiscontinuedError,
    );
    expect(product.variants.map((variant) => variant.parcel)).toEqual(before);
    expect(reloaded(product).variants.map((variant) => variant.parcel)).toEqual(before);
  });

  it("un refus de GTIN ne pose rien, pas même sur la déclinaison visée", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-1", EAN, null);

    expect(() => product.variantDetails().setBarcode("v-2", EAN, null)).toThrow(GtinTakenError);
    expect(product.variant("v-2").gtin).toBeNull();
  });

  it("le code d'une déclinaison arrêtée reste tenu : seule la suppression le libère", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-3", EAN, null);
    product.discontinueVariant("v-3");

    expect(() => product.variantDetails().setBarcode("v-1", EAN, null)).toThrow(
      product.variant("v-3").sku,
    );
  });

  it("un code que personne d'autre ne porte (port vide) se pose ; l'effacer n'interroge rien", () => {
    const product = threeTees();
    const stranger = { variantId: "w-9", sku: "FS-MUG-01", productName: "Mug Folie" };

    expect(product.variantDetails().setBarcode("v-1", EAN, null)?.after.gtin).toBe(EAN);
    // Effacer un code ne peut entrer en conflit avec personne, même si le port répond.
    expect(product.variantDetails().setBarcode("v-1", null, stranger)?.after.gtin).toBeNull();
  });

  it("le sibling du produit est nommé avant le détenteur du catalogue", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-1", EAN, null);
    const stranger = { variantId: "w-9", sku: "FS-MUG-01", productName: "Mug Folie" };

    expect(() => product.variantDetails().setBarcode("v-2", EAN, stranger)).toThrow(
      /FS-ABCDEF-M-01/u,
    );
  });

  it("la même référence fournisseur rognée autrement ne change rien ; un autre fournisseur change", () => {
    const product = threeTees();
    product.variantDetails().setSupplierReference("v-1", SupplierReference.of("Stanley", "ST-1"));

    expect(
      product
        .variantDetails()
        .setSupplierReference("v-1", SupplierReference.of(" Stanley ", " ST-1 ")),
    ).toBeNull();
    expect(
      product.variantDetails().setSupplierReference("v-1", SupplierReference.of("Autre", "ST-1")),
    ).not.toBeNull();
    expect(product.variantDetails().setSupplierReference("v-2", null)).toBeNull();
  });

  it("refuse une référence fournisseur sur une déclinaison arrêtée ou un produit archivé", () => {
    const product = threeTees();
    product.discontinueVariant("v-2");
    const ref = SupplierReference.of("Stanley", "ST-1");

    expect(() => product.variantDetails().setSupplierReference("v-2", ref)).toThrow(
      VariantDiscontinuedError,
    );
    product.archive();
    expect(() => product.variantDetails().setSupplierReference("v-1", ref)).toThrow(
      ProductArchivedError,
    );
  });

  it("la référence de modèle rejouée à l'identique ne change rien", () => {
    const product = threeTees();
    const ref = ProductionReference.of("TS-01", "Atelier");

    expect(product.presentation.setProductionReference(ref)).toBe(true);
    expect(
      product.presentation.setProductionReference(ProductionReference.of(" TS-01 ", " Atelier ")),
    ).toBe(false);
    expect(product.presentation.setProductionReference(null)).toBe(true);
    expect(product.presentation.setProductionReference(null)).toBe(false);
  });
});

describe("withGtin et assertGtinFree — au niveau de la fonction", () => {
  it("réécrire le même article sous une autre longueur est un changement, pas un rejeu", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-1", Gtin.of("036000291452"), null);

    const revised = product.variantDetails().setBarcode("v-1", Gtin.of("0036000291452"), null);

    expect(revised?.after.gtin?.value).toBe("0036000291452");
    expect(withGtin(product.variant("v-1"), Gtin.of("0036000291452"))).toBeNull();
  });

  it("une déclinaison sans code sur laquelle on efface ne change rien", () => {
    expect(withGtin(threeTees().variant("v-1"), null)).toBeNull();
  });

  it("assertGtinFree ne voit pas une déclinaison supprimée dans `live`, même si elle garde son code", () => {
    const product = threeTees();
    product.variantDetails().setBarcode("v-2", EAN, null);
    product.discontinueVariant("v-2");
    product.deleteVariant("v-2");

    expect(() =>
      assertGtinFree(EAN, "v-1", {
        live: product.variants.filter((v) => v.status !== "deleted"),
        productName: "T",
        holder: null,
      }),
    ).not.toThrow();
    // Le code reste écrit sur la ligne supprimée : c'est la base (index partiel) qui l'ignore.
    expect(product.variants.find((variant) => variant.id === "v-2")?.gtin?.value).toBe(EAN.value);
  });
});

describe("Product.delete et releaseAll — cas limites", () => {
  it("un produit sans déclinaison se supprime et ne libère rien", () => {
    const product = tee(["Noir"]);
    product.archive();

    expect(product.delete()).toEqual([]);
  });

  it("refuse un produit non archivé, et ne touche à aucune déclinaison", () => {
    const product = threeTees();

    expect(() => product.delete()).toThrow(ProductNotArchivedError);
    expect(product.variants.map((variant) => variant.status)).toEqual([
      "active",
      "active",
      "active",
    ]);
  });

  it("supprimer deux fois : le second geste dit que le produit n'existe plus", () => {
    const product = threeTees();
    product.archive();
    product.delete();

    expect(() => product.delete()).toThrow(ProductNotFoundError);
  });

  it("un produit relu après suppression ne libère plus rien (releaseAll idempotent)", () => {
    const product = threeTees();
    product.archive();
    product.delete();
    const variants = ProductVariants.none();

    expect(variants.releaseAll()).toEqual([]);
    expect(reloaded(product).variants.every((variant) => variant.status === "deleted")).toBe(true);
  });

  it("rend les déclinaisons dans l'ordre où elles vivent, sans doublon ni déjà supprimée", () => {
    const product = threeTees();
    product.discontinueVariant("v-2");
    product.discontinueVariant("v-3");
    product.deleteVariant("v-3");
    product.archive();

    expect(product.delete().map((variant) => variant.id)).toEqual(["v-1", "v-2"]);
  });
});
