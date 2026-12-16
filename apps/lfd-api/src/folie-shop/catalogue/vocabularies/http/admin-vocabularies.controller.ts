import type { FolieShopVocabulariesView } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { GetVocabulariesQuery, type VocabulariesView } from "../application/get-vocabularies.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les vocabulaires de l'écran** — grilles, couleurs, catégories en service
 * et listes fermées de la fiche textile, en un appel : un écran du catalogue
 * s'ouvre sur deux lectures, sa page et celle-ci (`plan-catalogue.md`, § 8.0).
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/vocabularies`.
 */
@Controller("admin/vocabularies")
@AdminSurface("folie_shop_catalogue")
export class AdminVocabulariesController {
  constructor(private readonly queries: QueryBus) {}

  @Get()
  @AgentRead("Les grilles, couleurs, catégories et listes textiles de la Folie Shop, en un appel")
  vocabularies(): Promise<FolieShopVocabulariesView> {
    return this.queries.execute<GetVocabulariesQuery, VocabulariesView>(new GetVocabulariesQuery());
  }
}
