import { InvalidIssuingApplicationError } from "../errors/invoice-errors.js";

/** Un identifiant d'application : une minuscule, puis minuscules, chiffres ou tirets. */
export const ISSUING_APPLICATION_PATTERN = /^[a-z][a-z0-9-]*$/u;

/**
 * **L'application qui a vendu la pièce** — `lafoliecoffee` aujourd'hui.
 *
 * Valeur OPAQUE pour `invoicing` : il ne l'interprète pas, il la recopie.
 * Ce value object n'en juge que la FORME ; la liste des applications admises
 * est le `CHECK invoice_issuing_application_known`, et elle seule — une
 * application nouvelle l'étend par migration et déclare ses comptes chez
 * elle. Ni imprimée ni dans le Factur-X : c'est une donnée de gestion, que
 * l'export comptable lit pour séparer les ventes de chaque application.
 */
export class IssuingApplication {
  private constructor(readonly value: string) {}

  /** @throws {InvalidIssuingApplicationError} vide, ou hors de la forme d'un identifiant. */
  static of(raw: string): IssuingApplication {
    if (!ISSUING_APPLICATION_PATTERN.test(raw)) {
      throw new InvalidIssuingApplicationError(raw);
    }
    return new IssuingApplication(raw);
  }

  equals(other: IssuingApplication): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
