import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  CREATED_ID_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../../platform/journal/journal.js";
import { Season, type SeasonDetails } from "../domain/entities/season.js";
import { SeasonRepository } from "../domain/ports/season.repository.js";
import { SEASON_FACTS } from "../domain/season-facts.js";
import { inscribe } from "./season-support.js";

export class DeclareSeasonCommand {
  constructor(
    readonly details: SeasonDetails,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/** Déclare une saison, sans produit, et rend son identifiant (`plan-stock.md`, § 10.3 bis). */
@CommandHandler(DeclareSeasonCommand)
export class DeclareSeasonHandler implements ICommandHandler<DeclareSeasonCommand, string> {
  constructor(
    private readonly seasons: SeasonRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly intents: OncePerIntent,
  ) {}

  execute({ details, staffUserId, intentKey }: DeclareSeasonCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.season.declare",
        subject: intentSubject("folie-shop-season", details),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const season = Season.declare({ id: this.ids.next(), ...details });
          await this.seasons.save(season);
          await inscribe(this.journal, season, SEASON_FACTS.declared, { ...season.days });
          await seal(season.id);
          return season.id;
        }),
    );
  }
}
