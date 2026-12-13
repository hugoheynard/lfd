import type { ColourNameHolder } from "../services/colour-name.js";

/**
 * Le port de lecture qui sert l'unicité du nom : « quelle couleur non
 * supprimée porte déjà cette clé ? ». Étroit (ISP) : le geste n'a besoin que
 * de ça, ni de la liste ni de l'agrégat.
 */
export abstract class ColourNameHolders {
  abstract holderOf(nameKey: string): Promise<ColourNameHolder | null>;
}
