import { InvalidEventSupplierNameError } from "../errors/event-supplier-errors.js";

/** Au-delà, un nom ne tient plus dans une colonne de lignes. */
export const EVENT_SUPPLIER_NAME_MAX_LENGTH = 120;

/**
 * **Le nom d'un fournisseur**, rogné. Sa {@link EventSupplierName.key | clé} est ce
 * que la base compare (`lower(btrim(name))`, index `supplier_name_key`).
 */
export class EventSupplierName {
  private constructor(readonly value: string) {}

  /** @throws {InvalidEventSupplierNameError} nom vide ou trop long. */
  static of(raw: string): EventSupplierName {
    const value = raw.trim();
    if (value === "") {
      throw new InvalidEventSupplierNameError("il est vide — écrivez le nom de l'entité");
    }
    if (value.length > EVENT_SUPPLIER_NAME_MAX_LENGTH) {
      throw new InvalidEventSupplierNameError(
        `il dépasse ${String(EVENT_SUPPLIER_NAME_MAX_LENGTH)} caractères — raccourcissez-le`,
      );
    }
    return new EventSupplierName(value);
  }

  /** Ce qui fait l'égalité de deux noms. */
  get key(): string {
    return this.value.toLowerCase();
  }
}
