import {
  ArrivalBeforeDepartureError,
  InvalidShippedQuantityError,
  OrderNotShippableError,
  ShipmentDayInFutureError,
  ShipmentDestinationNotWarehouseError,
  ShipmentEmptyError,
  ShipmentExceedsOrderError,
  ShipmentLineNotFoundError,
  ShipmentStatusError,
} from "../errors/shipment-errors.js";
import { remainingOf, type ShippableItem } from "../ports/shippable-items.js";
import { carrierName, shipmentDay, shipmentReference } from "../value-objects/shipment-values.js";

export const SHIPMENT_STATUSES = [
  "planned",
  "in_transit",
  "arrived",
  "received",
  "cancelled",
  "lost",
] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** Encore en chemin : le contenu, la destination et l'arrivée prévue se corrigent. */
export const ON_THE_WAY: readonly ShipmentStatus[] = ["planned", "in_transit"];
/** Rien n'est encore au stock : le contenu est à venir. */
export const NOT_RECEIVED: readonly ShipmentStatus[] = [...ON_THE_WAY, "arrived"];
/** Le contenu ne revient pas au reste à expédier des commandes. */
export const CARRYING: readonly ShipmentStatus[] = [...NOT_RECEIVED, "received"];

/** L'état tel qu'un refus le dit. */
export const SHIPMENT_STATUS_WORDS: Readonly<Record<ShipmentStatus, string>> = {
  planned: "prévu",
  in_transit: "en route",
  arrived: "arrivé",
  received: "réceptionné",
  cancelled: "annulé",
  lost: "perdu",
};

/** Des pièces d'un article de commande ; un article n'a qu'une ligne par conteneur. */
export interface ShipmentLine {
  readonly orderItemId: string;
  readonly pieces: number;
}

/** Un entrepôt du stock, et son nom s'il est en service (`null` sinon). */
export interface Destination {
  readonly id: string;
  readonly name: string | null;
}

/** Le conteneur à plat : ce que l'adaptateur écrit, et ce dont il le reconstitue. */
export interface ShipmentSnapshot {
  readonly id: string;
  readonly reference: string;
  readonly carrier: string | null;
  readonly destinationLocationId: string;
  readonly status: ShipmentStatus;
  /** Les trois dates sont des jours de Paris ; `null` : pas encore connue. */
  readonly departedOn: string | null;
  readonly expectedArrivalOn: string | null;
  readonly arrivedOn: string | null;
  readonly plannedAt: Date;
  readonly lines: readonly ShipmentLine[];
}

export interface ShipmentPlan {
  readonly id: string;
  readonly reference: string;
  readonly carrier: string | null;
  readonly destination: Destination;
  readonly expectedArrivalOn: string | null;
  readonly plannedAt: Date;
}

/**
 * **Un conteneur** (`plan-stock.md`, § 4.4) : un envoi physique, qui peut
 * porter plusieurs commandes. Il ne bouge pas le stock.
 *
 * ```
 * planned ──parti──▶ in_transit ──arrivé──▶ arrived ──reçu──▶ received
 *    └──▶ cancelled       └──▶ lost
 * ```
 *
 * Le contenu se corrige jusqu'à l'arrivée : la liste de colisage arrive
 * souvent après le départ. Un conteneur perdu ou annulé garde ses lignes,
 * qui ne comptent plus : elles sont rendues au reste à expédier. Seule la
 * réception du stock fait passer à `received`.
 */
export class Shipment {
  private constructor(private state: ShipmentSnapshot) {}

  /** @throws {ShipmentDestinationNotWarehouseError} la destination n'est pas un entrepôt en service. */
  static plan(input: ShipmentPlan): Shipment {
    return new Shipment({
      id: input.id,
      reference: shipmentReference(input.reference),
      carrier: carrierName(input.carrier),
      destinationLocationId: warehouseId(input.destination),
      status: "planned",
      departedOn: null,
      expectedArrivalOn:
        input.expectedArrivalOn === null ? null : shipmentDay(input.expectedArrivalOn),
      arrivedOn: null,
      plannedAt: input.plannedAt,
      lines: [],
    });
  }

  static rehydrate(snapshot: ShipmentSnapshot): Shipment {
    return new Shipment(snapshot);
  }

  get id(): string {
    return this.state.id;
  }

  get reference(): string {
    return this.state.reference;
  }

  get status(): ShipmentStatus {
    return this.state.status;
  }

  get destinationLocationId(): string {
    return this.state.destinationLocationId;
  }

  get departedOn(): string | null {
    return this.state.departedOn;
  }

