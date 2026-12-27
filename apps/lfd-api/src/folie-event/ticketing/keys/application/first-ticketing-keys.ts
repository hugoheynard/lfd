import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TicketingKeyMaker } from "../domain/ports/ticketing-key-maker.js";
import { TicketingKeyRingRepository } from "../domain/ports/ticketing-key-ring.repository.js";
import type { TicketingKeyPurpose } from "../domain/ticketing-key.js";

/**
 * **La première clé d'un usage, créée par le serveur**
 * (`plan-cles-des-billets.md`, § 4). Une transaction par usage : le verrou, la
 * relecture, puis l'insertion seulement s'il n'existe aucune ligne. Deux
 * instances qui démarrent ensemble n'en créent donc qu'une.
 */
@Injectable()
export class FirstTicketingKeys {
  constructor(
    private readonly rings: TicketingKeyRingRepository,
    private readonly maker: TicketingKeyMaker,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /** À appeler hors transaction. Sans effet sur un usage qui a déjà une clé. */
  async createFor(purposes: readonly TicketingKeyPurpose[]): Promise<void> {
    for (const purpose of purposes) {
      await this.unitOfWork.run(async () => {
        const ring = await this.rings.loadForUpdate(purpose);
        if (ring.createFirst(this.maker, this.clock.now())) {
          await this.rings.save(ring);
        }
      });
    }
  }
}
