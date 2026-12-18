/**
 * La porte des applications tierces (`third-party-apps/`) : ce qu'un autre
 * contexte du commerce peut leur demander. Ce fichier ne fait que réexporter.
 */

/**
 * ## Ce que la liste des applications tierces sait répondre
 *
 * L'application proposée sous un identifiant, et celle qui porte déjà un nom
 * (sans casse ni espaces) — les archivées ne sont plus proposées.
 */
export {
  ThirdPartyAppChoices,
  type ProposedThirdPartyApp,
} from "./domain/ports/third-party-app-choices.js";
export { ThirdPartyAppsModule } from "./third-party-apps.module.js";
