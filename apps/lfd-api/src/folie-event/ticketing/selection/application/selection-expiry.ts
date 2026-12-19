import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { OpenSessions } from "../../../programme/channels/index.js";
import { SeatStock } from "../../seats/domain/ports/seat-stock.js";
import { SelectionReader } from "../domain/ports/selection.reader.js";
import { SelectionRepository } from "../domain/ports/selection.repository.js";
import { seatReturnsOfHolds } from "../domain/released-seats.js";

/**
 * **Rendre les places d'une sélection échue** (`plan-e4.md`, § 5.2), chacune
 * dans sa propre transaction courte, dans l'ordre unique des verrous
 * (`plan-e5.md`, § 6.0) : l'événement en partage (par `OpenSessions`), la
 * sélection, la jauge, les gardes. Le balayage, la prise refusée « complet »
 * et l'ouverture d'une sélection par le même acheteur passent tous par ici.
 */
@Injectable()
export class SelectionExpiry {
  constructor(
    private readonly reader: SelectionReader,
    private readonly sessions: OpenSessions,
    private readonly selections: SelectionRepository,
    private readonly stock: SeatStock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  /** @returns le nombre de sélections que cet appel a fait échoir. */
  async expireAll(selectionIds: readonly string[], at: Date): Promise<number> {
    let expired = 0;
    // L'une après l'autre : chacune tient ses verrous le moins longtemps possible.
    for (const selectionId of selectionIds) {
      if (await this.expire(selectionId, at)) {
        expired += 1;
      }
    }
    return expired;
  }

  /** @returns `false` : pas encore échue, déjà close ou inconnue — rien n'est écrit. */
  async expire(selectionId: string, at: Date): Promise<boolean> {
    const seen = await this.reader.byId(selectionId);
    if (seen === null) {
      return false;
    }
    return this.unitOfWork.run(async () => {
      // Toutes les séances d'une sélection sont du même événement : une suffit à le verrouiller.
      const first = seen.holds[0];
      if (first !== undefined) {
        await this.sessions.of(first.sessionId);
      }
      const selection = await this.selections.loadForUpdate(selectionId);
      const released = selection?.expire(at) ?? null;
      if (selection === null || released === null) {
        return false;
      }
      for (const seats of seatReturnsOfHolds(seen.legalEntityId, released)) {
        await this.stock.giveBack(seats);
      }
      await this.selections.save(selection);
      return true;
    });
  }
}
