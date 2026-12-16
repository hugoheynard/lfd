import { Body, Controller, Delete, Get, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import {
  createSalesContextPayloadSchema,
  updateSalesContextPayloadSchema,
  type CreateSalesContextPayload,
  type SalesContextAdminView,
  type SalesContextView,
  type UpdateSalesContextPayload,
} from "@lfd/pim-contracts";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CreateSalesContextCommand } from "../application/create-sales-context.js";
import { ListActiveSalesContextsQuery } from "../application/list-active-sales-contexts.js";
import { ListSalesContextsQuery } from "../application/list-sales-contexts.js";
import { ArchiveSalesContextCommand } from "../application/archive-sales-context.js";
import { RestoreSalesContextCommand } from "../application/restore-sales-context.js";
import { UpdateSalesContextCommand } from "../application/update-sales-context.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les **contextes de vente** — le registre, en lecture ET en écriture.
 *
 * Il rend deux vues : `active` (maigre, pour dessiner les colonnes d'une
 * matrice) et la liste complète, hors-service compris, avec ce qui retient
 * chaque contexte. Une donnée qu'on ne peut pas voir n'est pas pilotable :
 * c'est exactement ce qui a laissé `channel_key` devenir une identité sans que
 * personne ne le remarque.
 *
 * ⚠️ Ce docblock disait « en lecture seule, et c'est une décision » — un
 * contexte se posait par migration. C0-d a tranché l'inverse : le registre
 * s'écrit d'ici, sous `catalog:write`. Ce qui reste vrai, c'est ce que
 * l'agrégat garde — la clé est immuable, la racine ineffaçable, et un contexte
 * encore offert ou vendu ne se supprime pas.
 */
@AdminSurface("pim_settings")
@Controller("sales-contexts")
export class SalesContextController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Les contextes **en service**, en vue maigre.
   *
   * C'est ce que tous les écrans lisent pour dessiner leurs colonnes. Distinct
   * de la liste d'administration ci-dessous, qui rend AUSSI les contextes hors
   * service et compte ce qui les retient — trois `groupBy` dont un écran de
   * matrice n'a que faire.
   *
   * Il vivait dans le `ReferenceController` du catalogue, avec les allergènes.
   * Un contrôleur qui sert deux référentiels dont il ne possède ni l'un ni
   * l'autre, c'est un tiroir : on y range ce qui n'a pas de place, et la place
   * finit par ne jamais être trouvée.
   */
  @Get("active")
  @AgentRead("Les contextes de vente en service, en version courte")
  activeSalesContexts(): Promise<SalesContextView[]> {
    return this.queries.execute<ListActiveSalesContextsQuery, SalesContextView[]>(
      new ListActiveSalesContextsQuery(),
    );
  }

  @Get()
  @AgentRead("Tous les contextes de vente, hors service compris, avec ce qui les retient")
  list(): Promise<SalesContextAdminView[]> {
    return this.queries.execute<ListSalesContextsQuery, SalesContextAdminView[]>(
      new ListSalesContextsQuery(),
    );
  }

  @Post()
  @Idempotent(
    "la clé du contexte vient de la requête, pas d'un générateur : rejouée, la clé est prise et la création est refusée (409) sans rien écrire",
  )
  async create(
    @Body(new ZodBody(createSalesContextPayloadSchema)) body: CreateSalesContextPayload,
  ) {
    const key = await this.commands.execute<CreateSalesContextCommand, string>(
      new CreateSalesContextCommand(body),
    );
    return { key };
  }

  @Put(":key")
  @Idempotent("pose les valeurs du contexte : rejouée, rien ne change et le journal se tait")
  async update(
    @Param("key") key: string,
    @Body(new ZodBody(updateSalesContextPayloadSchema)) body: UpdateSalesContextPayload,
  ) {
    await this.commands.execute<UpdateSalesContextCommand, void>(
      new UpdateSalesContextCommand(key, body),
    );
    return { key };
  }

  /**
   * **Archive** le contexte — la route garde son verbe `DELETE` et sa réponse :
   * un contexte ne se supprime plus, même jamais utilisé.
   */
  @Delete(":key")
  @Idempotent("archive le contexte : rejouée, il l'est déjà et rien ne s'écrit")
  async archive(@Param("key") key: string) {
    await this.commands.execute<ArchiveSalesContextCommand, void>(
      new ArchiveSalesContextCommand(key),
    );
    return { key };
  }

  @Post(":key/restore")
  @Idempotent("remet le contexte au registre : rejouée, il l'est déjà et rien ne s'écrit")
  async restore(@Param("key") key: string) {
    await this.commands.execute<RestoreSalesContextCommand, void>(
      new RestoreSalesContextCommand(key),
    );
    return { key };
  }
}
