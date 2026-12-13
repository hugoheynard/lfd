import { Parcel } from "../../../../shared/domain/parcel.js";
import type {
  CategoryRequirements,
  PublicationFacts,
} from "../../ports/publication-requirements.js";
import { CareInstructions } from "../../value-objects/care-instructions.js";
import { Composition } from "../../value-objects/composition.js";
import type { Product } from "../product.js";
import { AT, colourIds, draft, facts, idsFrom, sizeIds, tee, TEES } from "./product-fixtures.js";

export const FRONT = "https://media.test/face.webp";
export const BLACK_FRONT = "https://media.test/noir.webp";
export const GREEN_FRONT = "https://media.test/vert.webp";

/** Le gabarit « Textile » : taille et couleur, une composition, un colis par défaut. */
export const TEXTILE: CategoryRequirements = {
  id: TEES.id,
  name: "T-shirts",
  requiredAxes: ["size", "colour"],
  requiresComposition: true,
  defaultParcel: Parcel.of({ lengthMm: 300, widthMm: 200, heightMm: 20, weightGrams: 180 }),
};

/** Le gabarit « Goodies » : rien d'exigé, pas de colis par défaut. */
export const GOODIES: CategoryRequirements = {
  id: TEES.id,
  name: "Goodies",
  requiredAxes: [],
  requiresComposition: false,
  defaultParcel: null,
};

export function rules(category: CategoryRequirements = TEXTILE): PublicationFacts {
  return { category, axes: facts() };
}

export const COTTON = Composition.of([{ fibre: "cotton", percent: 100 }]);

/**
 * Un t-shirt publiable sous le gabarit Textile : S et M en Noir et Vert, à
 * 25 €, une image générale et une par couleur, sa composition, son adresse.
 */
export function readyTee(): Product {
  const product = tee(["Noir", "Vert"]);
  product.generateVariants(
    {
      sizeIds: sizeIds("S", "M"),
      colourIds: colourIds("Noir", "Vert"),
      formatIds: [],
      priceCents: 2500,
      facts: facts(),
      at: AT,
    },
    idsFrom(),
  );
  product.presentation.setGallery([FRONT]);
  product.presentation.setColourMedia("colour-Noir", [BLACK_FRONT], "Noir");
  product.presentation.setColourMedia("colour-Vert", [GREEN_FRONT], "Vert");
  product.presentation.setGarment({
    composition: COTTON,
    care: CareInstructions.NONE,
    traceability: null,
  });
  product.address.changeSlug("t-shirt-folie");
  return product;
}

/** Un mug publiable sous le gabarit Goodies : sa déclinaison unique, un prix, un colis, une image, une adresse. */
export function readyMug(): Product {
  const product = draft("prod-mug", "FS-MUG001");
  product.changePrice("v-default", 1200, AT);
  product
    .variantDetails()
    .setPackage(
      "v-default",
      Parcel.of({ lengthMm: 120, widthMm: 120, heightMm: 110, weightGrams: 400 }),
    );
  product.presentation.setGallery([FRONT]);
  product.address.changeSlug("mug-folie");
  return product;
}

/** Le SKU d'une déclinaison, par sa taille et sa couleur. */
export function skuOf(product: Product, size: string, colour: string): string {
  const variant = product.variants.find(
    (candidate) => candidate.sizeId === `size-${size}` && candidate.colourId === `colour-${colour}`,
  );
  return variant?.sku ?? "";
}

export function idOf(product: Product, size: string, colour: string): string {
  const variant = product.variants.find(
    (candidate) => candidate.sizeId === `size-${size}` && candidate.colourId === `colour-${colour}`,
  );
  return variant?.id ?? "";
}
