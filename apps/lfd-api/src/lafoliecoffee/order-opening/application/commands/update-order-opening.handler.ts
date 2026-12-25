import type { OrderOpeningPatch } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { AfterCommit } from "../../../../platform/database/after-commit.js";
import { PublicSettingsEdgeCache } from "../../../shared/public-settings-cache/domain/ports/public-settings-edge-cache.js";
import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StaffDirectory } from "../../../account/domain/ports/staff-directory.js";
import { authorOf } from "../../../feature-access/application/feature-access-author.js";
import { OrderOpening, type OrderOpeningState } from "../../domain/order-opening.js";
import { OrderOpeningUpdatedEvent } from "../../domain/order-opening.events.js";
import { ChosenOperationReader } from "../../domain/ports/chosen-operation.reader.js";
import { OrderOpeningReader } from "../../domain/ports/order-opening.reader.js";
import { OrderOpeningRepository } from "../../domain/ports/order-opening.repository.js";
import type { ChosenOperation } from "../../domain/public-operation-choice.js";
import { UpdateOrderOpeningCommand } from "./update-order-opening.command.js";

/** Aucune opération connue : tout choix d'opération se refuse. */
const NO_KNOWN_OPERATION: ChosenOperationReader = { find: () => Promise.resolve(null) };

/**
 * Pose le réglage d'ouverture. L'état remplacé est relu DANS la transaction :
 * un patch ne dit qu'une case, et l'autre doit être celle qui est écrite, pas
 * celle qu'un écran a vue. L'écriture et sa trace partent ensemble.
 *
 * Les réglages publics gardés par Workers Cache sont purgés **après** la
 * validation (`AfterCommit`) : une écriture refusée ne purge rien, et l'échec
 * de la purge est journalisé sans retenir l'écriture.
 */
@CommandHandler(UpdateOrderOpeningCommand)
export class UpdateOrderOpeningHandler implements ICommandHandler<UpdateOrderOpeningCommand, void> {
  constructor(
    private readonly reader: OrderOpeningReader,
    private readonly settings: OrderOpeningRepository,
    private readonly staff: StaffDirectory,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly afterCommit: AfterCommit,
    private readonly edge: PublicSettingsEdgeCache,
    // Facultatif pour les doubles des suites ; Nest l'injecte toujours.
    private readonly operations: ChosenOperationReader = NO_KNOWN_OPERATION,
  ) {}

  async execute(command: UpdateOrderOpeningCommand): Promise<void> {
    const author = await authorOf(this.staff, command.staffUserId);
    await this.uow.run(async () => {
      const previous = OrderOpening.stateOf(await this.reader.current());
      const next = OrderOpening.pose({
        current: previous,
        patch: command.patch,
        at: this.clock.now(),
        author,
        operation: await this.chosenBy(command.patch, previous),
      });
      // Rejouer le geste (ou redire l'état courant) ne change rien : ni
      // écriture, ni fait au journal, ni purge des réglages publics.
      if (!next.changes(previous)) {
        return;
      }
      await this.settings.put(next);
      await this.events.publishTraced(new OrderOpeningUpdatedEvent(next, previous));
      this.afterCommit.defer(() => this.edge.purge(), "order-opening.edge-purge");
    });
  }

  /** L'opération que le patch choisit, lue seulement si elle change ; `null` = inconnue, ou aucune. */
  private chosenBy(
    patch: OrderOpeningPatch,
    current: OrderOpeningState,
  ): Promise<ChosenOperation | null> {
    return OrderOpening.choosesOperation(current, patch) && patch.b2cOperationKey !== null
      ? this.operations.find(patch.b2cOperationKey)
      : Promise.resolve(null);
  }
}
