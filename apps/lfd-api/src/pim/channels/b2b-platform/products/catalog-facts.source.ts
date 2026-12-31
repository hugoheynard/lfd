import { Injectable } from "@nestjs/common";

import { readCompletenessRules } from "../../../catalogue/product/domain/services/completeness-rules.js";
import { ActiveSalesContextsReader } from "../../../reference/sales-contexts/domain/ports/active-sales-contexts.reader.js";
import { AllergenCatalogueReader } from "../../../../allergens/channels/choices/allergen-catalogue.reader.js";
import { AllergenNaming } from "../../../catalogue/shared/domain/services/allergen-naming.js";
import { DetachmentLineageReader } from "../../../catalogue/product/domain/ports/detachment-lineage.reader.js";
import type { ProductRecord } from "../../../catalogue/product/domain/ports/product.repository.js";
import { CitedAllergensReader } from "../../../reference/ingredients/domain/ports/cited-allergens.reader.js";
import { PublishedAllergensReader } from "../../../catalogue/product/domain/ports/published-allergens.reader.js";
import { EditorialReader } from "../../../catalogue/product/domain/ports/editorial-reader.js";
import { VariantVisualsReader } from "../../../catalogue/product/domain/ports/variant-visuals.reader.js";
import {
  CatalogFactsReader,
  type CatalogFamilyRecord,
} from "../domain/ports/catalog-facts.reader.js";
import type { CategoryVatPercents } from "../../../catalogue/shared/domain/value-objects/vat-percents.js";
import { effectiveVat } from "../../../catalogue/shared/domain/value-objects/context-vat.js";
import { VatRateRepository } from "../../../reference/vat-rates/domain/ports/vat-rate.repository.js";
import { ProductOptionActivationsReader } from "../../../catalogue/product/domain/ports/product-option-activations.reader.js";
import { OptionGroupOffers } from "../../../reference/product-options/domain/ports/option-group-offers.reader.js";
import type { SyncOptionGroup } from "@lfd/catalog-sync";
import { projectFamilyFact, projectProductFact } from "./catalog-fact-projection.js";
import type { CatalogFamilyFactBody, CatalogProductFactBody } from "./catalog-facts.js";
import { CatalogSnapshots } from "./catalog-snapshots.js";
import { showcaseOf, variantShowcasesOf } from "./showcase.js";
import { variantOptionsOf } from "./variant-options.js";

/**
 * **Relit et projette** les fiches et les familles qu'un fait va décrire.
 *
 * Toutes les lectures passent par des ports qui suivent la transaction
 * ambiante : appelé par l'émetteur APRÈS son verrou, il voit ce que le geste
 * vient d'écrire — fiche, satellites (allergènes, rédactionnel, visuels) et
 * réglages (taux, rapport pro, contextes en service, référentiel d'allergènes),
 * et ce que la composition de chaque fiche cite (`CitedAllergensReader`),
 * et l'union des allergènes du catalogue publié (`PublishedAllergensReader`).
 *
 * Séparé de l'émetteur (SRP) : celui-ci tient l'ordre (verrou, numéro,
 * boîte d'envoi) ; celui-là sait seulement ce qu'une fiche est devenue.
 */
@Injectable()
export class CatalogFactsSource extends CatalogSnapshots {
  constructor(
    private readonly facts: CatalogFactsReader,
    private readonly rates: VatRateRepository,
    private readonly contexts: ActiveSalesContextsReader,
    private readonly allergens: AllergenCatalogueReader,
    private readonly editorials: EditorialReader,
    private readonly variantVisuals: VariantVisualsReader,
    private readonly cited: CitedAllergensReader,
    private readonly published: PublishedAllergensReader,
    private readonly lineage: DetachmentLineageReader,
    private readonly activations: ProductOptionActivationsReader,
    private readonly offers: OptionGroupOffers,
  ) {
    super();
  }

