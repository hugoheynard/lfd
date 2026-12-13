import {
  CombinationTakenError,
  DefaultVariantDiscontinueError,
  VariantDiscontinuedError,
  VariantNotDiscontinuedError,
  VariantNotFoundError,
  VariantOfAnotherProductError,
} from "../errors/variant-errors.js";
import type { ResolvedCombination } from "../services/axis-values.js";
import type { PriceChange } from "../services/lowest-price.js";
import { variantSku } from "../services/sku.js";
import { priceCents } from "../value-objects/price.js";
import { combinationKey, NO_DETAILS, type Variant } from "./variant.js";
import type {
  NewVariant,
  VariantBatch,
  VariantPriceChanged,
  VariantRevision,
} from "./variant-changes.js";

/**
 * **Les déclinaisons d'un produit** et leurs règles d'ensemble
 * (`plan-catalogue.md`, § 5.4, § 5.7) : une combinaison n'est portée que par
 * une déclinaison non supprimée ; la déclinaison par défaut est unique par
 * construction (`defaultId`) et toujours active ; chaque prix posé s'inscrit
 * dans l'historique.
 *
 * Interne au produit : seul `Product` la mute, après avoir vérifié son propre
 * état. Elle connaît la racine des SKU et l'instant du geste par ses appelants.
 */
export class ProductVariants {
  private readonly priceChanges: PriceChange[] = [];

  constructor(
    private list: readonly Variant[],
    private currentDefaultId: string | null,
  ) {}

  /** Aucune déclinaison : un produit né avec ses axes, avant la génération. */
  static none(): ProductVariants {
    return new ProductVariants([], null);
  }

  /** Une seule déclinaison, sans axe ni prix : celle d'un produit neuf, et son défaut. */
  static single(id: string, productCode: string, at: Date): ProductVariants {
    const variants = ProductVariants.none();
    variants.add({
      id,
      productCode,
      combination: { sizeId: null, sizeCode: null, colourId: null, formatId: null },
      priceCents: null,
      at,
    });
    return variants;
  }

  get all(): readonly Variant[] {
    return this.list;
  }

  /** Les déclinaisons non supprimées : celles qu'un écran montre et qui tiennent une combinaison. */
  get live(): readonly Variant[] {
    return this.list.filter((variant) => variant.status !== "deleted");
  }

  /** `null` tant qu'aucune n'a été créée ; ensuite toujours une active. */
  get defaultId(): string | null {
    return this.currentDefaultId;
  }

  /** Les changements de prix de CE geste, à inscrire dans l'historique. */
  get recordedPriceChanges(): readonly PriceChange[] {
    return this.priceChanges;
  }

  /** @throws {VariantNotFoundError} inconnue ou supprimée. */
  get(id: string): Variant {
    const variant = this.list.find((candidate) => candidate.id === id);
    if (variant === undefined || variant.status === "deleted") {
      throw new VariantNotFoundError(id);
    }
    return variant;
  }

  /**
   * Crée une déclinaison active ; un prix donné s'inscrit dans l'historique.
   *
   * @throws {CombinationTakenError} une déclinaison non supprimée la porte déjà.
   * @throws {InvalidPriceError}
   */
  add(input: NewVariant): Variant {
    const holder = this.holderOf(input.combination);
    if (holder !== undefined) {
      throw new CombinationTakenError(holder.sku);
    }
    const price = input.priceCents === null ? null : priceCents(input.priceCents);
    const sequence = this.list.length + 1;
    const variant: Variant = {
      id: input.id,
      sku: variantSku(input.productCode, sequence, input.combination.sizeCode),
      sequence,
      sizeId: input.combination.sizeId,
      colourId: input.combination.colourId,
      formatId: input.combination.formatId,
      priceCents: price,
      status: "active",
      ...NO_DETAILS,
    };
    this.list = [...this.list, variant];
    // La première déclinaison active d'un produit qui n'en a pas devient la défaut.
    if (this.currentDefaultId === null) {
      this.currentDefaultId = variant.id;
    }
    if (price !== null) {
      this.record(variant.id, input.at, null, price);
    }
    return variant;
  }

  /**
   * Crée une déclinaison par combinaison ABSENTE, laisse les autres intactes.
   *
   * @returns les déclinaisons créées, dans l'ordre des combinaisons.
   */
  generate(combinations: readonly ResolvedCombination[], batch: VariantBatch): Variant[] {
    // Le prix se juge avant de filtrer : une génération rejouée sur une grille
    // complète refuse un prix invalide comme la première l'aurait fait.
    if (batch.priceCents !== null) {
      priceCents(batch.priceCents);
    }
    const free = combinations.filter((combination) => this.holderOf(combination) === undefined);
    return free.map((combination) =>
      this.add({
        id: batch.newId(),
        productCode: batch.productCode,
        combination,
        priceCents: batch.priceCents,
        at: batch.at,
      }),
    );
  }

  /** La combinaison est-elle portée par une déclinaison non supprimée ? */
  holderOf(combination: ResolvedCombination): Variant | undefined {
    const key = combinationKey(combination);
    return this.live.find((variant) => combinationKey(variant) === key);
  }

