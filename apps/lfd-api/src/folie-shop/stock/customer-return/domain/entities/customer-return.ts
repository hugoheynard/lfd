import type { StockPlace } from "../../../ledger/domain/stock-posting-line.js";
import type { OrderLineSale } from "../../../online-sale/domain/entities/order-line-sale.js";
import {
  DuplicateReturnLineError,
  EmptyCustomerReturnError,
} from "../errors/customer-return-errors.js";

/**
 * Le verdict du contrôle (§ 7.3), des valeurs écrites. `restocked` : remise en
 * vente ; `damaged` : en quarantaine ; `lost` : le colis est arrivé sans elle.
 */
export const RETURN_VERDICTS = ["restocked", "damaged", "lost"] as const;
export type ReturnVerdict = (typeof RETURN_VERDICTS)[number];

/** Des pièces d'un article, jugées pareil. */
export interface JudgedPieces {
  readonly sku: string;
  readonly verdict: ReturnVerdict;
  readonly quantity: number;
}

export interface CustomerReturnLine extends JudgedPieces {
  /** Où elles rentrent ; `null` : perdues, elles ne rentrent nulle part. */
  readonly place: StockPlace | null;
}

export interface CustomerReturnSnapshot {
  readonly id: string;
  /** `RC-2026-0001`. */
  readonly reference: string;
  readonly orderLineRef: string;
  readonly warehouseId: string;
  readonly receivedBy: string;
  readonly receivedAt: Date;
  readonly lines: readonly CustomerReturnLine[];
}

/** Où rentre une pièce, selon son verdict ; `damaged` à `null` : aucune n'est abîmée. */
export interface ReturnPlaces {
  readonly restocked: StockPlace;
  readonly damaged: StockPlace | null;
}

/**
 * **Un retour client** (`plan-stock.md`, § 7.3) : les pièces d'une ligne de
 * commande, contrôlées une à une à l'entrepôt. Écrit une fois. Le montant n'y
 * est pas : le registre le rend, et le remboursement est à la commande.
 */
export class CustomerReturn {
  private constructor(private readonly state: CustomerReturnSnapshot) {}

  /**
   * Note aussi, sur la ligne vendue, ce qui est rentré. Une pièce perdue n'y est
   * pas notée : si elle finit par arriver, elle se rend.
   *
   * @throws {EmptyCustomerReturnError | DuplicateReturnLineError}
   * @throws {NotSoldWithOrderLineError | MoreReturnedThanSoldError | InvalidStockQuantityError}
   */
  static receive(input: {
    readonly id: string;
    readonly reference: string;
    readonly sale: OrderLineSale;
    readonly warehouseId: string;
    readonly pieces: readonly JudgedPieces[];
    readonly places: ReturnPlaces;
    readonly by: string;
    readonly at: Date;
  }): CustomerReturn {
    const { sale, pieces, places } = input;
    if (pieces.length === 0) {
      throw new EmptyCustomerReturnError();
    }
    const seen = new Set<string>();
    for (const { sku, verdict } of pieces) {
      const key = `${sku}\u0000${verdict}`;
      if (seen.has(key)) {
        throw new DuplicateReturnLineError(sku);
      }
      seen.add(key);
    }
    // Tout ce que le colis annonçait, pièces perdues comprises, tient dans ce qui reste à rendre.
    for (const sku of new Set(pieces.map((line) => line.sku))) {
      const mine = pieces.filter((line) => line.sku === sku);
      mine.forEach((line) => {
        sale.assertReturnable(line);
      });
      sale.assertReturnable({ sku, quantity: mine.reduce((sum, line) => sum + line.quantity, 0) });
    }
    for (const line of pieces.filter(({ verdict }) => verdict !== "lost")) {
      sale.takeBack(line);
    }
    return new CustomerReturn({
      ...{ id: input.id, reference: input.reference, orderLineRef: sale.orderLineRef },
      ...{ warehouseId: input.warehouseId, receivedBy: input.by, receivedAt: input.at },
      lines: pieces.map(({ sku, verdict, quantity }) => ({
        ...{ sku, verdict, quantity },
        place: verdict === "lost" ? null : places[verdict],
      })),
    });
  }

  get id(): string {
    return this.state.id;
  }
  get reference(): string {
    return this.state.reference;
  }
  get lines(): readonly CustomerReturnLine[] {
    return this.state.lines;
  }

  toPersistence(): CustomerReturnSnapshot {
    return this.state;
  }
}
