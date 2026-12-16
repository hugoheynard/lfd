import { Injectable } from "@nestjs/common";

import { OrderSeasons } from "../../../purchase-order/domain/ports/order-seasons.js";
import { SeasonRepository } from "../domain/ports/season.repository.js";
import { requireSeason } from "./season-support.js";

/** Les saisons, pour les commandes. */
@Injectable()
export class LockableOrderSeasons extends OrderSeasons {
  constructor(private readonly seasons: SeasonRepository) {
    super();
  }

  async openCode(seasonId: string): Promise<string> {
    const season = await requireSeason(this.seasons, seasonId);
    season.assertActive();
    return season.code;
  }

  async code(seasonId: string): Promise<string> {
    return (await requireSeason(this.seasons, seasonId)).code;
  }
}
