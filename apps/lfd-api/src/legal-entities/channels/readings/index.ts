/**
 * **Ce que la société sait répondre** — les lectures nommées du bloc
 * `legal-entities`, que les autres blocs composent sans lire
 * `public.legal_entities`.
 *
 * Le canal publiera, un port étroit par capacité :
 *
 * - `PrintableIdentity` — l'identité imprimable de l'entité (nom, forme,
 *   SIREN, TVA, capital, RCS, adresse) ;
 * - `CreditorAccountOf` — l'ICS et le compte créancier en service ;
 * - `EntitiesInService` — les entités qui ne sont pas archivées ;
 * - `EntityLogo` — le logo de l'entité ;
 * - `EntityRecords` — la fiche de la société pour l'écran, archivées comprises.
 *
 * Vide tant que les lecteurs d'aujourd'hui n'y sont pas rebranchés ; cf.
 * `documentation/comptabilite/facturation/plan-legal-entities.md`, § 2.1 et
 * § 9 bis b.
 */
export {};
