import {
  localizedText,
  sameLocalized,
  type LocalizedInput,
  type LocalizedText,
} from "../../../shared/domain/localized-text.js";
import { SingleCombinationExpectedError } from "../errors/variant-errors.js";
import type { ProductCategoryFacts } from "../ports/product-categories.js";
import { combinationsOf } from "../services/axis-values.js";
import type { DraftProductInput, VariantsRequest } from "./product-inputs.js";
import { ProductAxes, type AxesDeclaration } from "./product-axes.js";
import { assertCategoryActive, ProductLifecycle } from "./product-lifecycle.js";
import type { ProductSnapshot, ProductStatus } from "./product-snapshot.js";
import { ProductVariants } from "./product-variants.js";
import type { ProductionReference } from "../value-objects/references.js";
import type { Variant } from "./variant.js";
import type { VariantPriceChanged } from "./variant-changes.js";
import { same, VariantDetails } from "./variant-details.js";

const NAME_FIELD = "nom du produit";

/**
 * **Un produit** du catalogue, ses déclinaisons comprises (`plan-catalogue.md`,
 * § 5.4) : les règles qui comptent portent sur leur ensemble — une
 * combinaison n'est tenue qu'une fois, la déclinaison par défaut ne s'arrête
 * pas, retirer un axe porté est refusé.
 *
 * Il ne voit ni sa catégorie ni le référentiel : leur état lui est APPORTÉ
 * par des ports de lecture, et c'est lui qui décide. Un produit archivé
 * refuse toute modification sauf la restauration ; un supprimé n'existe plus
 * pour aucun geste (404). Aucune ligne n'est détruite.
 */
export class Product {
  private constructor(
    readonly id: string,
    readonly code: string,
    private currentName: LocalizedText,
    private currentCategoryId: string,
    private readonly lifecycle: ProductLifecycle,
    private currentAxes: ProductAxes,
    private readonly variantSet: ProductVariants,
    private currentProductionReference: ProductionReference | null,
  ) {}

  /**
   * Un brouillon. **Avec au moins un axe**, il naît sans déclinaison : on
   * génère ensuite la grille, et la première créée devient la défaut. **Sans
   * axe**, il naît avec sa déclinaison unique, la défaut — c'est elle qui
   * porte le SKU et le prix (§ 5.4). Sans prix : il est exigé à la
   * publication (§ 5.6), pas au brouillon.
   *
   * @throws {InvalidLocalizedTextError} un nom sans français.
   * @throws {ProductCategoryNotActiveError} une catégorie archivée ou supprimée.
   * @throws les refus de `declareAxes` pour les axes donnés.
   */
  static draft(input: DraftProductInput): Product {
    const name = localizedText(NAME_FIELD, input.name);
    assertCategoryActive(input.category);
    const axes = input.axes === null ? null : ProductAxes.NONE.redeclare(input.axes, []);
    const variants =
      axes === null
        ? ProductVariants.single(input.defaultVariantId, input.code, input.at)
        : ProductVariants.none();
    return new Product(
      input.id,
      input.code,
      name,
      input.category.id,
      new ProductLifecycle(input.id, "draft"),
      axes ?? ProductAxes.NONE,
      variants,
      null,
    );
  }

  /** Relit un produit rangé. */
  static rehydrate(snapshot: ProductSnapshot): Product {
    return new Product(
      snapshot.id,
      snapshot.code,
      snapshot.name,
      snapshot.categoryId,
      new ProductLifecycle(snapshot.id, snapshot.status),
      ProductAxes.rehydrate(snapshot.sizeChartId, snapshot.colourIds, snapshot.formats),
      new ProductVariants(snapshot.variants, snapshot.defaultVariantId),
      snapshot.productionReference,
    );
  }

  get name(): LocalizedText {
    return this.currentName;
  }
  get categoryId(): string {
    return this.currentCategoryId;
  }
  get status(): ProductStatus {
    return this.lifecycle.status;
  }
  get axes(): ProductAxes {
    return this.currentAxes;
  }
  get productionReference(): ProductionReference | null {
    return this.currentProductionReference;
  }

  /** Toutes ses déclinaisons, supprimées comprises. */
  get variants(): readonly Variant[] {
    return this.variantSet.all;
  }

  /** `null` tant qu'aucune déclinaison n'a été créée. */
  get defaultVariantId(): string | null {
    return this.variantSet.defaultId;
  }

  /** @throws {VariantNotFoundError} */
  variant(id: string): Variant {
    return this.variantSet.get(id);
  }

  /** @returns `false` si le nom est déjà celui-là. */
  rename(name: LocalizedInput): boolean {
    this.assertEditable();
    const next = localizedText(NAME_FIELD, name);
    if (sameLocalized(next, this.currentName)) {
      return false;
    }
    this.currentName = next;
    return true;
  }

  /**
   * Range le produit dans une autre catégorie.
   *
   * @throws {ProductCategoryNotActiveError} une catégorie archivée ou supprimée.
   * @returns `false` s'il y est déjà.
   */
  moveToCategory(category: ProductCategoryFacts): boolean {
    this.assertEditable();
    if (category.id === this.currentCategoryId) {
      return false;
    }
    assertCategoryActive(category);
    this.currentCategoryId = category.id;
    return true;
  }

