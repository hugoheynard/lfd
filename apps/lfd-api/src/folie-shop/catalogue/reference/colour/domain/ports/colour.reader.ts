import type { LocalizedText } from "../../../../shared/domain/localized-text.js";
import type { ListedReferenceStatus } from "../../../../shared/domain/reference-status.js";

/** Une couleur telle que l'écran d'administration la lit. */
export interface ColourView {
  readonly id: string;
  readonly name: LocalizedText;
  /** `#RRGGBB`, en majuscules. */
  readonly hex: string;
  readonly status: ListedReferenceStatus;
}

/**
 * Le port de **lecture** des couleurs, distinct du dépôt (ISP). Les couleurs
 * supprimées n'y paraissent pas.
 */
export abstract class ColourReader {
  /** Les couleurs d'un statut, par nom français. */
  abstract list(status: ListedReferenceStatus): Promise<readonly ColourView[]>;

  /** Une couleur non supprimée, ou `null`. */
  abstract one(id: string): Promise<ColourView | null>;
}
