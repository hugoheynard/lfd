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
import {
  addressOf,
  addressSnapshot,
  newAddress,
  ProductAddress,
  type AddressState,
} from "./product-address.js";
import { ProductAxes, type AxesDeclaration } from "./product-axes.js";
import { assertCategoryActive, ProductLifecycle } from "./product-lifecycle.js";
import type { ProductSnapshot, ProductStatus } from "./product-snapshot.js";
import {
  emptyPresentation,
  presentationOf,
  ProductPresentation,
  type PresentationState,
} from "./product-presentation.js";
import { ProductPlacement, type PlacementState } from "./product-placement.js";
import { ProductPublication } from "./product-publication.js";
import { ProductVariants } from "./product-variants.js";
import type { Variant } from "./variant.js";
import type { VariantPriceChanged } from "./variant-changes.js";
import { VariantDetails } from "./variant-details.js";

const NAME_FIELD = "nom du produit";

/**
 * **Un produit** du catalogue, ses déclinaisons comprises (`plan-catalogue.md`,
 * § 5.4) : les règles qui comptent portent sur leur ensemble — une
 * combinaison n'est tenue qu'une fois, la déclinaison par défaut ne s'arrête
 * pas, retirer un axe porté est refusé.
 *
 * Il ne voit ni sa catégorie ni le référentiel : leur état lui est APPORTÉ
 * par des ports de lecture, et c'est lui qui décide. Un produit en ligne se
 * modifie sous la règle de publication (`publication.assertKept`) ; un
 * archivé refuse toute modification sauf la restauration ; un supprimé
 * n'existe plus pour aucun geste (404). Aucune ligne n'est détruite.
 */
export class Product {
  private constructor(
    readonly id: string,
    readonly code: string,
    private currentName: LocalizedText,
    private readonly placementState: PlacementState,
    private readonly lifecycle: ProductLifecycle,
    private currentAxes: ProductAxes,
    private readonly variantSet: ProductVariants,
    private readonly presentationState: PresentationState,
    private readonly addressState: AddressState,
  ) {}

  /**
   * Un brouillon. **Avec au moins un axe**, il naît sans déclinaison : on
   * génère ensuite la grille, et la première créée devient la défaut. **Sans
   * axe**, il naît avec sa déclinaison unique, la défaut — c'est elle qui
   * porte le SKU et le prix (§ 5.4). Sans prix : il est exigé à la
   * publication (§ 5.6), pas au brouillon.
   *
   * @throws {InvalidLocalizedTextError} un nom sans français.
   * @throws {InvalidSlugError} une adresse donnée hors de la forme ; elle est facultative.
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
      { categoryId: input.category.id },
      new ProductLifecycle(input.id, "draft"),
      axes ?? ProductAxes.NONE,
      variants,
      emptyPresentation(),
      newAddress(input.slug ?? null),
    );
  }

  /** Relit un produit rangé. */
  static rehydrate(snapshot: ProductSnapshot): Product {
    return new Product(
      snapshot.id,
      snapshot.code,
      snapshot.name,
      { categoryId: snapshot.categoryId },
      new ProductLifecycle(snapshot.id, snapshot.status),
      ProductAxes.rehydrate(snapshot.sizeChartId, snapshot.colourIds, snapshot.formats),
      new ProductVariants(snapshot.variants, snapshot.defaultVariantId),
      presentationOf(snapshot),
      addressOf(snapshot),
    );
  }

  get name(): LocalizedText {
    return this.currentName;
  }
  get categoryId(): string {
    return this.placementState.categoryId;
  }
  get status(): ProductStatus {
    return this.lifecycle.status;
  }
  get axes(): ProductAxes {
    return this.currentAxes;
  }
  /** Référence de modèle, fiche textile, coupe, galeries : le délégué, dont chaque geste vérifie l'état. */
  get presentation(): ProductPresentation {
    return new ProductPresentation(this.presentationState, this);
  }
  /** Sa catégorie : la ranger ailleurs. */
  get placement(): ProductPlacement {
    return new ProductPlacement(this.placementState, this);
  }
  /** L'adresse de sa page et ses textes pour les moteurs de recherche. */
  get address(): ProductAddress {
    return new ProductAddress(this.addressState, this);
  }
  /** La règle de publication, publier, dépublier. */
  get publication(): ProductPublication {
    return new ProductPublication(this, this.lifecycle);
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
   * Déclare les axes : une grille ou aucune, des couleurs, des formats.
   *
   * @throws {AxisValueInUseError} une valeur retirée est portée par une déclinaison non supprimée.
   * @throws {AxisSourceNotActiveError | AxisSourceNotFoundError} une grille ou une couleur ajoutée hors service.
   * @returns `false` si rien ne change.
   */
  declareAxes(declaration: AxesDeclaration): boolean {
    this.assertEditable();
    this.presentation.assertChartChange(declaration.sizeChart?.id ?? null);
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

  /** @throws {ProductPublishedError} un produit en ligne se dépublie d'abord. @returns `false` s'il l'était déjà. */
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
      categoryId: this.placementState.categoryId,
      status: this.lifecycle.status,
      sizeChartId: this.currentAxes.sizeChartId,
      colourIds: this.currentAxes.colourIds,
      formats: this.currentAxes.formats,
      variants: this.variantSet.all,
      defaultVariantId: this.variantSet.defaultId,
      priceChanges: this.variantSet.recordedPriceChanges,
      ...this.presentationState,
      ...addressSnapshot(this.addressState),
    };
  }

  private editable(): ProductVariants {
    this.assertEditable();
    return this.variantSet;
  }

  /** Brouillon ou en ligne : un archivé se restaure d'abord, un supprimé n'existe plus. */
  assertEditable(): void {
    this.lifecycle.assertEditable(this.currentName.fr);
  }
}
