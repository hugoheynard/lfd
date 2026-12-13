/**
 * Le plus grand entier qu'une colonne `INTEGER` de Postgres tient (32 bits
 * signés). Un rang, une dimension ou un poids au-delà passerait le domaine puis
 * ferait échouer l'écriture en erreur technique : le domaine le refuse avant,
 * par une erreur qui nomme le champ.
 */
export const STORED_INTEGER_MAX = 2_147_483_647;
