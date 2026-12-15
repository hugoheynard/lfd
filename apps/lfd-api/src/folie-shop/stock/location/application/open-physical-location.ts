import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { StockLocation, type PhysicalOpening } from "../domain/entities/stock-location.js";
import { StockLocationRepository } from "../domain/ports/stock-location.repository.js";

export type PhysicalLocationKind = "warehouse" | "shop";

const OPENINGS: Readonly<Record<PhysicalLocationKind, (input: PhysicalOpening) => StockLocation>> =
  {
    warehouse: (input) => StockLocation.openWarehouse(input),
    shop: (input) => StockLocation.openShop(input),
  };

export class OpenPhysicalLocationCommand {
  constructor(
    readonly kind: PhysicalLocationKind,
    readonly name: string,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre un entrepôt ou une boutique, avec son adresse `GENERAL`, et rend son
 * identifiant (`plan-stock.md`, § 5.1–5.2). Deux emplacements du même nom
 * sont permis : le double clic est tenu par la clé d'intention, scellée dans
 * la transaction de l'écriture.
 *
 * @sans-journal le plan ne nomme pas de fait d'emplacement (§ 11) ; la trace
 * du stock est son registre de mouvements.
 */
@CommandHandler(OpenPhysicalLocationCommand)
export class OpenPhysicalLocationHandler implements ICommandHandler<
  OpenPhysicalLocationCommand,
  string
> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: OpenPhysicalLocationCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.stock-location.open",
        subject: intentSubject("folie-shop-stock-location", {
          kind: command.kind,
          name: command.name,
        }),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const location = OPENINGS[command.kind]({
          id: this.ids.next(),
          name: command.name,
          binId: this.ids.next(),
        });
        await this.uow.run(async () => {
          await this.locations.save(location);
          await seal(location.id);
        });
        return location.id;
      },
    );
  }
}
