/**
 * **Ce que la société dit d'elle-même** — les faits `legal_entity.*` de
 * l'identité et du compte créancier, publiés par le bloc `legal-entities`
 * sous le sujet `legal_entity`.
 *
 * Les faits gardent leur nom, leur valeur de type et leur sujet : ce sont
 * des valeurs écrites. Ceux de la facturation et du prélèvement restent
 * publiés par l'application, sous le même sujet (`plan-legal-entities.md`,
 * § 4.5).
 */
export {
  LEGAL_ENTITY_FACTS,
  LEGAL_ENTITY_SUBJECT,
} from "../../entity/domain/events/legal-entity-facts.js";
