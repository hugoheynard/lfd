import type { DossierCopySettings } from "../entities/dossier-copy-settings.js";

/** L'auteur d'un réglage : l'id de fiche, et son nom figé (`null` : la fiche n'en porte pas). */
export interface DossierCopySettingsAuthor {
  readonly staffUserId: string;
  readonly name: string | null;
}

/** Port d'**écriture** des exemplaires du dossier : une ligne, remplacée, auteur figé. */
export abstract class DossierCopySettingsRepository {
  abstract save(
    settings: DossierCopySettings,
    at: Date,
    author: DossierCopySettingsAuthor,
  ): Promise<void>;
}