  get expectedArrivalOn(): string | null {
    return this.state.expectedArrivalOn;
  }

  get arrivedOn(): string | null {
    return this.state.arrivedOn;
  }

  get lines(): readonly ShipmentLine[] {
    return this.state.lines;
  }

  /** @returns `false` si rien ne change. */
  changeDetails(details: { readonly reference: string; readonly carrier: string | null }): boolean {
    this.assertIn(NOT_RECEIVED, "sa référence et son transporteur ne changent plus");
    const reference = shipmentReference(details.reference);
    const carrier = carrierName(details.carrier);
    if (reference === this.state.reference && carrier === this.state.carrier) {
      return false;
    }
    this.state = { ...this.state, reference, carrier };
    return true;
  }

  /** @returns `false` si c'est déjà sa destination. */
  changeDestination(destination: Destination): boolean {
    this.assertIn(ON_THE_WAY, "sa destination ne change plus");
    if (destination.id === this.state.destinationLocationId) {
      return false;
    }
    this.state = { ...this.state, destinationLocationId: warehouseId(destination) };
    return true;
  }

  /**
   * Pose les pièces d'un article de commande. Baisser une ligne est toujours
   * possible ; la monter demande une commande en cours.
   *
   * @returns `false` si c'est déjà sa quantité.
   * @throws {InvalidShippedQuantityError | OrderNotShippableError}
   * @throws {ShipmentExceedsOrderError} la ligne dépasse le reste à expédier.
   */
  setLine(item: ShippableItem, pieces: number): boolean {
    this.assertContentOpen();
    if (!Number.isInteger(pieces) || pieces < 1) {
      throw new InvalidShippedQuantityError(pieces);
    }
    const current = this.piecesOf(item.orderItemId);
    if (pieces === current) {
      return false;
    }
    if (pieces > current) {
      assertFits(item, pieces);
    }
    const line = { orderItemId: item.orderItemId, pieces };
    this.state = { ...this.state, lines: [...this.linesWithout([item.orderItemId]), line] };
    return true;
  }

  /** @throws {ShipmentLineNotFoundError | ShipmentEmptyError} la dernière ligne d'un conteneur en route reste. */
  removeLine(orderItemId: string): void {
    this.assertContentOpen();
    if (this.piecesOf(orderItemId) === 0) {
      throw new ShipmentLineNotFoundError(this.reference);
    }
    this.replaceLines(this.linesWithout([orderItemId]));
  }

  /**
   * Remplace les lignes d'un fournisseur par celles de sa liste de colisage
   * (`plan-stock.md`, § 4.4 bis) ; les lignes des autres fournisseurs restent.
   * Un article n'a qu'une ligne par conteneur : redit dans la liste, ses
   * pièces s'additionnent, et c'est le total qui doit tenir dans le reste.
   *
   * Une commande soldée n'envoie plus rien : ses pièces déjà dans le conteneur
   * s'y confirment ou s'y réduisent, elles n'y montent jamais.
   *
   * @param replaced les articles de commande de ce fournisseur déjà dans le conteneur.
   */
  loadList(
    replaced: readonly string[],
    contents: readonly { readonly item: ShippableItem; readonly pieces: number }[],
  ): void {
    this.assertContentOpen();
    const loaded = new Map<string, ShipmentLine>();
    for (const { item, pieces } of contents) {
      if (!Number.isInteger(pieces) || pieces < 1) {
        throw new InvalidShippedQuantityError(pieces);
      }
      const total = (loaded.get(item.orderItemId)?.pieces ?? 0) + pieces;
      if (item.orderStatus !== "closed" || total > this.piecesOf(item.orderItemId)) {
        assertFits(item, total);
      }
      loaded.set(item.orderItemId, { orderItemId: item.orderItemId, pieces: total });
    }
    this.replaceLines([...this.linesWithout([...replaced, ...loaded.keys()]), ...loaded.values()]);
  }

  /** @throws {ShipmentStatusError} le contenu ne change plus une fois le conteneur arrivé. */
  assertContentOpen(): void {
    this.assertIn(ON_THE_WAY, "son contenu ne change plus");
  }

  /**
   * Constate le départ ; redit avec un autre jour, il corrige le jour.
   *
   * @returns `false` si ce départ est déjà écrit.
   * @throws {ShipmentEmptyError} il n'emporte rien.
   */
  depart(on: string, today: string): boolean {
    this.assertIn(ON_THE_WAY, "son départ ne change plus");
    const departedOn = pastDay("Le départ", on, today);
    if (this.state.status === "in_transit" && departedOn === this.state.departedOn) {
      return false;
    }
    if (this.state.lines.length === 0) {
      throw new ShipmentEmptyError(this.reference);
    }
    this.state = { ...this.state, status: "in_transit", departedOn };
    return true;
  }

