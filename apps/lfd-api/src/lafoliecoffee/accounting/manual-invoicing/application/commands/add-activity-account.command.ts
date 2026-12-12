import type { AddActivityAccountPayload } from "@lfd/backoffice-contracts";

/**
 * Ajouter une version du compte de produit d'un taux à une activité.
 * `intentKey` : un double clic n'ajoute qu'une version.
 */
export class AddActivityAccountCommand {
  constructor(
    readonly activityId: string,
    readonly payload: AddActivityAccountPayload,
    readonly staffId: string,
    readonly intentKey: string,
  ) {}
}
