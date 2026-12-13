import type { SizeChart } from "../entities/size-chart.js";

/**
 * Le port d'**écriture** de la grille : il rend l'agrégat et le reprend en
 * entier. Aucune écriture ciblée (`setSizeRetired(id, code)`) : la règle
 * vivrait alors dans l'appelant, donc nulle part pour le suivant.
 */
export abstract class SizeChartRepository {
  /** La grille, supprimées comprises (c'est l'agrégat qui les refuse), ou `null`. */
  abstract load(id: string): Promise<SizeChart | null>;

  abstract save(chart: SizeChart): Promise<void>;
}
