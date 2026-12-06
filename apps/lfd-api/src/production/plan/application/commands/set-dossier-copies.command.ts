import type { DossierCopyCounts } from "../../domain/entities/dossier-copy-settings.js";

/**
 * Les nombres posés à l'écran. `crates` est facultatif : un écran servi avant
 * la partie « récupération de contenant » ne l'envoie pas, et le nombre
 * enregistré reste.
 */
export type DossierCopiesInput = Omit<DossierCopyCounts, "crates"> & {
  readonly crates?: number | undefined;
};

/** Régler les exemplaires du dossier pour la maison (Réglages › Production). */
export class SetDossierCopiesCommand {
  constructor(
    readonly copies: DossierCopiesInput,
    readonly staffUserId: string,
  ) {}
}
