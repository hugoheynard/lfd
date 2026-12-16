import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import {
  declareLegalEntityPayloadSchema,
  type CreatedIdResponse,
  type DeclareLegalEntityPayload,
  type LegalEntityView,
} from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { DeclareLegalEntityCommand } from "../application/commands/legal-entity-commands.js";
import {
  GetLegalEntityQuery,
  ListLegalEntitiesQuery,
} from "../application/queries/legal-entity-queries.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Le registre** des entités juridiques émettrices, côté application : la
 * fiche composée et la déclaration.
 *
 * Staff-only sans jumeau client : un client n'a aucune raison d'interroger
 * notre identité d'émetteur autrement qu'en lisant le document qu'on lui
 * envoie, où elle est **figée**.
 *
 * ⚠️ Plusieurs contrôleurs, une seule adresse de base et une seule ressource
 * de permission (`b2b_accounting`), répartis entre le bloc qui possède le
 * geste (`plan-legal-entities.md`, § 3) :
 *
 * - **ici**, la fiche (`GET /`, `GET /:id`) — l'application la compose de la
 *   fiche de la société et de ses propres réglages —, la déclaration (`POST /`)
 *   — elle crée la société et ses réglages dans une transaction ;
 * - au bloc `invoicing` : les réglages de la facture (mentions de paiement,
 *   échéance au virement, préfixe de numéro) ;
 * - {@link AdminLegalEntityBankingController} — les réglages du prélèvement ;
 * - {@link AdminLegalEntityDocumentsController} — la fiche de mandat en PDF ;
 * - au bloc `legal-entities` : l'identité et la mise en service, le logo,
 *   l'ICS et le compte créancier aux quatre yeux.
 *
 * Les chemins ne se recouvrent pas, donc l'ordre d'enregistrement des modules
 * ne décide de rien.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminLegalEntitiesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les sociétés émettrices avec leurs réglages de facturation et de prélèvement")
  async list(): Promise<readonly LegalEntityView[]> {
    return this.queries.execute<ListLegalEntitiesQuery, readonly LegalEntityView[]>(
      new ListLegalEntitiesQuery(),
    );
  }

  @Get(":id")
  @AgentRead("Une société émettrice avec ses réglages de facturation et de prélèvement")
  async one(@Param("id") id: string): Promise<LegalEntityView> {
    return this.queries.execute<GetLegalEntityQuery, LegalEntityView>(new GetLegalEntityQuery(id));
  }

  /**
   * Déclare une entité — sans ICS ni compte, qui arrivent après.
   *
   * Rend l'identifiant seul, jamais la vue : une écriture ne rend pas un modèle
   * de lecture, l'appelant relit. Ce n'est pas une cérémonie — c'est ce qui
   * garantit que l'écran affiche ce que la base porte, et pas ce que le handler
   * croyait écrire.
   *
   * Une fois par intention (`Idempotency-Key`) : la même clé rend la même
   * entité, jamais une seconde.
   */
  @Post()
  async declare(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(declareLegalEntityPayloadSchema)) payload: DeclareLegalEntityPayload,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<DeclareLegalEntityCommand, string>(
      new DeclareLegalEntityCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }
}
