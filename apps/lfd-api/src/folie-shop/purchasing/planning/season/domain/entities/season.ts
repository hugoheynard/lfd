import {
  InvalidSeasonCodeError,
  SeasonArchivedError,
  SeasonProductNotFoundError,
  SeasonTooLargeError,
} from "../errors/season-errors.js";
import { seasonDays, type SeasonDays } from "./season-calendar.js";
import { sameSeasonProduct, seasonProduct, type SeasonProduct } from "./season-product.js";

const CODE_SHAPE = /^[A-Z0-9][A-Z0-9-]{1,11}$/u;
const PRODUCTS_MAX = 500;

export type SeasonStatus = "active" | "archived";

/** Ce qu'on dit d'une saison, à sa déclaration comme à sa correction. */
export interface SeasonDetails extends SeasonDays {
  readonly code: string;
}

/** La saison à plat : ce que l'adaptateur écrit, et ce dont il la reconstitue. */
export interface SeasonSnapshot extends SeasonDetails {
  readonly id: string;
  readonly status: SeasonStatus;
  readonly products: readonly SeasonProduct[];
}

/**
 * **Une saison** (`plan-stock.md`, § 10.3 bis) : quand on l'achète, quand on la
 * vend, et son assortiment. Un produit peut être dans plusieurs saisons ; il
 * n'est qu'une fois dans chacune. Archivée, elle se lit encore et ne change
 * plus.
 *
 * Son budget et ses taux de plan vivent à part (`OpenToBuy`) : ce sont des
 * montants, sous un autre droit.
 */
export class Season {
  private constructor(
    readonly id: string,
    private details: SeasonDetails,
    private currentStatus: SeasonStatus,
    private readonly assortment: Map<string, SeasonProduct>,
  ) {}

  /** @throws {InvalidSeasonCodeError | InvalidSeasonDayError | SeasonDaysOutOfOrderError} */
  static declare(input: SeasonDetails & { readonly id: string }): Season {
    return new Season(input.id, validDetails(input), "active", new Map());
  }

  static rehydrate(snapshot: SeasonSnapshot): Season {
    const { id, status, products } = snapshot;
    return new Season(
      id,
      validDetails(snapshot),
      status,
      new Map(products.map((product) => [product.productId, seasonProduct(product)])),
    );
  }

  get code(): string {
    return this.details.code;
  }

  get days(): SeasonDays {
    const { buyingFrom, buyingTo, salesFrom, salesTo } = this.details;
    return { buyingFrom, buyingTo, salesFrom, salesTo };
  }

  get status(): SeasonStatus {
    return this.currentStatus;
  }

  get products(): readonly SeasonProduct[] {
    return [...this.assortment.values()];
  }

  /** @returns `false` si rien ne change. */
  changeDetails(input: SeasonDetails): boolean {
    this.assertActive();
    const next = validDetails(input);
    const { code, buyingFrom, buyingTo, salesFrom, salesTo } = this.details;
    if (
      next.code === code &&
      next.buyingFrom === buyingFrom &&
      next.buyingTo === buyingTo &&
      next.salesFrom === salesFrom &&
      next.salesTo === salesTo
    ) {
      return false;
    }
    this.details = next;
    return true;
  }

  /**
   * Met un produit dans l'assortiment, ou corrige sa ligne.
   *
   * @returns `false` si elle est déjà telle.
   * @throws {SeasonTooLargeError | InvalidTargetPiecesError | InvalidReferenceProductsError}
   */
  setProduct(input: SeasonProduct): boolean {
    this.assertActive();
    const next = seasonProduct(input);
    const before = this.assortment.get(next.productId);
    if (before === undefined && this.assortment.size >= PRODUCTS_MAX) {
      throw new SeasonTooLargeError(this.code, PRODUCTS_MAX);
    }
    if (before !== undefined && sameSeasonProduct(before, next)) {
      return false;
    }
    this.assortment.set(next.productId, next);
    return true;
  }

  /** @throws {SeasonProductNotFoundError} le produit n'y est pas. */
  removeProduct(productId: string): void {
    this.assertActive();
    if (!this.assortment.delete(productId)) {
      throw new SeasonProductNotFoundError(this.code);
    }
  }

  /** @returns `false` si elle l'est déjà. */
  archive(): boolean {
    return this.moveTo("archived");
  }

  /** @returns `false` si elle est déjà en service. */
  restore(): boolean {
    return this.moveTo("active");
  }

  /** @throws {SeasonArchivedError} */
  assertActive(): void {
    if (this.currentStatus !== "active") {
      throw new SeasonArchivedError(this.code);
    }
  }

  toPersistence(): SeasonSnapshot {
    return {
      id: this.id,
      ...this.details,
      status: this.currentStatus,
      products: this.products,
    };
  }

  private moveTo(status: SeasonStatus): boolean {
    const changed = this.currentStatus !== status;
    this.currentStatus = status;
    return changed;
  }
}

function validDetails(input: SeasonDetails): SeasonDetails {
  const code = input.code.trim().toUpperCase();
  if (!CODE_SHAPE.test(code)) {
    throw new InvalidSeasonCodeError(input.code);
  }
  return { code, ...seasonDays(input) };
}
