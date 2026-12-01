import {
  type CorrectExternalOrderNumberPayload,
  correctExternalOrderNumberPayloadSchema,
} from "@lfd/contracts";
import { Body, Controller, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { CurrentUser } from "../../../platform/auth/current-user.decorator.js";
import type { Principal } from "../../../platform/auth/principal.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CorrectExternalOrderNumberCommand } from "../application/commands/correct-external-order-number.command.js";

/**
 * **Le client corrige sa référence de commande** depuis « Mes commandes »
 * (plan `plan-numero-de-commande-externe.md`, Q3) : les règles de l'équipe
 * (X5), et le mur d'un membre de la société qui a passé la commande — lu sur
 * la société DE LA COMMANDE, jamais sur l'espace actif, et porté par
 * `company_id` dans la requête du verrou.
 */
@Controller("orders")
export class MyOrderExternalOrderNumberController {
  constructor(private readonly commands: CommandBus) {}

  /**
   * Corps `{ externalOrderNumber: string | null }` ; `null` ou vide l'efface.
   * `204` : la commande se relit (`GET orders/:id`). Hors du mur — commande
   * d'une autre société, ou personnelle — : `404`, jamais `403`. Les refus
   * sont ceux de l'équipe (`409` `external_order_number.*`, `400` de forme).
   */
  @Put(":id/external-order-number")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "état posé : rejouée, la même valeur relue sous verrou est déjà celle de la commande, l'agrégat ne change rien et rien n'est journalisé",
  )
  async correct(
    @CurrentUser() user: Principal,
    @Param("id") id: string,
    @Body(new ZodBody(correctExternalOrderNumberPayloadSchema))
    payload: CorrectExternalOrderNumberPayload,
  ): Promise<void> {
    await this.commands.execute<CorrectExternalOrderNumberCommand, void>(
      new CorrectExternalOrderNumberCommand(
        id,
        { kind: "customer", userId: user.userId },
        payload.externalOrderNumber,
      ),
    );
  }
}
