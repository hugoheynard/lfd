import { InvalidEventOrderError } from "../errors/event-order-errors.js";

/** Les champs d'une adresse, sous les noms du contrat et du `jsonb` gardé en base. */
export interface EventDeliveryAddressFields {
  readonly label: string;
  readonly ligne1: string;
  readonly ligne2: string;
  readonly codePostal: string;
  readonly ville: string;
  readonly pays: string;
}

/** **L'adresse de livraison d'une commande d'événement** : propre à elle, hors du carnet du client. */
export class EventDeliveryAddress implements EventDeliveryAddressFields {
  private constructor(
    readonly label: string,
    readonly ligne1: string,
    readonly ligne2: string,
    readonly codePostal: string,
    readonly ville: string,
    readonly pays: string,
  ) {}

  /** @throws {InvalidEventOrderError} l'adresse, le code postal, la ville ou le pays manque. */
  static of(fields: EventDeliveryAddressFields): EventDeliveryAddress {
    return new EventDeliveryAddress(
      fields.label.trim(),
      required(fields.ligne1, "l'adresse de livraison"),
      fields.ligne2.trim(),
      required(fields.codePostal, "le code postal de livraison"),
      required(fields.ville, "la ville de livraison"),
      required(fields.pays, "le pays de livraison"),
    );
  }
}

function required(value: string, what: string): string {
  const trimmed = value.trim();
  if (trimmed === "") {
    throw new InvalidEventOrderError(`${what} manque`);
  }
  return trimmed;
}
