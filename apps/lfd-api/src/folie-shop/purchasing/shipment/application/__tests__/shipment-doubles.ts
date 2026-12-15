import { FixedClock } from "../../../../../platform/time/fixed-clock.js";
import {
  StaffNotifier,
  type StaffNotice,
} from "../../../../../staff/notifications/domain/ports/staff-notifier.js";
import { purchasingWorld } from "../../../purchase-order/application/__tests__/purchasing-doubles.js";
import { Shipment, type ShipmentSnapshot } from "../../domain/entities/shipment.js";
import { LateShipments, type LateShipment } from "../../domain/ports/late-shipments.js";
import { ShipmentRepository } from "../../domain/ports/shipment.repository.js";
import { ShippableItemsHold, type ShippableItem } from "../../domain/ports/shippable-items.js";

/** Les conteneurs en mémoire : l'instantané rangé, un agrégat neuf à chaque lecture. */
export class InMemoryShipments extends ShipmentRepository {
  readonly rows = new Map<string, ShipmentSnapshot>();
  saves = 0;

  load(id: string): Promise<Shipment | null> {
    const row = this.rows.get(id);
    return Promise.resolve(row === undefined ? null : Shipment.rehydrate(row));
  }

  save(shipment: Shipment): Promise<void> {
    this.saves += 1;
    this.rows.set(shipment.id, shipment.toPersistence());
    return Promise.resolve();
  }

  seed(shipment: Shipment): void {
    this.rows.set(shipment.id, shipment.toPersistence());
  }
}

/** Les articles de commande réglés par le test ; ce que le conteneur emporte se lit sur ses lignes. */
export class HeldItems extends ShippableItemsHold {
  readonly items = new Map<string, ShippableItem>();

  constructor(private readonly shipments: InMemoryShipments) {
    super();
  }

  hold(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, ShippableItem>> {
    return Promise.resolve(
      new Map([...this.items].filter(([orderItemId]) => orderItemIds.includes(orderItemId))),
    );
  }

  carriedFrom(supplierId: string, shipmentId: string): Promise<readonly string[]> {
    const lines = this.shipments.rows.get(shipmentId)?.lines ?? [];
    return Promise.resolve(
      lines
        .map((line) => line.orderItemId)
        .filter((orderItemId) => this.items.get(orderItemId)?.supplierId === supplierId),
    );
  }
}

/** Les retards réglés par le test ; une marque est unique par conteneur et date prévue. */
export class SettableLateShipments extends LateShipments {
  readonly late: LateShipment[] = [];
  readonly marks = new Set<string>();
  readonly asked: string[] = [];

  unnoticed(today: string, limit: number): Promise<readonly LateShipment[]> {
    this.asked.push(today);
    return Promise.resolve(
      this.late.filter((shipment) => !this.marks.has(markOf(shipment))).slice(0, limit),
    );
  }

  markNoticed(shipment: LateShipment): Promise<boolean> {
    const fresh = !this.marks.has(markOf(shipment));
    this.marks.add(markOf(shipment));
    return Promise.resolve(fresh);
  }
}

function markOf(shipment: LateShipment): string {
  return `${shipment.id}:${shipment.expectedArrivalOn}`;
}

export class RecordingBell extends StaffNotifier {
  readonly notices: StaffNotice[] = [];

  notify(notices: readonly StaffNotice[]): Promise<void> {
    this.notices.push(...notices);
    return Promise.resolve();
  }
}

/** Midi à Paris le jour que les fixtures appellent aujourd'hui. */
export const NOW = new Date("2000-03-01T11:00:00.000Z");

export function shipmentWorld() {
  const shipments = new InMemoryShipments();
  return {
    ...purchasingWorld(),
    clock: new FixedClock(NOW),
    shipments,
    items: new HeldItems(shipments),
    late: new SettableLateShipments(),
    bell: new RecordingBell(),
  };
}

export type ShipmentWorld = ReturnType<typeof shipmentWorld>;
