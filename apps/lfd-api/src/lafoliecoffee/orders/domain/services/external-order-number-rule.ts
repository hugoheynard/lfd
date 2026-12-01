import { ExternalOrderNumberNotAcceptedError } from "../errors/external-order-number-errors.js";
import { ExternalOrderNumber } from "../value-objects/external-order-number.js";

/**
 * **La règle d'une référence saisie** (§ 2 et § 3) — partagée par la passation
 * et la correction : vide, il n'y en a pas, et c'est toujours permis ;
 * posée, elle demande le réglage coché pour la société qui commande.
 *
 * @param accepted le réglage de la société de la commande (`ExternalOrderNumberPolicy`).
 * @throws {InvalidExternalOrderNumberError} une référence mal formée.
 * @throws {ExternalOrderNumberNotAcceptedError} une référence pour une société qui n'en donne pas.
 */
export function externalOrderNumberFor(
  entered: string | null | undefined,
  accepted: boolean,
): ExternalOrderNumber | null {
  const number = ExternalOrderNumber.entered(entered);
  if (number !== null && !accepted) {
    throw new ExternalOrderNumberNotAcceptedError();
  }
  return number;
}
