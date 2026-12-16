import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import type { LegalEntityRecordView } from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  GetLegalEntityRecordQuery,
  ListLegalEntityRecordsQuery,
} from "../application/queries/legal-entity-queries.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La fiche de la société, servie par la société** — la liste et une fiche,
 * sans rien du commerce (`LegalEntityRecordView`).
 *
 * Une adresse NEUVE, `admin/legal-entities` : `GET admin/accounting/legal-entities`
 * reste au commerce, qui y sert la vue composée (prélèvement, facturation)
 * qu'un écran en ligne lit. Même surface que les écrans voisins de l'entité.
 */
@Controller("admin/legal-entities")
// Lu par l'espace Finance seul : le droit est `company_finance`.
@AdminSurface("company_finance")
export class AdminLegalEntityRecordsController {
  constructor(private readonly queries: QueryBus) {}

  /** Toutes les sociétés, archivées comprises, celles en service d'abord. */
  @Get()
  @AgentRead("Les sociétés de l'entreprise, archivées comprises, sans réglages de facturation")
  list(): Promise<readonly LegalEntityRecordView[]> {
    return this.queries.execute<ListLegalEntityRecordsQuery, readonly LegalEntityRecordView[]>(
      new ListLegalEntityRecordsQuery(),
    );
  }

  /** Une société ; 404 si l'identifiant n'en désigne aucune. */
  @Get(":id")
  @AgentRead("L'identité d'une société de l'entreprise, sans réglages de facturation")
  one(@Param("id") id: string): Promise<LegalEntityRecordView> {
    return this.queries.execute<GetLegalEntityRecordQuery, LegalEntityRecordView>(
      new GetLegalEntityRecordQuery(id),
    );
  }
}
