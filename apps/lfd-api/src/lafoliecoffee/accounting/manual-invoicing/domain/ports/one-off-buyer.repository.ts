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
