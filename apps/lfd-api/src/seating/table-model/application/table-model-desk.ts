import { Injectable } from "@nestjs/common";
import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { SeatingJournal, type SeatingJournalEntry } from "../../journal/seating-journal.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import type { TableModel } from "../domain/entities/table-model.js";
import { TableModelNotFoundError } from "../domain/errors/table-model-errors.js";
import { TableModelRepository } from "../domain/ports/table-model.repository.js";

/** Le fait d'un geste sur un modèle : son lieu et ses places, jamais son nom. */
export function tableModelFact(model: TableModel, type: JournalFactType): SeatingJournalEntry {
  return {
    type,
    subjectType: "seating_table_model",
    subjectId: model.id,
    payload: {
      placeType: model.place.type,
      placeId: model.place.id,
      seatCount: model.toPersistence().seats,
    },
  };
}

/** Ce que les gestes sur un modèle existant partagent : le mur de SON lieu, le verrou, la trace. */
@Injectable()
export class TableModelDesk {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly models: TableModelRepository,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * @param work rend `false` si rien n'a changé : rien ne s'écrit, rien ne s'inscrit.
   * @throws {TableModelNotFoundError} inconnu, ou d'un lieu hors du mur.
   */
  async change(
    target: { readonly id: string; readonly staffUserId: string },
    type: JournalFactType,
    work: (model: TableModel) => boolean,
  ): Promise<void> {
    await this.uow.run(async () => {
      const model = await this.models.load(target.id);
      if (model === null || !(await this.walls.managesPlace(model.place, target.staffUserId))) {
        throw new TableModelNotFoundError();
      }
      if (work(model)) {
        await this.models.save(model, await this.journal.trace(tableModelFact(model, type)));
      }
    });
  }
}
