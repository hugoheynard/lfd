import {
  EventOrderDayOutsideError,
  EventOrderNotFoundError,
} from "../errors/event-order-errors.js";
import type { EventDate } from "../value-objects/event-date.js";
import type { EventPeriod } from "../value-objects/event-period.js";
import { EventOrder, type EventOrderDetails, type EventOrderState } from "./event-order.js";

/** Qui fait le geste, et quand. */
export interface EventGesture {
  readonly by: string;
  readonly at: Date;
}

/**
 * **Les commandes d'un événement.** Le carnet retient celles qu'un geste a
 * touchées : elles seules s'écrivent, et un geste d'à côté ne réécrit pas une
 * commande que quelqu'un d'autre vient de changer.
 */
export class EventOrderBook {
  private readonly touched = new Set<EventOrder>();

  private constructor(private readonly orders: EventOrder[]) {}

  static of(states: readonly EventOrderState[]): EventOrderBook {
    return new EventOrderBook(states.map((state) => EventOrder.rehydrate(state)));
  }

  get active(): readonly EventOrder[] {
    return this.orders.filter((order) => order.isActive);
  }

  get changed(): readonly EventOrder[] {
    return [...this.touched];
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
    });
    this.orders.push(order);
    this.touched.add(order);
  }

  /**
   * @throws {EventOrderNotFoundError} inconnue ici, ou retirée.
   * @throws {EventOrderDayOutsideError} le jour n'est pas de l'événement.
   */
  revise(id: string, details: EventOrderDetails, gesture: EventGesture, period: EventPeriod): void {
    const order = this.find(id);
    if (order?.isActive !== true) {
      throw new EventOrderNotFoundError(id);
    }
    assertInside(details.day, period);
    order.revise(details, gesture.by, gesture.at);
    this.touched.add(order);
  }

  /**
   * Retirer une commande déjà retirée ne change rien.
   *
   * @throws {EventOrderNotFoundError} elle n'est pas de cet événement.
   */
  archive(id: string, gesture: EventGesture): void {
    const order = this.find(id);
    if (order === undefined) {
      throw new EventOrderNotFoundError(id);
    }
    if (order.isActive) {
      order.archive(gesture.by, gesture.at);
      this.touched.add(order);
    }
  }

  shift(days: number): void {
    for (const order of this.active) {
      order.shift(days);
      this.touched.add(order);
    }
  }

  private find(id: string): EventOrder | undefined {
    return this.orders.find((order) => order.id === id);
  }
}

function assertInside(day: EventDate, period: EventPeriod): void {
  if (!period.includes(day)) {
    throw new EventOrderDayOutsideError(day.value, period.start.value, period.end.value);
  }
}
