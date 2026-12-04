/**
 * **Ce que les autres blocs demandent à la société de faire** — les gestes
 * du bloc `legal-entities`, joués dans l'unité de travail de l'appelant.
 *
 * - `LegalEntities.declare` — déclarer une entité ; l'application crée dans la
 *   même transaction ses réglages de facturation et de prélèvement
 *   (`plan-legal-entities.md`, § 9 bis a).
 * - `CreditorFreeze.markFirstMandateIssued` — pose le gel du titulaire à la
 *   frappe d'un premier mandat, sous le verrou de la ligne de l'entité
 *   (`FOR NO KEY UPDATE`), et fait monter sa `version` quand le gel se pose :
 *   un changement de compte concurrent échoue au lieu de passer derrière.
 */
export { CreditorFreeze } from "./creditor-freeze.js";
export { LegalEntities } from "./legal-entities.js";
