import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import {
  STOCK_GESTURE_FACTS,
  STOCK_LOCATION_SUBJECT,
} from "../../shared/domain/stock-gesture-facts.js";
import { binMovePosting, type BinMoveLine } from "../domain/bin-move.js";

export interface MoveBetweenBinsPayload {
  readonly locationId: string;
  readonly lines: readonly BinMoveLine[];
}

export class MoveBetweenBinsCommand {
  constructor(
    readonly payload: MoveBetweenBinsPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Ranger une réception entière tient en un geste : la transaction grandit avec lui. */
const BIN_MOVE_TIMEOUT_MS = 30_000;

/**
 * **Range** des pièces d'une adresse à une autre du même emplacement
 * (`plan-stock.md`, § 5.2) : immédiat, tracé par le registre et un fait. Une
 * pièce réservée se range comme une autre. L'id rendu est la source des
 * mouvements.
 *
 * @throws {StockShortageError} l'adresse de départ ne tient pas assez de pièces.
 */
@CommandHandler(MoveBetweenBinsCommand)
export class MoveBetweenBinsHandler implements ICommandHandler<MoveBetweenBinsCommand, string> {
  constructor(
    private readonly locations: StockLocationRepository,
    private readonly postings: StockPostings,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: MoveBetweenBinsCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.stock-bins.move",
        subject: intentSubject("folie-shop-stock-bins", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(() => this.move(command.payload, seal), { timeoutMs: BIN_MOVE_TIMEOUT_MS }),
    );
  }

  private async move(
    { locationId, lines }: MoveBetweenBinsPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const location = await requireLocation(this.locations, locationId);
    const id = this.ids.next();
    await this.postings.post({ type: "bin_move", id }, binMovePosting(locationId, lines));
    await this.journal.append({
      type: STOCK_GESTURE_FACTS.binsMoved,
      subjectType: STOCK_LOCATION_SUBJECT,
      subjectId: location.id,
      payload: {
        subjectLabel: location.name,
        movementSourceId: id,
        lines: lines.map(({ sku, fromBinId, toBinId, quantity }) => ({
          sku,
          fromBinId,
          toBinId,
          quantity,
        })),
      },
    });
    await seal(id);
    return id;
  }
}
