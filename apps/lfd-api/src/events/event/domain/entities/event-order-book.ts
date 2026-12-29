import {
  EventOrderDayOutsideError,
  EventOrderNotFoundError,
  EventOrderPurchaseOrderInForceError,
  EventSupplyOrderOpenError,
  type HeldEventGesture,
} from "../errors/event-order-errors.js";
import type { EventDate } from "../value-objects/event-date.js";
import type { EventPeriod } from "../value-objects/event-period.js";
import type { EventLinesEdit } from "./event-line-book.js";
import { EventOrder, type EventOrderDetails, type EventOrderRecord } from "./event-order.js";

/** Qui fait le geste, et quand. */
export interface EventGesture {
  readonly by: string;
  readonly at: Date;
}

/** Un bon qu'un fournisseur a reçu et qui vaut encore. */
export interface LivePurchaseOrder {
  readonly number: string;
  readonly supplierName: string;
}

/** Une commande passée à l'atelier, encore à faire ou à remettre. */
export interface OpenSupplyOrder {
  readonly eventOrderId: string;
  readonly orderNumber: string;
}

/** @throws {EventSupplyOrderOpenError} l'atelier en prépare au moins une. */
export function assertNoneOpen(gesture: HeldEventGesture, open: readonly OpenSupplyOrder[]): void {
  if (open.length > 0) {
    throw new EventSupplyOrderOpenError(
      gesture,
      open.map(({ orderNumber }) => orderNumber),
    );
  }
}

/**
 * **Les commandes d'un événement.** Le carnet retient celles qu'un geste a
 * touchées : elles seules s'écrivent, et un geste d'à côté ne réécrit pas une
 * commande que quelqu'un d'autre vient de changer.
 */
export class EventOrderBook {
  private readonly touched = new Set<EventOrder>();

  private constructor(private readonly orders: EventOrder[]) {}

  static of(records: readonly EventOrderRecord[]): EventOrderBook {
    return new EventOrderBook(records.map((record) => EventOrder.rehydrate(record)));
  }

  get active(): readonly EventOrder[] {
    return this.orders.filter((order) => order.isActive);
  }

  get changed(): readonly EventOrder[] {
    return [...this.touched];
  }

  /** Les commandes dont les lignes ont été enregistrées depuis le chargement. */
  get relined(): readonly EventOrder[] {
    return this.orders.filter((order) => order.lines.isReplaced);
  }

  /** @throws {EventOrderDayOutsideError} le jour n'est pas de l'événement. */
  add(id: string, details: EventOrderDetails, gesture: EventGesture, period: EventPeriod): void {
    assertInside(details.day, period);
    const order = EventOrder.rehydrate({
      ...details,
      id,
      createdBy: gesture.by,
      createdAt: gesture.at,
      updatedBy: gesture.by,
      updatedAt: gesture.at,
      archivedAt: null,
      linesRevision: 0,
      lines: [],
    });
    this.orders.push(order);
    this.touched.add(order);
  }

  /**
   * @throws {EventOrderNotFoundError} inconnue ici, ou retirée.
   * @throws {EventOrderDayOutsideError} le jour n'est pas de l'événement.
   * @throws {EventSupplyOrderOpenError} elle changerait de jour, et l'atelier la prépare.
   */
  revise(
    id: string,
    details: EventOrderDetails,
    gesture: EventGesture,
    period: EventPeriod,
    open: readonly OpenSupplyOrder[],
  ): void {
    const order = this.findActive(id);
    assertInside(details.day, period);
    if (!details.day.equals(order.day)) {
      assertNoneOpen("move_order", openOf(id, open));
    }
    order.revise(details, gesture.by, gesture.at);
    this.touched.add(order);
  }

  /** @throws {EventOrderNotFoundError} inconnue ici, ou retirée. */
  setLines(id: string, edit: EventLinesEdit, gesture: EventGesture): void {
    this.findActive(id).setLines(edit, gesture.by, gesture.at);
  }

  /**
   * Retirer une commande déjà retirée ne change rien.
   *
   * @throws {EventOrderNotFoundError} elle n'est pas de cet événement.
   * @throws {EventOrderPurchaseOrderInForceError} un fournisseur la prépare encore.
   * @throws {EventSupplyOrderOpenError} son bon est annulé, mais pas la commande de l'atelier.
   */
  archive(
    id: string,
    gesture: EventGesture,
    inForce: readonly LivePurchaseOrder[],
    open: readonly OpenSupplyOrder[],
  ): void {
    const order = this.held(id);
    if (order.isActive) {
      if (inForce.length > 0) {
        throw new EventOrderPurchaseOrderInForceError(order.name, inForce);
      }
      assertNoneOpen("archive_order", openOf(id, open));
      order.archive(gesture.by, gesture.at);
      this.touched.add(order);
    }
  }

  /**
   * Efface l'adresse des livraisons, de toutes ou des seules retirées ; `false` : il
   * n'y en avait pas. Une commande en vigueur peut se livrer encore, c'est à
   * l'événement de le dire.
   */
  eraseAddresses(scope: "all" | "retired", at: Date): boolean {
    const erased = this.orders
      .filter((order) => scope === "all" || !order.isActive)
      .filter((order) => order.eraseAddress(at));
    for (const order of erased) {
      this.touched.add(order);
    }
    return erased.length > 0;
  }

  shift(days: number): void {
    for (const order of this.active) {
      order.shift(days);
      this.touched.add(order);
    }
  }

  /** Retirée comprise. @throws {EventOrderNotFoundError} elle n'est pas de cet événement. */
  held(id: string): EventOrder {
    const order = this.find(id);
    if (order === undefined) {
      throw new EventOrderNotFoundError(id);
    }
    return order;
  }

  /** @throws {EventOrderNotFoundError} inconnue ici, ou retirée. */
  findActive(id: string): EventOrder {
    const order = this.find(id);
    if (order?.isActive !== true) {
      throw new EventOrderNotFoundError(id);
    }
    return order;
  }

  private find(id: string): EventOrder | undefined {
    return this.orders.find((order) => order.id === id);
  }
}

function openOf(id: string, open: readonly OpenSupplyOrder[]): readonly OpenSupplyOrder[] {
  return open.filter(({ eventOrderId }) => eventOrderId === id);
}

function assertInside(day: EventDate, period: EventPeriod): void {
  if (!period.includes(day)) {
    throw new EventOrderDayOutsideError(day.value, period.start.value, period.end.value);
  }
}
