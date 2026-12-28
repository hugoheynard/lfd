import {
  EventSupplierAccountNotAllowedError,
  EventSupplierArchivedError,
} from "../errors/event-supplier-errors.js";
import {
  EventSupplierAccount,
  type EventSupplierAccountState,
} from "../value-objects/event-supplier-account.js";
import { EventSupplierName } from "../value-objects/event-supplier-name.js";

/**
 * `workshop` : notre atelier. `external` : une autre entité. Le `CHECK
 * supplier_kind_known` de la base admet exactement cette liste.
 */
export const EVENT_SUPPLIER_KINDS = ["workshop", "external"] as const;
export type EventSupplierKind = (typeof EVENT_SUPPLIER_KINDS)[number];

/** Qui fait le geste, et quand. */
export interface SupplierGesture {
  readonly by: string;
  readonly at: Date;
}

/** L'état d'un fournisseur, tel que la base le garde. */
export interface EventSupplierState {
  readonly id: string;
  readonly name: string;
  readonly kind: EventSupplierKind;
  readonly account: EventSupplierAccountState | null;
  readonly createdBy: string;
  readonly createdAt: Date;
  readonly updatedBy: string;
  readonly updatedAt: Date;
  readonly archivedAt: Date | null;
}

/**
 * **Un fournisseur des événements.** Sa nature ne change pas : des lignes la
 * supposent déjà. Il ne se supprime pas, il s'archive — des lignes le citent. Ce
 * qui se juge sur la liste entière (nom, atelier unique) est à `EventSupplierList`.
 */
export class EventSupplier {
  private constructor(
    private currentName: EventSupplierName,
    private state: EventSupplierState,
  ) {}

  /** @throws {EventSupplierAccountNotAllowedError} un compte, hors de l'atelier. */
  static create(input: {
    readonly id: string;
    readonly name: EventSupplierName;
    readonly kind: EventSupplierKind;
    readonly account: EventSupplierAccount | null;
    readonly gesture: SupplierGesture;
  }): EventSupplier {
    const { id, name, kind, account, gesture } = input;
    assertAccountAllowed(kind, account, name);
    return new EventSupplier(name, {
      id,
      name: name.value,
      kind,
      account: account?.toState() ?? null,
      createdBy: gesture.by,
      createdAt: gesture.at,
      updatedBy: gesture.by,
      updatedAt: gesture.at,
      archivedAt: null,
    });
  }

  static rehydrate(state: EventSupplierState): EventSupplier {
    return new EventSupplier(EventSupplierName.of(state.name), state);
  }

  get id(): string {
    return this.state.id;
  }

  get name(): EventSupplierName {
    return this.currentName;
  }

  get isArchived(): boolean {
    return this.state.archivedAt !== null;
  }

  get isLiveWorkshop(): boolean {
    return this.isWorkshop && !this.isArchived;
  }

  get isWorkshop(): boolean {
    return this.state.kind === "workshop";
  }

  /** Tout ce qui se garde. */
  get snapshot(): EventSupplierState {
    return this.state;
  }

  /**
   * Remplace le nom et le compte.
   *
   * @throws {EventSupplierArchivedError} il est archivé.
   * @throws {EventSupplierAccountNotAllowedError} un compte, hors de l'atelier.
   */
  revise(
    name: EventSupplierName,
    account: EventSupplierAccount | null,
    gesture: SupplierGesture,
  ): void {
    if (this.isArchived) {
      throw new EventSupplierArchivedError(this.state.name);
    }
    assertAccountAllowed(this.state.kind, account, name);
    this.currentName = name;
    this.state = {
      ...this.state,
      name: name.value,
      account: account?.toState() ?? null,
      updatedBy: gesture.by,
      updatedAt: gesture.at,
    };
  }

  archive(gesture: SupplierGesture): void {
    this.state = {
      ...this.state,
      archivedAt: gesture.at,
      updatedBy: gesture.by,
      updatedAt: gesture.at,
    };
  }

  restore(gesture: SupplierGesture): void {
    this.state = {
      ...this.state,
      archivedAt: null,
      updatedBy: gesture.by,
      updatedAt: gesture.at,
    };
  }
}

function assertAccountAllowed(
  kind: EventSupplierKind,
  account: EventSupplierAccount | null,
  name: EventSupplierName,
): void {
  if (account !== null && kind !== "workshop") {
    throw new EventSupplierAccountNotAllowedError(name.value);
  }
}
