import {
  EventSupplierNameTakenError,
  EventSupplierNotFoundError,
  EventWorkshopTakenError,
} from "../errors/event-supplier-errors.js";
import type { EventSupplierAccount } from "../value-objects/event-supplier-account.js";
import { EventSupplierName } from "../value-objects/event-supplier-name.js";
import {
  EventSupplier,
  type EventSupplierKind,
  type EventSupplierState,
  type SupplierGesture,
} from "./event-supplier.js";

/** Ce qui se saisit d'un fournisseur, hors sa nature. */
export interface EventSupplierDetails {
  readonly name: string;
  readonly account: EventSupplierAccount | null;
}

/**
 * **La liste des fournisseurs des événements** — elle tient les deux règles
 * qu'aucun fournisseur ne tient seul : un nom n'y est qu'une fois, archivés
 * compris, et un seul atelier est en vigueur.
 *
 * Elle se charge entière (elle tient sur un écran) et n'écrit que ce qu'un geste
 * a touché. Les index uniques de la base ferment la course de deux gestes simultanés.
 */
export class EventSupplierList {
  private readonly touchedIds = new Set<string>();

  private constructor(private readonly suppliers: Map<string, EventSupplier>) {}

  static rehydrate(states: readonly EventSupplierState[]): EventSupplierList {
    return new EventSupplierList(
      new Map(states.map((state) => [state.id, EventSupplier.rehydrate(state)])),
    );
  }

  /**
   * @throws {EventSupplierNameTakenError} le nom est pris, archivés compris.
   * @throws {EventWorkshopTakenError} un atelier est déjà en vigueur.
   */
  add(
    id: string,
    kind: EventSupplierKind,
    details: EventSupplierDetails,
    gesture: SupplierGesture,
  ): void {
    const name = EventSupplierName.of(details.name);
    this.assertNameFree(name, null);
    if (kind === "workshop") {
      this.assertNoLiveWorkshop();
    }
    const { account } = details;
    this.suppliers.set(id, EventSupplier.create({ id, name, kind, account, gesture }));
    this.touchedIds.add(id);
  }

  /**
   * @throws {EventSupplierNotFoundError} @throws {EventSupplierArchivedError}
   * @throws {EventSupplierNameTakenError} le nom est celui d'un autre.
   */
  revise(id: string, details: EventSupplierDetails, gesture: SupplierGesture): void {
    const supplier = this.existing(id);
    const name = EventSupplierName.of(details.name);
    this.assertNameFree(name, id);
    supplier.revise(name, details.account, gesture);
    this.touchedIds.add(id);
  }

  /** Archiver un archivé ne change rien. @throws {EventSupplierNotFoundError} */
  archive(id: string, gesture: SupplierGesture): void {
    const supplier = this.existing(id);
    if (!supplier.isArchived) {
      supplier.archive(gesture);
      this.touchedIds.add(id);
    }
  }

  /**
   * Rétablir un fournisseur en vigueur ne change rien.
   *
   * @throws {EventSupplierNotFoundError}
   * @throws {EventWorkshopTakenError} un autre atelier a pris sa place.
   */
  restore(id: string, gesture: SupplierGesture): void {
    const supplier = this.existing(id);
    if (!supplier.isArchived) {
      return;
    }
    if (supplier.isWorkshop) {
      this.assertNoLiveWorkshop();
    }
    supplier.restore(gesture);
    this.touchedIds.add(id);
  }

  /** Les fournisseurs qu'un geste a créés ou modifiés : ce que le dépôt écrit. */
  get touched(): readonly EventSupplier[] {
    return [...this.suppliers.values()].filter(({ id }) => this.touchedIds.has(id));
  }

  private existing(id: string): EventSupplier {
    const supplier = this.suppliers.get(id);
    if (supplier === undefined) {
      throw new EventSupplierNotFoundError(id);
    }
    return supplier;
  }

  private assertNameFree(name: EventSupplierName, exceptId: string | null): void {
    for (const supplier of this.suppliers.values()) {
      if (supplier.id !== exceptId && supplier.name.key === name.key) {
        throw new EventSupplierNameTakenError(supplier.name.value, supplier.isArchived);
      }
    }
  }

  private assertNoLiveWorkshop(): void {
    for (const supplier of this.suppliers.values()) {
      if (supplier.isLiveWorkshop) {
        throw new EventWorkshopTakenError(supplier.name.value);
      }
    }
  }
}
