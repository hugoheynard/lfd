import { InvalidEventOrderError } from "../errors/event-order-errors.js";
import type { EventDate } from "../value-objects/event-date.js";
import {
  checkedFulfillment,
  type EventFulfillment,
  type HeldFulfillment,
} from "../value-objects/event-fulfillment.js";
import { EventLineBook, type EventLinesEdit } from "./event-line-book.js";
import type { EventLineState } from "./event-line.js";

/** Au-delà, un nom ne tient plus dans une ligne de liste. */
export const EVENT_ORDER_NAME_MAX_LENGTH = 120;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;

/** Ce qu'une commande dit d'elle-même ; son adresse a pu être effacée. */
export interface HeldOrderDetails {
  readonly name: string;
  readonly day: EventDate;
  /** `HH:MM`, l'heure de Paris souhaitée ; `null` tant qu'elle n'est pas connue. */
  readonly time: string | null;
  readonly fulfillment: HeldFulfillment;
}

/** Ce qui se saisit d'une commande, d'un bloc : une livraison y a toujours son adresse. */
export interface EventOrderDetails extends HeldOrderDetails {
  readonly fulfillment: EventFulfillment;
}

/** L'état d'une commande, tel que la base le garde. */
export interface EventOrderState extends HeldOrderDetails {
  readonly id: string;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedBy: string;
  readonly updatedAt: Date;
  readonly archivedAt: Date | null;
}

/** Une commande telle qu'elle se relit : son état, et ses lignes en vigueur. */
export interface EventOrderRecord extends EventOrderState {
  readonly linesRevision: number;
  readonly lines: readonly EventLineState[];
}

/**
 * **Une commande de l'événement** : ce qu'on remet, un jour, à un endroit. Une
 * entité de l'agrégat `Event`, pas un agrégat de plus : son jour est borné par
 * ceux de l'événement. Elle ne se supprime pas, elle s'archive.
 *
 * Ses lignes ont leur propre carnet : modifier le nom ou le lieu n'y touche pas.
 */
export class EventOrder {
  private constructor(
    private state: EventOrderState,
    readonly lines: EventLineBook,
  ) {}

  /** @throws {InvalidEventOrderError} le nom, l'heure ou l'acheminement ne tient pas. */
  static rehydrate(record: EventOrderRecord): EventOrder {
    const { linesRevision, lines, ...state } = record;
    return new EventOrder(
      { ...state, ...checkedDetails(state) },
      EventLineBook.of(linesRevision, lines),
    );
  }

  get id(): string {
    return this.state.id;
  }

  get day(): EventDate {
    return this.state.day;
  }

  get name(): string {
    return this.state.name;
  }

  get isActive(): boolean {
    return this.state.archivedAt === null;
  }

  /** Tout ce qui se garde de la commande ; ses lignes sont dans {@link lines}. */
  get snapshot(): EventOrderState {
    return this.state;
  }

  revise(details: EventOrderDetails, by: string, at: Date): void {
    this.state = { ...this.state, ...checkedDetails(details), updatedBy: by, updatedAt: at };
  }

  /** Les refus sont ceux de {@link EventLineBook.replace}. */
  setLines(edit: EventLinesEdit, by: string, at: Date): void {
    this.lines.replace(edit, this.state.name, by, at);
  }

  /**
   * Efface l'adresse d'une livraison ; `false` s'il n'y en a pas, ou plus. Ce n'est
   * pas un geste sur la commande : son auteur et son instant restent.
   */
  eraseAddress(at: Date): boolean {
    const { fulfillment } = this.state;
    if (fulfillment.method !== "delivery" || fulfillment.address === null) {
      return false;
    }
    this.state = {
      ...this.state,
      fulfillment: { method: "delivery", address: null, erasedAt: at },
    };
    return true;
  }

  /** Suit un événement déplacé ; ce n'est pas un geste sur la commande, l'auteur reste. */
  shift(days: number): void {
    this.state = { ...this.state, day: this.state.day.plusDays(days) };
  }

  archive(by: string, at: Date): void {
    this.state = { ...this.state, archivedAt: at, updatedBy: by, updatedAt: at };
  }
}

function checkedDetails(details: HeldOrderDetails): HeldOrderDetails {
  const name = details.name.trim();
  if (name === "") {
    throw new InvalidEventOrderError("elle n'a pas de nom — par exemple « Cocktail du soir »");
  }
  if (name.length > EVENT_ORDER_NAME_MAX_LENGTH) {
    throw new InvalidEventOrderError(
      `son nom dépasse ${String(EVENT_ORDER_NAME_MAX_LENGTH)} caractères — raccourcissez-le`,
    );
  }
  if (details.time !== null && !TIME.test(details.time)) {
    throw new InvalidEventOrderError(`l'heure « ${details.time} » n'est pas au format HH:MM`);
  }
  return {
    name,
    day: details.day,
    time: details.time,
    fulfillment: checkedFulfillment(details.fulfillment),
  };
}
