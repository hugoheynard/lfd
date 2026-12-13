import type { VariantAxis } from "../../../category/domain/value-objects/category-template.js";
import type { Product } from "../entities/product.js";
import type { Variant } from "../entities/variant.js";
import type { AxisFacts } from "../ports/product-axis-sources.js";
import type { CategoryRequirements } from "../ports/publication-requirements.js";
import { effectiveParcel } from "./effective-parcel.js";
import { hasComposition, missingColourImages } from "./presentation-readiness.js";

/** Un manque qui vise le produit entier. */
export interface ProductGap {
  readonly kind: "no_active_variant" | "composition_missing" | "no_image" | "slug_missing";
  /** La phrase française, lisible sans le code. */
  readonly message: string;
}

/** Un axe que le gabarit exige et que le produit ne déclare pas. */
export interface AxisGap {
  readonly kind: "axis_not_declared";
  readonly axis: VariantAxis;
  readonly message: string;
}

/** Des déclinaisons en vente à qui il manque quelque chose, citées par leur SKU. */
export interface VariantsGap {
  readonly kind: "variants_without_price" | "variants_without_weight";
  readonly skus: readonly string[];
  readonly message: string;
}

/** Des déclinaisons en vente sans valeur pour un axe déclaré. */
export interface AxisValueGap {
  readonly kind: "variants_missing_axis_value";
  readonly axis: VariantAxis;
  readonly skus: readonly string[];
  readonly message: string;
}

/** Des couleurs en vente sans image. */
export interface ColourImagesGap {
  readonly kind: "colours_without_image";
  readonly colours: readonly { readonly id: string; readonly name: string }[];
  readonly message: string;
}

/**
 * **Un manque** qui empêche la mise en ligne (`plan-catalogue.md`, § 5.6) :
 * nommé, avec ce qu'il faut pour le dire et le corriger (les SKU, les
 * couleurs, l'axe concernés), et sa phrase.
 */
export type PublicationGap = ProductGap | AxisGap | VariantsGap | AxisValueGap | ColourImagesGap;

/** Ce qu'une vérification voit : le produit, son gabarit, et ses déclinaisons en vente. */
interface Subject {
  readonly product: Product;
  readonly category: CategoryRequirements;
  readonly axes: AxisFacts;
  readonly active: readonly Variant[];
}

type Check = (subject: Subject) => readonly PublicationGap[];

const AXIS_NOUNS: Readonly<Record<VariantAxis, string>> = {
  size: "taille",
  colour: "couleur",
  format: "format",
};

const AXIS_SOURCES: Readonly<Record<VariantAxis, string>> = {
  size: "déclarez une grille de tailles",
  colour: "déclarez au moins une couleur",
  format: "déclarez au moins un format",
};

/** L'axe est-il déclaré par le produit ? */
const DECLARED: Readonly<Record<VariantAxis, (product: Product) => boolean>> = {
  size: (product) => product.axes.sizeChartId !== null,
  colour: (product) => product.axes.colourIds.length > 0,
  format: (product) => product.axes.declaredFormats.length > 0,
};

/** La valeur d'une déclinaison pour un axe. */
const VALUE: Readonly<Record<VariantAxis, (variant: Variant) => string | null>> = {
  size: (variant) => variant.sizeId,
  colour: (variant) => variant.colourId,
  format: (variant) => variant.formatId,
};

const AXES: readonly VariantAxis[] = ["size", "colour", "format"];

function whole(kind: ProductGap["kind"], message: string): readonly PublicationGap[] {
  return [{ kind, message }];
}

function skusOf(variants: readonly Variant[]): readonly string[] {
  return variants.map((variant) => variant.sku);
}

const activeVariant: Check = ({ active }) =>
  active.length > 0
    ? []
    : whole(
        "no_active_variant",
        "aucune déclinaison en vente : ajoutez-en une, ou réactivez une déclinaison arrêtée",
      );

const prices: Check = ({ active }) => {
  const skus = skusOf(active.filter((variant) => variant.priceCents === null));
  return skus.length === 0
    ? []
    : [
        {
          kind: "variants_without_price",
          skus,
          message: `déclinaisons sans prix (${skus.join(", ")}) : posez leur prix, ou arrêtez-les`,
        },
      ];
};

const requiredAxes: Check = ({ product, category }) =>
  category.requiredAxes
    .filter((axis) => !DECLARED[axis](product))
    .map((axis) => ({
      kind: "axis_not_declared",
      axis,
      message: `la catégorie « ${category.name} » exige un axe ${AXIS_NOUNS[axis]} : ${AXIS_SOURCES[axis]}`,
    }));

/**
 * Chaque axe DÉCLARÉ, exigé ou non : un mug né sans axe qui reçoit des
 * couleurs garde sa déclinaison nue, et elle bloque tant qu'elle n'est pas
 * arrêtée (§ 5.4).
 */