  /**
   * @throws {VariantDiscontinuedError} une déclinaison arrêtée ne devient pas le défaut.
   * @returns `false` si elle l'est déjà.
   */
  setDefault(id: string): boolean {
    const variant = this.get(id);
    if (variant.status !== "active") {
      throw new VariantDiscontinuedError(variant.sku);
    }
    if (id === this.currentDefaultId) {
      return false;
    }
    this.currentDefaultId = id;
    return true;
  }

  /**
   * @throws {DefaultVariantDiscontinueError} la déclinaison par défaut : une autre doit d'abord prendre sa place.
   * @returns `null` si elle l'était déjà.
   */
  discontinue(id: string): Variant | null {
    const variant = this.get(id);
    if (variant.status === "discontinued") {
      return null;
    }
    if (id === this.currentDefaultId) {
      throw new DefaultVariantDiscontinueError(variant.sku);
    }
    return this.replace({ ...variant, status: "discontinued" });
  }

  /**
   * Remet une arrêtée en vente. Aucune garde de combinaison : une déclinaison
   * arrêtée GARDE la sienne (l'unicité vaut parmi les non supprimées, en base
   * comme ici), personne n'a donc pu la prendre entre-temps.
   *
   * @returns `null` si elle était active.
   */
  reactivate(id: string): Variant | null {
    const variant = this.get(id);
    if (variant.status === "active") {
      return null;
    }
    return this.replace({ ...variant, status: "active" });
  }

  /** @throws {VariantNotDiscontinuedError} une déclinaison en vente : elle s'arrête d'abord. */
  delete(id: string): Variant {
    const variant = this.get(id);
    if (variant.status !== "discontinued") {
      throw new VariantNotDiscontinuedError(variant.sku);
    }
    return this.replace({ ...variant, status: "deleted" });
  }

  /** Le produit est supprimé : ses déclinaisons non supprimées le sont avec lui, sans garde. */
  releaseAll(): Variant[] {
    return this.live.map((variant) => this.replace({ ...variant, status: "deleted" }));
  }

  /**
   * @throws {VariantDiscontinuedError} une déclinaison arrêtée ne se modifie pas.
   * @throws {InvalidPriceError}
   * @returns `null` si c'est déjà son prix.
   */
  changePrice(id: string, cents: number, at: Date): VariantPriceChanged | null {
    const variant = this.get(id);
    const next = priceCents(cents);
    if (variant.status !== "active") {
      throw new VariantDiscontinuedError(variant.sku);
    }
    if (variant.priceCents === next) {
      return null;
    }
    this.record(id, at, variant.priceCents, next);
    return {
      variant: this.replace({ ...variant, priceCents: next }),
      fromCents: variant.priceCents,
    };
  }

  /**
   * Le même prix sur plusieurs déclinaisons, tout ou rien : chacune est
   * vérifiée avant que la première change.
   *
   * @throws {VariantOfAnotherProductError} un identifiant qui n'est pas d'ici.
   */
  changePrices(
    ids: readonly string[],
    cents: number,
    at: Date,
    productName: string,
  ): VariantPriceChanged[] {
    const unique = this.activeOnesHere(ids, productName);
    priceCents(cents);
    return unique
      .map((id) => this.changePrice(id, cents, at))
      .filter((change): change is VariantPriceChanged => change !== null);
  }

  /** `next` rend la nouvelle version, ou `null` : rien ne change. @throws {VariantDiscontinuedError} */
  revise(id: string, next: (variant: Variant) => Variant | null): VariantRevision | null {
    const variant = this.get(id);
    if (variant.status !== "active") {
      throw new VariantDiscontinuedError(variant.sku);
    }
    const revised = next(variant);
    return revised === null ? null : { before: variant, after: this.replace(revised) };
  }

  /** Plusieurs, tout ou rien : chacune vérifiée avant la première. @throws {VariantOfAnotherProductError} */
  reviseAll(
    ids: readonly string[],
    productName: string,
    next: (variant: Variant) => Variant | null,
  ): VariantRevision[] {
    return this.activeOnesHere(ids, productName)
      .map((id) => this.revise(id, next))
      .filter((revision): revision is VariantRevision => revision !== null);
  }

  /** Les identifiants sans doublon, tous d'ici et tous actifs ; sinon refus avant tout changement. */
  private activeOnesHere(ids: readonly string[], productName: string): string[] {
    const unique = [...new Set(ids)];
    for (const id of unique) {
      if (!this.list.some((variant) => variant.id === id)) {
        throw new VariantOfAnotherProductError(id, productName);
      }
      const variant = this.get(id);
      if (variant.status !== "active") {
        throw new VariantDiscontinuedError(variant.sku);
      }
    }
    return unique;
  }

  private record(variantId: string, at: Date, fromCents: number | null, toCents: number): void {
    this.priceChanges.push({ variantId, at, fromCents, toCents });
  }

  private replace(next: Variant): Variant {
    this.list = this.list.map((variant) => (variant.id === next.id ? next : variant));
    return next;
  }
}
