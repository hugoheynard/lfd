import { OrderRowsLock } from "../../../domain/ports/order-rows-lock.js";
import { OrderPointage } from "../../domain/entities/order-pointage.js";
import { OrderPointageRepository } from "../../domain/ports/order-pointage.repository.js";
import {
  PointageHoldReader,
  type PointageHoldWrite,
  type PointageHoldWriter,
} from "../../domain/ports/pointage-hold.store.js";
import type { PointageHold } from "../../domain/services/pointage-hold.js";

/** Un journal d'étapes partagé : l'ordre des verrous et des écritures se vérifie. */
export interface Steps {
  readonly log: string[];
}

/**
 * Les pointages en mémoire, comme la base : un seul pointage vivant par
 * commande (l'index partiel), et un retrait qui ne s'écrit qu'une fois.
 */
export class MemoryPointages extends OrderPointageRepository {
  readonly rows: OrderPointage[] = [];

  constructor(private readonly steps: Steps = { log: [] }) {
    super();
  }

  liveOf(orderIds: readonly string[]): Promise<readonly OrderPointage[]> {
    this.steps.log.push(`read:pointages:${orderIds.join(",")}`);
    return Promise.resolve(this.rows.filter((row) => row.isLive && orderIds.includes(row.orderId)));
  }

  add(pointages: readonly OrderPointage[]): Promise<void> {
    for (const pointage of pointages) {
      if (this.rows.some((row) => row.isLive && row.orderId === pointage.orderId)) {
        throw new RangeError(`order_pointage_live_unique : ${pointage.orderId}`);
      }
      this.rows.push(pointage);
    }
    this.steps.log.push(`add:pointages:${pointages.map((p) => p.orderId).join(",")}`);
    return Promise.resolve();
  }

  saveRetraction(pointage: OrderPointage): Promise<void> {
    this.steps.log.push(`retract:${pointage.orderId}`);
    return Promise.resolve();
  }

  /** Un pointage vivant déjà rangé. */
  seed(orderId: string, at: Date): OrderPointage {
    const pointage = OrderPointage.point({
      id: `pt-${orderId}`,
      orderId,
      orderReference: `REF-${orderId}`,
      pointedAt: at,
      pointedByStaffId: "fiche-avant",
      note: "",
      intentKey: `intent-${orderId}`,
    });
    this.rows.push(pointage);
    return pointage;
  }

  /** Les commandes qui ont un pointage vivant. */
  liveOrderIds(): readonly string[] {
    return this.rows.filter((row) => row.isLive).map((row) => row.orderId);
  }
}

/** Le verrou des lignes `orders`, noté dans le journal d'étapes. */
export class StepRowsLock extends OrderRowsLock {
  constructor(private readonly steps: Steps) {
    super();
  }

  lockAll(orderIds: readonly string[]): Promise<void> {
    this.steps.log.push(`lock:rows:${orderIds.join(",")}`);
    return Promise.resolve();
  }
}

/** Le réglage en mémoire : `null`, la ligne est absente. */
export class MemoryPointageHold extends PointageHoldReader implements PointageHoldWriter {
  hold: PointageHold | null = null;
  readonly writes: PointageHoldWrite[] = [];

  read(): Promise<PointageHold | null> {
    return Promise.resolve(this.hold);
  }

  write(hold: PointageHoldWrite): Promise<void> {
    this.writes.push(hold);
    this.hold = { holds: hold.holds, enabledFrom: hold.enabledFrom };
    return Promise.resolve();
  }
}
