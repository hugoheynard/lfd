import type { OpenToBuy } from "../entities/open-to-buy.js";

/**
 * Le port du budget d'une saison. Il ne se verrouille pas lui-même : le geste
 * charge d'abord la saison, qui tient le verrou.
 */
export abstract class OpenToBuyRepository {
  /** Une saison dont rien n'est réglé rend un budget vide. */
  abstract load(seasonId: string): Promise<OpenToBuy>;

  abstract save(openToBuy: OpenToBuy): Promise<void>;
}