const axisValues: Check = ({ product, active }) =>
  AXES.filter((axis) => DECLARED[axis](product)).flatMap((axis) => {
    const skus = skusOf(active.filter((variant) => VALUE[axis](variant) === null));
    return skus.length === 0
      ? []
      : [
          {
            kind: "variants_missing_axis_value",
            axis,
            skus,
            message: `déclinaisons sans ${AXIS_NOUNS[axis]} (${skus.join(", ")}) : arrêtez-les, puis générez les combinaisons qui manquent`,
          } satisfies AxisValueGap,
        ];
  });

const composition: Check = ({ product, category }) =>
  !category.requiresComposition || hasComposition(product)
    ? []
    : whole(
        "composition_missing",
        `la catégorie « ${category.name} » exige une composition : remplissez la fiche textile`,
      );

const weights: Check = ({ active, category }) => {
  const skus = skusOf(
    active.filter((variant) => effectiveParcel(variant, category.defaultParcel) === null),
  );
  return skus.length === 0
    ? []
    : [
        {
          kind: "variants_without_weight",
          skus,
          message: `déclinaisons sans poids (${skus.join(", ")}) : posez leur colis, ou un colis par défaut sur la catégorie « ${category.name} »`,
        },
      ];
};

const images: Check = ({ product }) => {
  const { galleries } = product.presentation;
  const shown =
    galleries.general.length +
    product.axes.colourIds.reduce((sum, colourId) => sum + galleries.colour(colourId).length, 0);
  return shown > 0 ? [] : whole("no_image", "aucune image : ajoutez-en au moins une à la galerie");
};

const colourImages: Check = ({ product, axes }) => {
  const colours = missingColourImages(product).map((id) => ({
    id,
    name: axes.colours.find((colour) => colour.id === id)?.name ?? id,
  }));
  return colours.length === 0
    ? []
    : [
        {
          kind: "colours_without_image",
          colours,
          message: `couleurs en vente sans image (${colours.map((colour) => colour.name).join(", ")}) : ajoutez au moins une image à chacune`,
        },
      ];
};

const slug: Check = ({ product }) =>
  product.address.slug !== null
    ? []
    : whole("slug_missing", "aucune adresse de page : choisissez-en une");

/** Les vérifications, dans l'ordre où l'écran les dit ; une règle de plus est une entrée de plus. */
const CHECKS: readonly Check[] = [
  activeVariant,
  prices,
  requiredAxes,
  axisValues,
  composition,
  weights,
  images,
  colourImages,
  slug,
];

/**
 * **La règle de publication** (`plan-catalogue.md`, § 5.6) : ce qui manque au
 * produit pour être en ligne, confronté au gabarit de sa catégorie. Une
 * liste, pas un booléen : l'écran dit chaque manque, et le refus les énumère.
 * Vide : le produit est publiable.
 *
 * Seules les déclinaisons **actives** comptent : une arrêtée ne se vend pas,
 * et n'a donc ni prix, ni valeur d'axe, ni poids à fournir.
 */
export function publicationGaps(
  product: Product,
  category: CategoryRequirements,
  axes: AxisFacts,
): PublicationGap[] {
  const active = product.variants.filter((variant) => variant.status === "active");
  const subject: Subject = { product, category, axes, active };
  return CHECKS.flatMap((check) => check(subject));
}

/** Ce qu'un manque cite : les SKU, ou les couleurs ; rien pour un manque du produit entier. */
function subjectsOf(gap: PublicationGap): readonly string[] {
  if ("skus" in gap) {
    return gap.skus;
  }
  return "colours" in gap ? gap.colours.map((colour) => colour.id) : [];
}

function sameGap(a: PublicationGap, b: PublicationGap): boolean {
  const axisOf = (gap: PublicationGap) => ("axis" in gap ? gap.axis : null);
  return a.kind === b.kind && axisOf(a) === axisOf(b);
}

/**
 * **Ce qu'un geste a cassé** sur un produit en ligne : les manques d'après
 * qui n'existaient pas avant, ou qui citent un SKU ou une couleur de plus.
 *
 * Un manque qui existait déjà ne bloque pas : le gabarit de la catégorie a pu
 * changer après la publication sans la défaire (§ 5.3), et le produit doit
 * rester modifiable — c'est la prochaine publication qui l'exigera.
 */
export function brokenGaps(
  before: readonly PublicationGap[],
  after: readonly PublicationGap[],
): PublicationGap[] {
  return after.filter((gap) => {
    const earlier = before.find((candidate) => sameGap(candidate, gap));
    if (earlier === undefined) {
      return true;
    }
    const known = new Set(subjectsOf(earlier));
    return subjectsOf(gap).some((subject) => !known.has(subject));
  });
}
