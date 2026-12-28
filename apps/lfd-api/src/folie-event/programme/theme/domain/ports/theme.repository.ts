import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { Theme } from "../entities/theme.js";

/** Le port d'écriture : l'agrégat entre et sort, dans le périmètre de la personne. */
export abstract class ThemeRepository {
  /** Le thème, sa ligne verrouillée jusqu'à la fin du geste ; `null` s'il n'existe pas ou est hors périmètre. */
  abstract load(id: string, scope: CompanyScope): Promise<Theme | null>;

  abstract save(theme: Theme, scope: CompanyScope): Promise<void>;
}
