import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Clock } from "../../../../platform/time/clock.js";
import { OpenSessions } from "../../../programme/channels/index.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { SeatReturn } from "../../seats/domain/seat-claim.js";
import { SelectionReader } from "../domain/ports/selection.reader.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { SelectionSecrets } from "../domain/ports/selection-secrets.js";
import { SelectionNotFoundError } from "../domain/selection-errors.js";
import { assertSecretOpens } from "./selection-support.js";

export class ReleaseHoldCommand {
  constructor(
    readonly selectionId: string,
    readonly secret: string | null,
    readonly holdId: string,
  ) {}
}

/**
 * **Retirer une ligne de sa sélection** (`plan-e4.md`, § 9) : ses places
 * reviennent à la vente. Refait, le geste ne fait rien. Dans l'ordre des
 * verrous : l'événement en partage, la sélection, la jauge, la garde — et seule
 * une garde encore `held` rend ses places.
 */
@CommandHandler(ReleaseHoldCommand)
export class ReleaseHoldHandler implements ICommandHandler<ReleaseHoldCommand, void> {
  constructor(
    private readonly reader: SelectionReader,
    private readonly sessions: OpenSessions,
    private readonly selections: SelectionRepository,
    private readonly stock: SeatStock,
    private readonly secrets: SelectionSecrets,
    private readonly unitOfWork: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  /**
   * @throws {SelectionNotFoundError} le secret n'ouvre pas la sélection.
   * @throws {SelectionClosedError} la sélection est en cours de paiement ou close.
   * @throws {InvalidSelectionError} la ligne n'est pas de cette sélection.
   */
  async execute({ selectionId, secret, holdId }: ReleaseHoldCommand): Promise<void> {
    const seen = assertSecretOpens(this.secrets, await this.reader.byId(selectionId), secret);
    const at = this.clock.now();
    const target = seen.holds.find(({ id }) => id === holdId);
    await this.unitOfWork.run(async () => {
      if (target !== undefined) {
        await this.sessions.of(target.sessionId);
      }
      const selection = await this.selections.loadForUpdate(selectionId);
      if (selection === null) {
        throw new SelectionNotFoundError();
      }
      const released = selection.release(holdId, at);
      if (released === null) {
        return;
      }
      const { sessionId, ticketTypeId, count } = released;
      await this.stock.giveBack(
        SeatReturn.of({
          legalEntityId: seen.legalEntityId,
          sessionId,
          lines: [{ ticketTypeId, count }],
        }),
      );
      await this.selections.save(selection);
    });
  }
}
