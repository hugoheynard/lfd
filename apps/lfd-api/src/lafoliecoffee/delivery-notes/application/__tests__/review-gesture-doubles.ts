import { OrderRowsLock } from "../../../accounting/domain/ports/order-rows-lock.js";
import { PendingProposalsReader } from "../../../accounting/adjustments/domain/ports/pending-proposals.reader.js";
import {
  MovedGestureOrderCanceller,
  type MovedGestureOrderRequest,
} from "../../../orders/cancellation/domain/ports/moved-gesture-order.canceller.js";
import {
  OrderLinePriceLimitsReader,
  type OrderLinePriceLimit,
} from "../../../orders/domain/ports/order-line-price-limits.reader.js";
import {
  MovableGestureOrdersReader,
  type MovableGestureOrder,
} from "../../../orders/supplement/domain/ports/movable-gesture-orders.reader.js";

/** Les limites de prix figées, posées par le test : sans limite par défaut. */
export class FixedPriceLimits extends OrderLinePriceLimitsReader {
  readonly bySku = new Map<string, OrderLinePriceLimit>([
    ["CRO", { kind: "known", lowestUnitMillicents: null }],
  ]);

  limitsOf(): Promise<ReadonlyMap<string, OrderLinePriceLimit>> {
    return Promise.resolve(this.bySku);
  }
}

/** Les compléments « geste » d'une origine ; l'annulation du test les en retire. */
export class MemoryMovableOrders extends MovableGestureOrdersReader {
  readonly orders: MovableGestureOrder[] = [];

  onOrigin(): Promise<readonly MovableGestureOrder[]> {
    return Promise.resolve([...this.orders]);
  }
}

/** Les commandes qu'une proposition vivante retient. */
export class FixedPendingProposals extends PendingProposalsReader {
  readonly orderIds = new Set<string>();

  pendingAmong(orderIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    return Promise.resolve(
      new Map(orderIds.filter((id) => this.orderIds.has(id)).map((id) => [id, new Date(0)])),
    );
  }
}

/** L'annulation des compléments ramenés, notée dans les étapes de la scène. */
export class RecordingMovedCanceller extends MovedGestureOrderCanceller {
  readonly requests: MovedGestureOrderRequest[] = [];

  constructor(private readonly steps: string[]) {
    super();
  }

  cancelMovedToNote(request: MovedGestureOrderRequest): Promise<void> {
    this.steps.push(`cancel-moved:${request.orderId}`);
    this.requests.push(request);
    return Promise.resolve();
  }
}

/** Les lignes `orders` verrouillées d'un coup, dans l'ordre demandé. */
export class RecordingOrderRows extends OrderRowsLock {
  readonly locked: (readonly string[])[] = [];

  lockAll(orderIds: readonly string[]): Promise<void> {
    this.locked.push([...orderIds]);
    return Promise.resolve();
  }
}

/** ORD-788 : 3 croissants de la scène, offerts sur un complément. */
export function movableOrder(overrides: Partial<MovableGestureOrder> = {}): MovableGestureOrder {
  return {
    orderId: "ord_788",
    orderNumber: "ORD-788",
    handedOver: true,
    totalHtCents: 0,
    totalCents: 0,
    lines: [
      {
        sku: "CRO",
        saleUnit: "piece",
        quantity: 3,
        unitPriceMillicents: 0,
        lineTotalCents: 0,
        gesture: {
          mode: "offered",
          value: null,
          chainUnitMillicents: 100_000,
          reasonCode: "damaged_goods",
        },
      },
    ],
    ...overrides,
  };
}
