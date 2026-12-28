/**
 * **Le tirage d'un code court** de billet, au hasard dans l'alphabet sans
 * caractère ambigu (`TICKET_CODE_ALPHABET`). Un port : l'aléa n'entre pas
 * dans le domaine. Un code déjà pris (une chance sur 31⁸ par billet) fait
 * échouer l'émission sur `ticket_code_key`, et rien n'est écrit.
 */
export abstract class TicketCodes {
  abstract next(): string;
}
