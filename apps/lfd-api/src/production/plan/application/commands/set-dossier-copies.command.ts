import type { DossierCopyCounts } from "../../domain/entities/dossier-copy-settings.js";

/**
 * Les nombres posés à l'écran. `crates` et `pickupTable` sont facultatifs :
 * un écran servi avant la partie (« récupération de contenant », « tableau
 * des retraits particuliers ») ne l'envoie pas, et le nombre enregistré reste.
 */
export type DossierCopiesInput = Omit<DossierCopyCounts, "crates" | "pickupTable"> & {
  readonly crates?: number | undefined;
  readonly pickupTable?: number | undefined;
};

/** Régler les exemplaires du dossier pour la maison (Réglages › Production). */
export class SetDossierCopiesCommand {
  constructor(
    readonly copies: DossierCopiesInput,
    readonly staffUserId: string,
  ) {}
}
