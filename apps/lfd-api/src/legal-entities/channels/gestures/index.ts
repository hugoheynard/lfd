/**
 * **Ce que les autres blocs demandent à la société de faire** — les gestes
 * du bloc `legal-entities`, joués dans l'unité de travail de l'appelant.
 *
 * Le canal publiera :
 *
 * - `CreditorFreeze.markFirstMandateIssued` — pose le gel du titulaire à la
 *   frappe d'un premier mandat, sous le verrou de la ligne de l'entité
 *   (`FOR NO KEY UPDATE`), et fait monter sa `version` quand le gel se pose :
 *   un changement de compte concurrent échoue au lieu de passer derrière ;
 * - `LegalEntities.declare` — déclarer une entité, dans la transaction de
 *   l'application qui crée ses réglages de facturation et de prélèvement.
 *
 * Vide tant que la frappe n'y passe pas ; cf.
 * `documentation/comptabilite/facturation/plan-legal-entities.md`, § 4.2 et
 * § 9 bis a et c.
 */
export {};
