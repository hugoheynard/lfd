import type { DirectDebitBlockView } from "@lfd/contracts";
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { BlockDirectDebitCommand } from "../application/commands/block-direct-debit.command.js";
import { UnblockDirectDebitCommand } from "../application/commands/unblock-direct-debit.command.js";
import { ListDirectDebitBlocksQuery } from "../application/queries/list-direct-debit-blocks.query.js";
import { blockDirectDebitPayloadSchema, type BlockDirectDebitPayload } from "@lfd/contracts";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **comptabilité** du blocage du prélèvement.
 *
 * Elle vit dans `account` parce que la société y vit : c'est la même colonne,
 * écrite par le même agrégat. Elle déclare pourtant la ressource
 * `b2b_accounting` — c'est la comptabilité qui décide de suspendre un
 * prélèvement, pas le commercial.
 *
 * 🔴 La LISTE se lit sous `b2b_accounting:read` ; les deux GESTES exigent
 * `b2b_deferred_payment_block:write` (Hugo, 2026-09-25). Ouvrir l'espace
 * comptable à quelqu'un — pour relancer un lien de paiement — ne lui donne
 * pas le pouvoir de suspendre le crédit d'un client. Plan :
 * `documentation/comptabilite/prelevement/blocage-du-prelevement.md`
 */
@Controller("admin/accounting/direct-debit-blocks")
@AdminSurface("b2b_accounting")
export class AdminDirectDebitBlocksController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /** Les sociétés au crédit mensuel, bloquées ou non. */
  @Get()
  @AgentRead("Les clients au crédit mensuel, prélèvement bloqué ou non")
  list(): Promise<readonly DirectDebitBlockView[]> {
    return this.queries.execute<ListDirectDebitBlocksQuery, readonly DirectDebitBlockView[]>(
      new ListDirectDebitBlocksQuery(),
    );
  }

  /** Bloque le prélèvement : les commandes à venir se règlent par carte. */
  @Post(":companyId")
  @RequirePermission("b2b_deferred_payment_block:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "bloque le prélèvement : rejoué, il est déjà bloqué et le geste est refusé sans rien écrire",
  )
  async block(
    @StaffUserId() staffUserId: string,
    @Param("companyId") companyId: string,
    @Body(new ZodBody(blockDirectDebitPayloadSchema)) payload: BlockDirectDebitPayload,
  ): Promise<void> {
    await this.commands.execute<BlockDirectDebitCommand, void>(
      new BlockDirectDebitCommand(companyId, staffUserId, payload.reason),
    );
  }

  /** Rétablit le prélèvement : le crédit accordé redevient le régime. */
  @Delete(":companyId")
  @RequirePermission("b2b_deferred_payment_block:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "débloque le prélèvement : rejoué, il n'est plus bloqué et le geste est refusé sans rien écrire",
  )
  async unblock(@Param("companyId") companyId: string): Promise<void> {
    await this.commands.execute<UnblockDirectDebitCommand, void>(
      new UnblockDirectDebitCommand(companyId),
    );
  }
}
