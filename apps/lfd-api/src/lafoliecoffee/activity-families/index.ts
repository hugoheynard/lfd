/**
 * La porte des familles d'activité (`activity-families/`) : ce qu'un autre
 * contexte du commerce peut leur demander. Ce fichier ne fait que réexporter.
 */

/**
 * ## Ce que les familles d'activité savent répondre
 *
 * Le catalogue en vigueur : ses cases dans l'ordre de l'écran (les familles,
 * puis « Autre activité », puis « Activité non renseignée »), et la case d'un
 * code NAF tel que la base le porte.
 */
export { ActivityFamiliesReading } from "./domain/ports/activity-families.reading.js";
export { ActivityFamiliesModule } from "./activity-families.module.js";
export {
  ActivityFamilyCatalog,
  type ActivityCell,
} from "./domain/entities/activity-family-catalog.js";
export { OTHER_ACTIVITY, UNKNOWN_ACTIVITY } from "./domain/entities/activity-family.js";