  /** @returns `false` si c'est déjà la date prévue. */
  changeExpectedArrival(on: string): boolean {
    this.assertIn(ON_THE_WAY, "son arrivée prévue ne change plus");
    const expectedArrivalOn = shipmentDay(on);
    if (expectedArrivalOn === this.state.expectedArrivalOn) {
      return false;
    }
    this.state = { ...this.state, expectedArrivalOn };
    return true;
  }

  /**
   * Constate l'arrivée au dépôt ; redite avec un autre jour, elle le corrige.
   *
   * @returns `false` si cette arrivée est déjà écrite.
   * @throws {ShipmentDayInFutureError | ArrivalBeforeDepartureError}
   */
  arrive(on: string, today: string): boolean {
    this.assertIn(["in_transit", "arrived"], "il n'arrive au dépôt qu'une fois parti");
    const arrivedOn = pastDay("L'arrivée", on, today);
    if (this.state.departedOn !== null && arrivedOn < this.state.departedOn) {
      throw new ArrivalBeforeDepartureError(arrivedOn, this.state.departedOn);
    }
    if (arrivedOn === this.state.arrivedOn) {
      return false;
    }
    this.state = { ...this.state, status: "arrived", arrivedOn };
    return true;
  }

  /** @returns `false` s'il est déjà annulé. */
  cancel(): boolean {
    return this.end("cancelled", "planned", "seul un conteneur prévu s'annule");
  }

  /** Sinistre, saisie. @returns `false` s'il est déjà perdu. */
  declareLost(): boolean {
    return this.end("lost", "in_transit", "seul un conteneur en route se déclare perdu");
  }

  /** Sa réception est validée au stock : terminé. @throws {ShipmentStatusError} il n'est pas arrivé. */
  receive(): void {
    this.assertIn(["arrived"], "seul un conteneur arrivé se réceptionne, et une seule fois");
    this.state = { ...this.state, status: "received" };
  }

  toPersistence(): ShipmentSnapshot {
    return this.state;
  }

  private end(to: "cancelled" | "lost", from: ShipmentStatus, refusal: string): boolean {
    if (this.state.status === to) {
      return false;
    }
    this.assertIn([from], refusal);
    this.state = { ...this.state, status: to };
    return true;
  }

  private piecesOf(orderItemId: string): number {
    return this.state.lines.find((line) => line.orderItemId === orderItemId)?.pieces ?? 0;
  }

  private linesWithout(orderItemIds: readonly string[]): readonly ShipmentLine[] {
    return this.state.lines.filter((line) => !orderItemIds.includes(line.orderItemId));
  }

  private replaceLines(lines: readonly ShipmentLine[]): void {
    if (lines.length === 0 && this.state.status === "in_transit") {
      throw new ShipmentEmptyError(this.reference);
    }
    this.state = { ...this.state, lines };
  }

  private assertIn(statuses: readonly ShipmentStatus[], refusal: string): void {
    if (!statuses.includes(this.state.status)) {
      const word = SHIPMENT_STATUS_WORDS[this.state.status];
      throw new ShipmentStatusError(this.reference, word, refusal);
    }
  }
}

/**
 * **Le retard se déduit, il ne s'écrit pas** (`plan-stock.md`, § 4.4) :
 * l'arrivée prévue est un jour passé, au jour de Paris, et le conteneur est
 * encore en chemin.
 */
export function isLate(
  shipment: Pick<ShipmentSnapshot, "status" | "expectedArrivalOn">,
  today: string,
): boolean {
  return (
    ON_THE_WAY.includes(shipment.status) &&
    shipment.expectedArrivalOn !== null &&
    shipment.expectedArrivalOn < today
  );
}

function warehouseId(destination: Destination): string {
  if (destination.name === null) {
    throw new ShipmentDestinationNotWarehouseError(destination.id);
  }
  return destination.id;
}

function assertFits(item: ShippableItem, pieces: number): void {
  if (item.orderStatus !== "placed") {
    throw new OrderNotShippableError(item.orderReference);
  }
  if (pieces > remainingOf(item)) {
    throw new ShipmentExceedsOrderError(item.sku, item.orderReference, pieces, remainingOf(item));
  }
}

function pastDay(what: string, value: string, today: string): string {
  const day = shipmentDay(value);
  if (day > today) {
    throw new ShipmentDayInFutureError(what, day);
  }
  return day;
}
