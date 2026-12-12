import type { OneOffBuyer, OneOffBuyerState } from "../entities/one-off-buyer.js";

/** Un acheteur ponctuel, en écriture : il se crée, il ne se supprime pas. */
export abstract class OneOffBuyerRepository {
  abstract create(buyer: OneOffBuyer): Promise<void>;
}

/** Les acheteurs ponctuels, en lecture. */
export abstract class OneOffBuyersReader {
  /** Ceux demandés qui existent ; un absent n'est pas rendu. */
  abstract byIds(ids: readonly string[]): Promise<readonly OneOffBuyerState[]>;
}

/** Ce que la recherche d'un acheteur ponctuel reçoit. */
export interface OneOffBuyerSearchQuery {
  /** Un morceau du nom, sans égard à la casse. */
  readonly text: string;
  /** Restreindre aux acheteurs saisis pour cette société ; absent : toutes. */
  readonly legalEntityId?: string;
  readonly limit: number;
}

/** Les acheteurs ponctuels déjà saisis, par nom — pour pré-remplir une saisie. */
export abstract class OneOffBuyerSearch {
  /** Les plus récents d'abord. */
  abstract byName(query: OneOffBuyerSearchQuery): Promise<readonly OneOffBuyerState[]>;
}
