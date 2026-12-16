import { Body, Controller, Delete, Get, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { vatRatePayloadSchema, type VatRatePayload, type VatRateView } from "@lfd/pim-contracts";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CreateVatRateCommand } from "../application/create-vat-rate.js";
import { ListVatRatesQuery } from "../application/list-vat-rates.js";
import { ArchiveVatRateCommand } from "../application/archive-vat-rate.js";
import { RestoreVatRateCommand } from "../application/restore-vat-rate.js";
import { UpdateVatRateCommand } from "../application/update-vat-rate.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Taux de **TVA** — référence commerciale partagée (familles, fiches, canal). Le
 * contrôleur ne fait que **dispatcher** sur les bus CQRS : commandes qui mutent,
 * requête qui lit.
 *
 * Surface staff murée par `@AdminSurface("pim_tax")` : identité vérifiée contre
 * l'annuaire, puis périmètre. Elle a été **ouverte** tant que le référentiel
 * vivait dans son propre processus — un jeton Auth0 valide suffisait, et un
 * révoqué gardait la main sur le catalogue.
 *
 * `tax` et non `catalog` : poser un taux de TVA est une décision comptable, et
 * `catalog:write` est réservé à l'admin. La comptabilité voyait les taux
 * sans pouvoir les toucher. La frontière s'arrête ici — POUSSER les collections
 * de taxe vers un canal reste `catalog:write`.
 */
@AdminSurface("pim_tax")
@Controller("vat-rates")
export class VatRateController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les taux de TVA du référentiel")
  list(): Promise<VatRateView[]> {
    return this.queries.execute<ListVatRatesQuery, VatRateView[]>(new ListVatRatesQuery());
  }

  @Post()
  @Idempotent(
    "par unicité : un taux par pourcentage ; rejouée, la création est refusée (409) avant toute écriture",
  )
  async create(@Body(new ZodBody(vatRatePayloadSchema)) body: VatRatePayload) {
    const id = await this.commands.execute<CreateVatRateCommand, string>(
      new CreateVatRateCommand(body),
    );
    return { id };
  }

  @Put(":id")
  @Idempotent("pose les valeurs du taux : rejouée, rien ne change et le journal se tait")
  async update(
    @Param("id") id: string,
    @Body(new ZodBody(vatRatePayloadSchema)) body: VatRatePayload,
  ) {
    await this.commands.execute<UpdateVatRateCommand, void>(new UpdateVatRateCommand(id, body));
    return { id };
  }

  /**
   * **Archive** le taux — la route garde son verbe `DELETE` et sa réponse : un
   * taux ne se supprime plus, même jamais utilisé.
   */
  @Delete(":id")
  @Idempotent("archive le taux : rejouée, il l'est déjà et rien ne s'écrit")
  async archive(@Param("id") id: string) {
    await this.commands.execute<ArchiveVatRateCommand, void>(new ArchiveVatRateCommand(id));
    return { id };
  }

  @Post(":id/restore")
  @Idempotent("remet le taux en service : rejouée, il l'est déjà et rien ne s'écrit")
  async restore(@Param("id") id: string) {
    await this.commands.execute<RestoreVatRateCommand, void>(new RestoreVatRateCommand(id));
    return { id };
  }
}
