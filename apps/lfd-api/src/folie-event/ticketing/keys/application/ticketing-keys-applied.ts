import { Injectable, Logger } from "@nestjs/common";

import { TicketingKeysNotAppliedError } from "../domain/key-errors.js";
import { TicketingKeysUpkeep } from "../domain/ports/ticketing-keys-upkeep.js";

/**
 * **Un geste sur une clé, appliqué à ce serveur** (`plan-cles-des-billets.md`,
 * § 4). Attendu par le gestionnaire, et non confié à `AfterCommit`, qui avale
 * les échecs : une clé retirée que le serveur accepte encore doit se dire.
 */
@Injectable()
export class TicketingKeysApplied {
  private readonly logger = new Logger(TicketingKeysApplied.name);

  constructor(private readonly keys: TicketingKeysUpkeep) {}

  /**
   * À appeler hors transaction, le geste validé — ou rejoué.
   *
   * @throws {TicketingKeysNotAppliedError} la relecture a échoué.
   */
  async confirm(): Promise<void> {
    try {
      await this.keys.refresh();
    } catch (error: unknown) {
      this.logger.error("Un geste sur les clés de la billetterie n'est pas appliqué.", error);
      throw new TicketingKeysNotAppliedError(error);
    }
  }
}
