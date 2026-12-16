import type { StockLocation } from "../../../location/domain/entities/stock-location.js";
import { InvalidWebSourceError, NotAShopSourceError } from "../errors/source-errors.js";

/** Ce que la vente en ligne ne voit jamais d'un article en boutique, tant qu'on ne règle rien (§ 7.4). */
export const DEFAULT_SAFETY_STOCK = 2;
export const DEFAULT_PRIORITY = 1;
const SAFETY_MAX = 10_000;
const PRIORITY_MAX = 1_000;

export interface WebSourceSettings {
  /** Commander en ligne, retirer ici. */
  readonly pickup: boolean;
  /** Une commande en ligne peut partir d'ici. */
  readonly shipping: boolean;
  /** L'ordre d'essai entre boutiques : la plus petite d'abord. */
  readonly priority: number;
  /** Par article, les pièces que la vente en ligne ne voit jamais. */
  readonly safetyStock: number;
}

/**
 * **Ce qu'une boutique ouvre à la vente en ligne** (`plan-stock.md`, § 7.4).
 * Elle naît fermée. Sa caisse est hors du système : ses ventes du jour ne
 * descendent le stock qu'à la saisie, d'où un stock de sécurité.
 */
export class WebSource {
  private constructor(
    readonly locationId: string,
    private current: WebSourceSettings,
  ) {}

  /** Une boutique que personne n'a réglée : fermée. */
  static closed(locationId: string): WebSource {
    return new WebSource(locationId, {
      ...{ pickup: false, shipping: false },
      ...{ priority: DEFAULT_PRIORITY, safetyStock: DEFAULT_SAFETY_STOCK },
    });
  }

  static rehydrate(locationId: string, settings: WebSourceSettings): WebSource {
    return new WebSource(locationId, settings);
  }

  get settings(): WebSourceSettings {
    return this.current;
  }

  /**
   * Règle la boutique. @returns `false` si rien ne change.
   *
   * @throws {NotAShopSourceError} l'emplacement n'est pas une boutique.
   * @throws {InvalidWebSourceError} une boutique archivée, une priorité ou un stock de sécurité hors bornes.
   */
  configure(shop: StockLocation, next: WebSourceSettings): boolean {
    if (shop.kind !== "shop") {
      throw new NotAShopSourceError(shop.name);
    }
    if (shop.status !== "active" && (next.pickup || next.shipping)) {
      throw new InvalidWebSourceError(`« ${shop.name} » est archivée ; rouvrez-la d'abord.`);
    }
    assertBetween(next.priority, 1, PRIORITY_MAX, "la priorité est un nombre entier");
    assertBetween(next.safetyStock, 0, SAFETY_MAX, "le stock de sécurité est un nombre entier");
    const { pickup, shipping, priority, safetyStock } = this.current;
    const same =
      pickup === next.pickup &&
      shipping === next.shipping &&
      priority === next.priority &&
      safetyStock === next.safetyStock;
    this.current = next;
    return !same;
  }
}

function assertBetween(value: number, min: number, max: number, what: string): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new InvalidWebSourceError(`${what}, de ${String(min)} à ${String(max)}.`);
  }
}
