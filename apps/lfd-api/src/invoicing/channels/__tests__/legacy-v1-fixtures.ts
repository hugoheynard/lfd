/**
 * **Le traducteur v1 figé et la ventilation de l'avoir, pour les specs
 * d'équivalence de l'application** : la composition des lignes de
 * l'application (`invoice-document-lines`) doit rendre ce que la traduction
 * d'une pièce v1 rend, et un échantillon d'avoir se ventile comme
 * l'émission le ferait. Surface de test seulement — l'application n'appelle
 * ni l'un ni l'autre en production.
 */
export { translateV1Lines, translateV1State } from "../../invoice/legacy-v1/translate-v1-body.js";
export { v1Euros } from "../../invoice/legacy-v1/v1-frozen-wording.js";
export { legacyV1State } from "../../invoice/legacy-v1/__tests__/v1-fixtures.js";
export { refundCreditNote } from "../../invoice/domain/services/refund-credit-note.js";
