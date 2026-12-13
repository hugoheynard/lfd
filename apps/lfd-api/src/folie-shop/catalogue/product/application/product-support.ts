import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import type { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import type { Journal } from "../../../../platform/journal/journal.js";
import type { JournalFact } from "../../../../platform/journal/journal-fact.js";
import type { CategoryTreeLock } from "../../category/domain/ports/category-tree-lock.js";
import type { Product } from "../domain/entities/product.js";
import type { Variant } from "../domain/entities/variant.js";
import {
  ProductCategoryNotFoundError,
  ProductNotFoundError,
} from "../domain/errors/product-errors.js";
import type { AxisFacts, ProductAxisSources } from "../domain/ports/product-axis-sources.js";
import type {
  ProductCategories,
  ProductCategoryFacts,
} from "../domain/ports/product-categories.js";
import type { ProductRepository } from "../domain/ports/product.repository.js";
import { PRODUCT_SUBJECT, VARIANT_SUBJECT } from "../domain/product-facts.js";
import type { PublicationCheck } from "./publication-support.js";

/** Les ports qu'un geste du produit traverse pour écrire. */
export interface ProductWriting {
  readonly products: ProductRepository;
  readonly journal: Journal;
  readonly uow: UnitOfWork;
  /** La règle de publication, qui garde un produit en ligne. */
  readonly publication: PublicationCheck;
}

/** Le produit, ou 404 — un produit supprimé n'existe plus pour aucun geste. */
export async function requireProduct(products: ProductRepository, id: string): Promise<Product> {
  const product = await products.load(id);
  if (product === null || product.status === "deleted") {
    throw new ProductNotFoundError(id);
  }
  return product;
}

/**
 * La catégorie désignée, telle quelle : une catégorie archivée ou supprimée
 * est rendue, c'est le produit qui la refuse.
 *
 * @throws {ProductCategoryNotFoundError} l'identifiant ne désigne aucune catégorie.
 */
export async function requireCategory(
  categories: ProductCategories,
  id: string,
): Promise<ProductCategoryFacts> {
  const category = await categories.placementOf(id);
  if (category === null) {
    throw new ProductCategoryNotFoundError(id);
  }
  return category;
}

/**
 * Un geste du produit dans UNE transaction, ouverte AVANT de charger : le
 * chargement verrouille la ligne du produit (`ProductRepository.load`), et le
 * geste suivant sur le même produit attend celui-ci.
 *
 * `work` mute l'agrégat et rend les faits à écrire ; aucun fait, rien
 * d'écrit. Sinon le produit s'enregistre, puis les faits, dans la même
 * transaction : une panne du journal annule le geste (§ 6.1).
 *
 * **Un produit en ligne se modifie sous la règle de publication** (§ 5.6) :
 * c'est ici, le chemin de tous les gestes, que ses manques sont relevés
 * avant `work` et que l'agrégat refuse ensuite ce que le geste a cassé
 * (`publication.assertKept`). Un geste neuf n'a rien à faire pour en
 * profiter ; un geste qui écrirait le produit sans passer par ici y
 * échapperait.
 */
export function changeProduct<T>(
  writing: ProductWriting,
  id: string,
  work: (product: Product) => Promise<Change<T>> | Change<T>,
): Promise<T> {
  return writing.uow.run(async () => {
    const product = await requireProduct(writing.products, id);
    const before = await writing.publication.gapsIfPublished(product);
    const change = await work(product);
    if (change.facts.length > 0) {
      if (before !== null) {
        product.publication.assertKept(before, await writing.publication.factsFor(product));
      }
      await writing.products.save(product);
      await writing.journal.appendAll(change.facts);
    }
    return change.result;
  });
}

/** Ce qu'un geste rend : les faits à écrire (vide : rien n'a changé), et sa réponse. */
export interface Change<T> {
  readonly facts: readonly JournalFact[];
  readonly result: T;
}

/** Aucune réponse : la forme d'un geste qui ne rend rien. */
export function changed(facts: readonly JournalFact[]): Change<void> {
  return { facts, result: undefined };
}

/**
 * Un geste qui pose ou change la catégorie d'un produit, sous le verrou de
 * l'arbre des catégories, pris EN PREMIER dans la transaction : personne
 * n'archive la catégorie entre la lecture de son état et l'écriture du
 * produit (le pendant de `ArchiveCategoryHandler`, qui compte les produits
 * sous le même verrou).
 */
export function underCategoryLock<T>(
  uow: UnitOfWork,
  lock: CategoryTreeLock,
  work: () => Promise<T>,
): Promise<T> {
  return uow.run(async () => {
    await lock.acquire();
    return work();
  });
}

/** Le fait d'un produit : son nom et sa catégorie, plus ce que le geste dit. */
export function productFact(
  product: Product,
  type: JournalFactType,
  details: Record<string, unknown> = {},
): JournalFact {
  return {
    type,
    subjectType: PRODUCT_SUBJECT,
    subjectId: product.id,
    payload: { subjectLabel: product.name.fr, categoryId: product.categoryId, ...details },
  };
}

/**
 * Ce qu'un fait de déclinaison dit de ses valeurs d'axe en clair : le code
 * de chaque taille, le nom français de chaque couleur. Figés à l'écriture,
 * à côté des identifiants : un renommage ultérieur ne réécrit pas le passé.
 */
export interface AxisLabels {
  readonly sizeCodes: ReadonlyMap<string, string>;
  readonly colourNames: ReadonlyMap<string, string>;
}

/** Aucun libellé : un produit sans axe. */
export const NO_AXIS_LABELS: AxisLabels = { sizeCodes: new Map(), colourNames: new Map() };

export function axisLabelsOf(facts: AxisFacts): AxisLabels {
  return {
    sizeCodes: new Map((facts.sizeChart?.sizes ?? []).map((size) => [size.id, size.code])),
    colourNames: new Map(facts.colours.map((colour) => [colour.id, colour.name])),
  };
}

/**
 * Le fait d'une déclinaison, riche de ce que ses lecteurs voudront (§ 6) :
 * ses identifiants d'axe ET leurs libellés français du moment.
 */
export function variantFact(
  product: Product,
  variant: Variant,
  labels: AxisLabels,
  type: JournalFactType,
  details: Record<string, unknown> = {},
): JournalFact {
  const label = (map: ReadonlyMap<string, string>, id: string | null) =>
    id === null ? null : (map.get(id) ?? null);
  const format = product.axes.formats.find((candidate) => candidate.id === variant.formatId);
  return {
    type,
    subjectType: VARIANT_SUBJECT,
    subjectId: variant.id,
    payload: {
      subjectLabel: variant.sku,
      productId: product.id,
      product: product.name.fr,
      categoryId: product.categoryId,
      sizeId: variant.sizeId,
      colourId: variant.colourId,
      formatId: variant.formatId,
      sizeCode: label(labels.sizeCodes, variant.sizeId),
      colour: label(labels.colourNames, variant.colourId),
      format: format?.label.fr ?? null,
      priceCents: variant.priceCents,
      ...details,
    },
  };
}

/**
 * Ce que le référentiel sait des axes du produit : sa grille, et les couleurs
 * de son axe, de ses déclinaisons et celles que le geste cite (une couleur
 * citée hors de l'axe est refusée par le produit, avec son nom).
 */
export async function axisFactsOf(
  sources: ProductAxisSources,
  product: Product,
  citedColourIds: readonly string[] = [],
): Promise<AxisFacts> {
  const chartId = product.axes.sizeChartId;
  const carried = product.variants.flatMap((variant) =>
    variant.colourId === null ? [] : [variant.colourId],
  );
  const colourIds = [...new Set([...product.axes.colourIds, ...carried, ...citedColourIds])];
  return {
    sizeChart: chartId === null ? null : await sources.sizeChart(chartId),
    colours: colourIds.length === 0 ? [] : await sources.colours(colourIds),
  };
}

/** Les libellés d'axe du produit, lus au référentiel au moment du geste. */
export async function axisLabelsFor(
  sources: ProductAxisSources,
  product: Product,
): Promise<AxisLabels> {
  return axisLabelsOf(await axisFactsOf(sources, product));
}
