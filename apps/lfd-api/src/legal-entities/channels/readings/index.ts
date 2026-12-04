/**
 * **Ce que la société sait répondre** — les lectures nommées du bloc
 * `legal-entities`, que les autres blocs composent sans lire
 * `legal_entities.legal_entities`. Un port étroit par capacité :
 *
 * - `PrintableIdentity` — l'identité imprimable d'une entité ;
 * - `EntitiesInService` — les entités qui ne sont pas archivées ;
 * - `CreditorAccountOf` — l'ICS et le compte créancier confirmé, IBAN entier ;
 * - `EntityNames` — la raison sociale de plusieurs entités, en un lot ;
 * - `EntityIds` — les identifiants de toutes les entités, archivées comprises ;
 * - `EntityLogo` — la clé de stockage du logo, jamais servie au client ;
 * - `EntityRecords` — la fiche de la société pour l'écran, archivées comprises,
 *   l'IBAN réduit à quatre caractères.
 *
 * Cf. `documentation/comptabilite/facturation/plan-legal-entities.md`, § 2.1 et
 * § 9 bis b.
 */
export { CreditorAccountOf, type CreditorAccountView } from "./creditor-account-of.js";
export { EntitiesInService } from "./entities-in-service.js";
export { EntityIds } from "./entity-ids.js";
export { EntityLogo } from "./entity-logo.js";
export { EntityNames } from "./entity-names.js";
export {
  EntityRecords,
  type EntityRecord,
  type PendingCreditorAccountRecord,
} from "./entity-records.js";
export { PrintableIdentity, type PrintableIdentityView } from "./printable-identity.js";
