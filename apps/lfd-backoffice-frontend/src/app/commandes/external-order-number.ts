import { EXTERNAL_ORDER_NUMBER_ERRORS, EXTERNAL_ORDER_NUMBER_MAX_LENGTH } from '@lfd/contracts';
import { httpErrorCode, httpErrorMessage } from '@lfd/endpoints';

/**
 * **La référence de commande donnée par le client** — le numéro du bon de
 * commande que son logiciel d'achats émet, recopié sur nos papiers. Le mot de
 * l'équipe (décidé par Hugo le 2026-12-01) : jamais « n° de commande », qui
 * est le nôtre, ni « référence client », qui est l'encart du dossier société.
 */
export const EXTERNAL_ORDER_NUMBER_LABEL = 'Réf. de commande donnée par le client';

/** Sous le champ : ce que c'est, et qu'il est facultatif. */
export const EXTERNAL_ORDER_NUMBER_HINT = `Le numéro du bon de commande du client, recopié sur nos documents. ${String(EXTERNAL_ORDER_NUMBER_MAX_LENGTH)} caractères au plus.`;

/** Trop longue pour être acceptée : dit avant l'envoi, le serveur reste juge. */
export function externalOrderNumberLengthIssue(value: string): string | null {
  return value.trim().length > EXTERNAL_ORDER_NUMBER_MAX_LENGTH
    ? `La référence de commande tient en ${String(EXTERNAL_ORDER_NUMBER_MAX_LENGTH)} caractères au plus.`
    : null;
}

/**
 * La référence dans la charge de la passation — omise quand la société n'en
 * donne pas (le serveur refuserait) ou quand le champ est vide.
 */
export function externalOrderNumberPayloadOf(
  accepted: boolean,
  value: string,
): { readonly externalOrderNumber?: string } {
  const trimmed = value.trim();
  return accepted && trimmed !== '' ? { externalOrderNumber: trimmed } : {};
}

/**
 * Le refus d'une correction, dit en clair sous le champ. Le serveur nomme la
 * facture ou le devis qui fige la référence : son message est gardé. Le refus
 * « réglage décoché » est redit dans les mots de l'écran, avec le geste qui en
 * sort.
 */
export function externalOrderNumberRefusalOf(error: unknown): string {
  if (httpErrorCode(error) === EXTERNAL_ORDER_NUMBER_ERRORS.notAccepted) {
    return 'Ce client ne donne pas de référence de commande : cochez « Ce client donne une référence de commande » sur sa fiche, ou videz le champ.';
  }
  return httpErrorMessage(error, 'La référence de commande n’a pas été enregistrée.');
}
