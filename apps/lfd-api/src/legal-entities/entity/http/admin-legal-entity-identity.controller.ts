import { Body, Controller, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";
import {
  correctLegalEntityPayloadSchema,
  setLegalEntityArchivedPayloadSchema,
  type CorrectLegalEntityPayload,
  type SetLegalEntityArchivedPayload,
} from "@lfd/contracts";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import {
  CorrectLegalEntityCommand,
  SetLegalEntityArchivedCommand,
} from "../application/commands/legal-entity-commands.js";

/**
 * **L'identité de la société et sa mise en service** — corriger la fiche,
 * archiver ou remettre en service.
 *
 * Même adresse de base et même surface que les autres écrans de l'entité
 * (`b2b_accounting`) : les routes ne changent pas, seuls les contrôleurs se
 * répartissent entre la société et l'application (`plan-legal-entities.md`,
 * § 3). Les chemins ne se recouvrent pas, donc l'ordre d'enregistrement des
 * modules ne décide de rien.
 */
@Controller("admin/accounting/legal-entities")
@AdminSurface("b2b_accounting")
export class AdminLegalEntityIdentityController {
  constructor(private readonly commands: CommandBus) {}

  /** Corrige l'identité et l'adresse. Les documents déjà émis en ont pris copie. */
  @Put(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose des valeurs : rejouée, la même fiche est trouvée égale (identité et siège) et rien n'est écrit ni journalisé",
  )
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(correctLegalEntityPayloadSchema)) payload: CorrectLegalEntityPayload,
  ): Promise<void> {
    await this.commands.execute(new CorrectLegalEntityCommand(id, payload));
  }

  /**
   * Archive — **pas de suppression**. Une entité citée par un mandat signé ou une
   * facture émise ne s'efface pas : le document garde son identifiant, et un
   * `DELETE` transformerait une référence en trou.
   */
  @Put(":id/archived")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un état : rejouée, l'entité est déjà archivée (sa date ne bouge pas) ou déjà en service, et rien n'est écrit ni journalisé",
  )
  async setArchived(
    @Param("id") id: string,
    @Body(new ZodBody(setLegalEntityArchivedPayloadSchema)) body: SetLegalEntityArchivedPayload,
  ): Promise<void> {
    await this.commands.execute(new SetLegalEntityArchivedCommand(id, body.archived));
  }
}
