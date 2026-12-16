import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { refuseVirtualKits } from "../../kit/application/virtual-kit-guard.js";
import { keepLocations, keptAt } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { TransferReservations } from "../domain/ports/transfer-reservations.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { assertRoute } from "../domain/services/transfer-route.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class PrepareTransferCommand {
  constructor(readonly transferId: string) {}
}

/**
 * **Prépare** un transfert : ses pièces sont réservées à l'origine, et ne partent
 * plus dans un panier pendant qu'on fait le carton (`plan-stock.md`, § 5.7). Le
 * trajet se revérifie : un emplacement a pu être archivé depuis le brouillon, et
 * un article devenir un kit virtuel, dont les composants ne sont pas au transfert.
 * Les deux emplacements sont gardés en l'état : un archivage lancé en même temps
 * voit ce transfert, ou le fait refuser.
 *
 * @throws {StockUnavailableError} une ligne dépasse le disponible ; rien n'est réservé.
 */
@CommandHandler(PrepareTransferCommand)
export class PrepareTransferHandler implements ICommandHandler<PrepareTransferCommand, void> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly locations: StockLocationRepository,
    private readonly reservations: TransferReservations,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
    private readonly kits: VirtualKitsReader,
  ) {}

  execute(command: PrepareTransferCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.prepared,
      async (transfer) => {
        const { originId, destinationId } = transfer;
        const kept = await keepLocations(this.locations, [originId, destinationId]);
        assertRoute(keptAt(kept, originId), keptAt(kept, destinationId));
        await refuseVirtualKits(
          this.kits,
          transfer.lines.map(({ sku }) => sku),
          "moved",
        );
        transfer.prepare(this.clock.now());
        await this.reservations.hold(transfer.id, transfer.originId, transfer.lines);
        return { pieces: transfer.pieces };
      },
    );
  }
}
