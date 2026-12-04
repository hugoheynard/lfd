import type { PrintableIdentityView } from "./printable-identity.js";

/**
 * **Les entités en service** — celles qui ne sont pas archivées, la plus
 * ancienne d'abord. C'est la question de qui cherche « l'émetteur » sans en
 * avoir un en main (le mandat d'un client, la facturation du mois) : la
 * réponse dit combien il y en a, et c'est à lui de refuser s'il y en a deux.
 */
export abstract class EntitiesInService {
  abstract list(): Promise<readonly PrintableIdentityView[]>;
}