  /**
   * Déclare les axes : une grille ou aucune, des couleurs, des formats.
   *
   * @throws {AxisValueInUseError} une valeur retirée est portée par une déclinaison non supprimée.
   * @throws {AxisSourceNotActiveError | AxisSourceNotFoundError} une grille ou une couleur ajoutée hors service.
   * @returns `false` si rien ne change.
   */
  declareAxes(declaration: AxesDeclaration): boolean {
    this.assertEditable();
    const next = this.currentAxes.redeclare(declaration, this.variantSet.live);
    if (next === null) {
      return false;
    }
    this.currentAxes = next;
    return true;
  }

  /**
   * Une déclinaison, une valeur par axe déclaré.
   *
   * @throws {CombinationTakenError} et les refus de valeur d'axe (`combinationsOf`).
   */
  addVariant(id: string, request: VariantsRequest): Variant {
    this.assertEditable();
    const [combination, ...others] = combinationsOf(this.currentAxes, request.facts, request);
    if (combination === undefined || others.length > 0) {
      throw new SingleCombinationExpectedError();
    }
    return this.variantSet.add({
      id,
      productCode: this.code,
      combination,
      priceCents: request.priceCents,
      at: request.at,
    });
  }

  /**
   * **Génère la grille** (§ 5.4) : le produit cartésien des valeurs demandées,
   * en ne créant que les combinaisons absentes. Rejouer le geste ne crée rien ;
   * le rejouer avec une couleur de plus ne crée que ses combinaisons.
   *
   * @param newId frappe l'identifiant de chaque déclinaison créée.
   * @returns les déclinaisons créées, dans l'ordre taille, couleur, format.
   */
  generateVariants(request: VariantsRequest, newId: () => string): Variant[] {
    this.assertEditable();
    const combinations = combinationsOf(this.currentAxes, request.facts, request);
    return this.variantSet.generate(combinations, {
      newId,
      productCode: this.code,
      priceCents: request.priceCents,
      at: request.at,
    });
  }

  // Les gestes sur une déclinaison : le produit vérifie son propre état,
  // l'ensemble des déclinaisons tient ses règles (`ProductVariants`).

  setDefaultVariant(id: string): boolean {
    return this.editable().setDefault(id);
  }

  discontinueVariant(id: string): Variant | null {
    return this.editable().discontinue(id);
  }

  reactivateVariant(id: string): Variant | null {
    return this.editable().reactivate(id);
  }

  deleteVariant(id: string): Variant {
    return this.editable().delete(id);
  }

  changePrice(id: string, cents: number, at: Date): VariantPriceChanged | null {
    return this.editable().changePrice(id, cents, at);
  }

  /** Un seul geste, un changement par déclinaison dont le prix bouge. */
  changePrices(ids: readonly string[], cents: number, at: Date): VariantPriceChanged[] {
    return this.editable().changePrices(ids, cents, at, this.currentName.fr);
  }

  /** Les gestes de détail d'une déclinaison : colis, code-barres, référence fournisseur. */
  variantDetails(): VariantDetails {
    return new VariantDetails(this.editable(), this.currentName.fr);
  }

  /** @returns `false` si c'est déjà la sienne ; `null` efface. */
  setProductionReference(reference: ProductionReference | null): boolean {
    this.assertEditable();
    if (same(this.currentProductionReference, reference)) {
      return false;
    }
    this.currentProductionReference = reference;
    return true;
  }

  /** @returns `false` s'il l'était déjà. */
  archive(): boolean {
    return this.lifecycle.archive(this.currentName.fr);
  }

  /** @throws {ProductCategoryNotActiveError} sa catégorie est archivée ou supprimée. */
  restore(category: ProductCategoryFacts): boolean {
    return this.lifecycle.restore(category);
  }

  /**
   * Ses déclinaisons non supprimées le sont avec lui : leurs combinaisons et
   * leurs codes-barres sont libérés (§ 5.7).
   *
   * @throws {ProductNotArchivedError} un produit vivant : il s'archive d'abord.
   * @returns les déclinaisons supprimées par ce geste.
   */
  delete(): Variant[] {
    this.lifecycle.delete(this.currentName.fr);
    return this.variantSet.releaseAll();
  }

  toPersistence(): ProductSnapshot {
    return {
      id: this.id,
      code: this.code,
      name: this.currentName,
      categoryId: this.currentCategoryId,
      status: this.lifecycle.status,
      sizeChartId: this.currentAxes.sizeChartId,
      colourIds: this.currentAxes.colourIds,
      formats: this.currentAxes.formats,
      variants: this.variantSet.all,
      defaultVariantId: this.variantSet.defaultId,
      priceChanges: this.variantSet.recordedPriceChanges,
      productionReference: this.currentProductionReference,
    };
  }

  private editable(): ProductVariants {
    this.assertEditable();
    return this.variantSet;
  }

  private assertEditable(): void {
    this.lifecycle.assertEditable(this.currentName.fr);
  }
}
