import type { DossierCopySettings } from "../entities/dossier-copy-settings.js";

/**
 * Port de **lecture** des exemplaires du dossier. `null` : personne ne les a
 * réglés — l'appelant applique {@link DossierCopySettings.defaults}.
 */
export abstract class DossierCopySettingsReader {
  abstract current(): Promise<DossierCopySettings | null>;
}
