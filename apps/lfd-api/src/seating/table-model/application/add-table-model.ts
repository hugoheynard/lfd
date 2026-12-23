import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { intentSubject } from "../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../platform/intent/once-per-intent.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { SEATING_FACTS, SeatingJournal } from "../../journal/seating-journal.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { TableModel, type TableModelDescription } from "../domain/entities/table-model.js";
import { TableModelRepository } from "../domain/ports/table-model.repository.js";
import { tableModelFact } from "./table-model-desk.js";

export class AddSeatingTableModelCommand {
  constructor(
    readonly place: SeatingRef,
    readonly description: TableModelDescription,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Ajoute un modèle à la bibliothèque d'un lieu géré. Le double clic n'en crée qu'un. */
@CommandHandler(AddSeatingTableModelCommand)
export class AddSeatingTableModelHandler implements ICommandHandler<
  AddSeatingTableModelCommand,
  string
> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly models: TableModelRepository,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  async execute({ place, description, staffUserId, intentKey }: AddSeatingTableModelCommand) {
    await this.walls.assertPlace(place, staffUserId);
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "seating.table_model.add",
        subject: intentSubject("seating-table-model", place, description),
      },
      CREATED_ID_REPLAY,
      async (seal) => {
        const model = TableModel.add({ id: this.ids.next(), place }, description);
        await this.uow.run(async () => {
          const ticket = await this.journal.trace(
            tableModelFact(model, SEATING_FACTS.tableModelAdded),
          );
          await this.models.save(model, ticket);
          await seal(model.id);
        });
        return model.id;
      },
    );
  }
}
