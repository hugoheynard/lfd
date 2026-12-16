import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { StockLocation } from "../domain/entities/stock-location.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";
import { holdLocation } from "./location-support.js";

export class OpenQuarantineCommand {
  constructor(
    readonly name: string,
    readonly hostId: string,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre une quarantaine d'un entrepôt, sur sa propre adresse `QUARANTAINE`,
 * et rend son identifiant (`plan-stock.md`, § 5.1–5.2) : l'abîmé se range à
 * part, et un inventaire d'étagère n'a jamais à le départager du vendable.
 * Le double clic est tenu par la clé d'intention.
 *
 * @sans-journal le plan ne nomme pas de fait d'emplacement (§ 11) ; la trace
 * du stock est son registre de mouvements.
 */
@CommandHandler(OpenQuarantineCommand)
export class OpenQuarantineHandler implements ICommandHandler<OpenQuarantineCommand, string> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: OpenQuarantineCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.stock-quarantine.open",
        subject: intentSubject("folie-shop-stock-quarantine", {
          name: command.name,
          hostId: command.hostId,
        }),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          // Verrouillé : l'entrepôt ne s'archive pas pendant qu'on ouvre chez lui.
          const host = await holdLocation(this.locations, command.hostId);
          const quarantine = StockLocation.openQuarantine({
            id: this.ids.next(),
            name: command.name,
            host,
            binId: this.ids.next(),
          });
          await this.locations.save(quarantine);
          await seal(quarantine.id);
          return quarantine.id;
        }),
    );
  }
}
