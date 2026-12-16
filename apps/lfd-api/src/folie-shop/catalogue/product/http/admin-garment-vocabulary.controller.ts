import type { FolieShopGarmentVocabulary } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import {
  GetGarmentVocabularyQuery,
  type GarmentVocabulary,
} from "../garment/get-garment-vocabulary.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les listes fermées de la fiche textile** — fibres, symboles d'entretien,
 * coupes, pays — avec leurs libellés français (`plan-catalogue.md`, § 5.5) :
 * l'écran les propose telles que le domaine les tient.
 */
@Controller("admin/garment-vocabulary")
@AdminSurface("folie_shop_catalogue")
export class AdminGarmentVocabularyController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les fibres, symboles d'entretien, coupes et pays proposés pour une fiche textile")
  vocabulary(): Promise<FolieShopGarmentVocabulary> {
    return this.queries.execute<GetGarmentVocabularyQuery, GarmentVocabulary>(
      new GetGarmentVocabularyQuery(),
    );
  }
}
