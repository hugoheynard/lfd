import type { WriteTicket } from "../../../../../platform/journal/scoped-journal.js";
import type { VariantMediaRole } from "../services/variant-visuals.js";

/** L'adresse de chaque usage ; `null` = la déclinaison suit la fiche. */
export type VariantVisualUrls = Readonly<Record<VariantMediaRole, string | null>>;

/**
 * Écriture des photos propres d'une déclinaison : l'état entier des deux usages.
 *
 * Les règles sont jugées avant : la fiche modifiable par `Product`, la
 * déclinaison par l'agrégat. L'unicité par usage est la clé de la table.
 */
export abstract class VariantVisualsRepository {
  /** @throws {UnknownImageError} l'image n'est pas à la médiathèque. */
  abstract replace(
    variantId: string,
    visuals: VariantVisualUrls,
    ticket: WriteTicket,
  ): Promise<void>;
}