  /** L'instantané de chaque fiche trouvée, par identifiant. */
  async products(ids: readonly string[]): Promise<ReadonlyMap<string, CatalogProductFactBody>> {
    const products = await this.facts.products(ids);
    if (products.length === 0) {
      return new Map();
    }
    const familyIds = [...new Set(products.map((product) => product.categoryId))];
    const [
      families,
      percentOf,
      rules,
      catalogue,
      notes,
      medias,
      ownVisuals,
      cited,
      catalogueUnion,
      origins,
      optionGroups,
    ] = await Promise.all([
      this.facts.families(familyIds),
      this.percentIndex(),
      readCompletenessRules(this.contexts),
      this.allergens.catalogue(),
      this.editorials.findByProducts(ids),
      this.editorials.mediaOfProducts(ids),
      this.variantVisuals.ofProducts(ids),
      this.cited.ofProducts(ids),
      this.published.union(),
      this.originSkus(products),
      this.optionsOf(products),
    ]);
    const familyById = new Map(families.map((family) => [family.id, family]));
    const naming = AllergenNaming.from(catalogue);
    const showcase = showcaseOf(products, notes, medias);
    const variantShowcases = variantShowcasesOf(medias, ownVisuals);
    const bodies = new Map<string, CatalogProductFactBody>();
    for (const product of products) {
      const family = familyById.get(product.categoryId);
      if (family === undefined) {
        // Une clé étrangère tient ce lien en base : une fiche sans famille ne
        // se relit pas, et ne s'invente pas.
        continue;
      }
      bodies.set(
        product.id,
        projectProductFact({
          product,
          family,
          familyPercents: resolve(family.vatByContext, percentOf),
          percents: resolve(effectiveVat(family.vatByContext, product.vatByContext), percentOf),
          rules,
          naming,
          showcase: showcase.get(product.id),
          variantShowcases,
          cited: cited.get(product.id) ?? [],
          catalogueUnion,
          detachedFromSku:
            product.originVariantId == null ? null : (origins.get(product.originVariantId) ?? null),
          variantOrigins: origins,
          optionGroups,
        }),
      );
    }
    return bodies;
  }

  /** L'instantané de chaque famille trouvée, par identifiant. */
  async families(ids: readonly string[]): Promise<ReadonlyMap<string, CatalogFamilyFactBody>> {
    const [families, percentOf] = await Promise.all([
      this.facts.families(ids),
      this.percentIndex(),
    ]);
    return new Map(
      families.map((family: CatalogFamilyRecord) => [
        family.id,
        projectFamilyFact(family, resolve(family.vatByContext, percentOf)),
      ]),
    );
  }

  /**
   * Le SKU de chaque déclinaison d'origine que les fiches citent — celle dont
   * une fiche est née (`originVariantId`), et celle dont chacune de ses
   * déclinaisons copiées garde la trace (`detachedFromVariantId`) : la même,
   * par construction du détachement. Une lecture par origine — rares.
   */
  private async originSkus(
    products: readonly ProductRecord[],
  ): Promise<ReadonlyMap<string, string>> {
    const ids = new Set<string>();
    for (const product of products) {
      if (product.originVariantId != null) {
        ids.add(product.originVariantId);
      }
      for (const variant of product.variants) {
        if (variant.detachedFromVariantId != null) {
          ids.add(variant.detachedFromVariantId);
        }
      }
    }
    const found = await Promise.all(
      [...ids].map(async (variantId) => {
        const origin = await this.lineage.originOf(variantId);
        return origin === null ? [] : [[variantId, origin.variantSku] as const];
      }),
    );
    return new Map(found.flat());
  }

  /** Les groupes d'options de chaque déclinaison (v19) : deux lectures, pour toutes les fiches. */
  private async optionsOf(
    products: readonly ProductRecord[],
  ): Promise<ReadonlyMap<string, readonly SyncOptionGroup[]>> {
    const activations = await this.activations.activeOf(products.map((product) => product.id));
    const groupIds = [
      ...new Set([...activations.values()].flat().map((activation) => activation.groupId)),
    ];
    return variantOptionsOf(products, activations, await this.offers.describe(groupIds));
  }

  private async percentIndex(): Promise<ReadonlyMap<string, number>> {
    const rates = await this.rates.listAll();
    return new Map(rates.map((rate) => [rate.id, rate.percent]));
  }
}

/** Identifiants de taux → pourcentages ; un taux disparu n'a pas d'entrée — jamais inventé. */
function resolve(
  vatByContext: Readonly<Record<string, string>>,
  percentOf: ReadonlyMap<string, number>,
): CategoryVatPercents {
  const percents: Record<string, number> = {};
  for (const [contextKey, rateId] of Object.entries(vatByContext)) {
    const percent = percentOf.get(rateId);
    if (percent !== undefined) {
      percents[contextKey] = percent;
    }
  }
  return percents;
}
