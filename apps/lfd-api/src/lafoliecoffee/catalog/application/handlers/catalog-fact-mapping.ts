import { NO_CATALOG_ORDER_MULTIPLES } from "../../domain/catalog-order-multiples.js";
import type { CatalogFamilyFactBody } from "../../../../pim/channels/b2b-platform/products/catalog-facts.js";
import type { CatalogProductChangedFact } from "../../../../pim/channels/b2b-platform/products/catalog-product-changed.fact.js";
import type { ReceivedCatalogProduct } from "../../domain/catalog-product-facts.js";
import type { ReceivedCatalogFamily } from "../../domain/ports/catalog-family-facts.projection.js";
import type { ReceivedOptionGroups } from "../../domain/ports/catalog-option-groups.projection.js";
import { NO_CATALOG_MIN_QUANTITIES } from "../../domain/catalog-min-quantities.js";
import { pimImageOf } from "../pim-image.js";

/**
 * Le fait d'une fiche, traduit dans les mots de la plateforme.
 *
 * Les déclinaisons deviennent des faits d'articles par la même traduction
 * que l'ingestion d'un instantané (`ingest-catalog.service.ts`, `factsOf`) —
 * aux limites de commande près : ce sont des règles globales, qui voyagent à
 * part (`pim.catalog_rules_changed`, lot 2b) ; le récepteur les descend sur
 * les articles de la fiche après l'écriture (`OrderLimitsRefresher`). D'où
 * l'identifiant de déclinaison, que seul le fait porte.
 */
export function receivedProductOf(fact: CatalogProductChangedFact): ReceivedCatalogProduct {
  const { body } = fact;
  const receivedAt = new Date(fact.emittedAt);
  const { product } = body;
  return {
    productId: fact.productId,
    productSku: product.sku,
    name: product.name,
    categoryId: product.categoryId,
    status: body.status,
    audience: body.audience,
    audienceInherited: body.audienceInherited,
    gaps: body.gaps,
    seq: fact.seq,
    receivedAt,
    items: body.variants.map((variant) => ({
      variantId: variant.id,
      // L'audience de la déclinaison (A6) ; un fait d'avant le champ n'en
      // porte pas, et l'en-tête dit alors ce qu'elle vendait.
      audience: variant.audience ?? body.audience,
      sku: variant.sku,
      productId: product.id,
      productSku: product.sku,
      name: variant.name,
      kind: product.kind,
      categoryId: product.categoryId,
      priceMillicents: variant.priceMillicents,
      weightGrams: variant.weightGrams,
      isDefault: variant.isDefault,
      position: variant.position,
      vatRatePercent: variant.vatRatePercent,
      publicTtcCents: variant.publicTtcCents ?? null,
      proPricePerKgMillicents: variant.proPricePerKgMillicents,
      publicPricePerKgTtcCents: variant.publicPricePerKgTtcCents,
      saleUnit: variant.saleUnit,
      weightMinGrams: variant.weightMinGrams,
      weightStepGrams: variant.weightStepGrams,
      minQuantities: variant.minQuantities ?? NO_CATALOG_MIN_QUANTITIES,
      orderMultiples: variant.orderMultiples ?? NO_CATALOG_ORDER_MULTIPLES,
      publicByContext: variant.publicByContext ?? null,
      allergens: variant.allergens,
      allergenLabels: variant.allergenLabels,
      mayContain: variant.mayContain,
      allergensPrecautionary: variant.allergensPrecautionary,
      allergenTexts: variant.allergenTexts,
      orderTimeLimit: null,
      note: product.note,
      nameTranslations: variant.nameTranslations,
      noteTranslations: product.noteTranslations,
      description: product.description,
      descriptionTranslations: product.descriptionTranslations,
      // Celles de la déclinaison si elle a les siennes, sinon celles de la
      // fiche. Jamais `??` : `null` dit « aucune photo », pas « suit la fiche ».
      image: pimImageOf(variant.image === undefined ? product.image : variant.image),
      thumbnail: pimImageOf(
        variant.thumbnail === undefined ? product.thumbnail : variant.thumbnail,
      ),
      operationOnly: product.operationOnly,
      requiresCold: product.requiresCold,
      // Le nom de la fiche, descendu sur chaque article (fil v16).
      productName: product.name,
      // L7 de `les-declinaisons.md` : la filiation du détachement.
      detachedFromSku: product.detachedFromSku,
      // La trace de la déclinaison d'origine : sur l'article copié seul.
      detachedFromVariantSku: variant.detachedFromVariantSku,
      // Le sur mesure (`le-sur-mesure.md`, V3) : celui de
      // la déclinaison (v18), sinon celui de la fiche (v17), sinon absent — la
      // colonne reste alors intacte. Jamais `false` par défaut.
      customRecipe: variant.customRecipe ?? product.customRecipe,
      receivedAt,
    })),
  };
}

/**
 * La famille d'un fait — la sienne, ou celle qu'une fiche apporte — avec son
 * audience et son archivage (lot 2b).
 */
export function receivedFamilyOf(
  family: CatalogFamilyFactBody,
  receivedAt: Date,
): ReceivedCatalogFamily {
  return {
    audience: family.audience,
    archived: family.archived,
    id: family.id,
    name: family.name,
    nameTranslations: family.nameTranslations,
    slug: family.slug,
    parentId: family.parentId,
    position: family.position,
    vatRatePercent: family.vatRatePercent,
    receivedAt,
  };
}

/**
 * Les groupes d'options de chaque déclinaison du fait (v19,
 * `plan-options-de-commande.md`, § 3.2), toutes clientèles confondues : le
 * filtre de l'audience se fait à la lecture. Un fait d'avant v19 n'en porte
 * pas et se lit sans option.
 */
export function receivedOptionGroupsOf(
  fact: CatalogProductChangedFact,
): readonly ReceivedOptionGroups[] {
  return fact.body.variants.map((variant) => ({
    sku: variant.sku,
    groups: variant.optionGroups.map((group) => ({
      id: group.id,
      name: group.name,
      choices: group.choices.map((choice) => ({
        key: choice.key,
        label: choice.label,
        audience: choice.audience,
      })),
    })),
  }));
}
