import { Body, Controller, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../../platform/shared/http/zod-body.pipe.js";
import { AddSizeCommand } from "../application/add-size.js";
import { ReorderSizesCommand } from "../application/reorder-sizes.js";
import { RestoreSizeCommand } from "../application/restore-size.js";
import { RetireSizeCommand } from "../application/retire-size.js";
import { SetSizeMeasurementsCommand } from "../application/set-size-measurements.js";
import {
  addSizeSchema,
  reorderSizesSchema,
  setMeasurementsSchema,
  type AddSizeBody,
  type ReorderSizesBody,
  type SetMeasurementsBody,
} from "./size-chart-payloads.js";

/**
 * **Les tailles d'une grille** — ajouter, ranger, retirer, restaurer, et le
 * guide des mesures. Une taille se désigne par son code dans l'adresse :
 * c'est ce que l'écran montre, et il est unique dans sa grille.
 */
@Controller("admin/size-charts/:id/sizes")
@AdminSurface("folie_shop_catalogue")
export class AdminSizesController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @HttpCode(204)
  @Idempotent(
    "par unicité : le code est unique dans la grille ; rejouée, la requête bute sur son propre code (409) avant toute écriture",
  )
  async add(
    @Param("id") id: string,
    @Body(new ZodBody(addSizeSchema)) body: AddSizeBody,
  ): Promise<void> {
    await this.commands.execute<AddSizeCommand, void>(new AddSizeCommand(id, body));
  }

  @Patch("order")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejoué, le même ordre laisse la grille telle quelle et ne journalise rien",
  )
  async reorder(
    @Param("id") id: string,
    @Body(new ZodBody(reorderSizesSchema)) body: ReorderSizesBody,
  ): Promise<void> {
    await this.commands.execute<ReorderSizesCommand, void>(new ReorderSizesCommand(id, body.codes));
  }

  @Post(":code/retire")
  @HttpCode(204)
  @Idempotent("pose un état : retirer une taille retirée ne fait rien")
  async retire(@Param("id") id: string, @Param("code") code: string): Promise<void> {
    await this.commands.execute<RetireSizeCommand, void>(new RetireSizeCommand(id, code));
  }

  @Post(":code/restore")
  @HttpCode(204)
  @Idempotent("pose un état : restaurer une taille en service ne fait rien")
  async restore(@Param("id") id: string, @Param("code") code: string): Promise<void> {
    await this.commands.execute<RestoreSizeCommand, void>(new RestoreSizeCommand(id, code));
  }

  @Patch(":code/measurements")
  @HttpCode(204)
  @Idempotent("pose une valeur : la liste entière remplace le guide, rejouée elle pose le même")
  async setMeasurements(
    @Param("id") id: string,
    @Param("code") code: string,
    @Body(new ZodBody(setMeasurementsSchema)) body: SetMeasurementsBody,
  ): Promise<void> {
    await this.commands.execute<SetSizeMeasurementsCommand, void>(
      new SetSizeMeasurementsCommand(id, code, body.measurements),
    );
  }
}
