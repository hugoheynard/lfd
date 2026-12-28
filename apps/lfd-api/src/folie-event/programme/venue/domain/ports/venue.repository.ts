import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { Venue } from "../entities/venue.js";

/** Le port d'écriture : l'agrégat entre et sort, dans le périmètre de la personne. */
export abstract class VenueRepository {
  /** Le lieu, sa ligne verrouillée jusqu'à la fin du geste ; `null` s'il n'existe pas ou est hors périmètre. */
  abstract load(id: string, scope: CompanyScope): Promise<Venue | null>;

  abstract save(venue: Venue, scope: CompanyScope): Promise<void>;
}
