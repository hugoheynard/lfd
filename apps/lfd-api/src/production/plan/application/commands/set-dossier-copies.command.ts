import type { DossierCopyCounts } from "../../domain/entities/dossier-copy-settings.js";

/** Régler les exemplaires du dossier pour la maison (Réglages › Production). */
export class SetDossierCopiesCommand {
  constructor(
    readonly copies: DossierCopyCounts,
    readonly staffUserId: string,
  ) {}
}
